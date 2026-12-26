import balance from './balance.json';
import { addBuilding, groundProblem, poseObb, spotKey } from './building';
import { applyCommand } from './commands';
import type { Building, BuildingKind } from './map';
import { routeBetween } from './pathfinding';
import { pointInObb } from './geom';
import { keepingSpots } from './keepSpots';
import { doorPoint, moveDoorsOut } from './orders';
import { stepRounds } from './rounds';
import { deserialize, serialize } from './save';
import { inSolid, solidBox } from './solid';
import { villagerPosition, workplaceOf } from './positions';
import { createFullVillage, createInitialState, type GameState, type Round, type Task, type Villager } from './state';

const STEP = (balance.placement.rotationStep * Math.PI) / 180;

/** A finished building of the kind on open ground with room around it. */
function built(s: GameState, kind: BuildingKind, done = true) {
  for (let y = 4; y < s.map.height - 4; y++)
    for (let x = 4; x < s.map.width - 4; x++) {
      const pose = { x, y, rot: 0 };
      const roomy = [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => groundProblem(s, poseObb(kind, { x: x + dx, y: y + dy, rot: 0 })) === null));
      if (roomy) return addBuilding(s, kind, pose, { done });
    }
  throw new Error('no free spot');
}

const rotate = (s: GameState, buildingId: number, steps: number) => applyCommand(s, { type: 'rotateBuilding', buildingId, steps });

describe('turning a finished building', () => {
  it('turns it where it stands, for free, keeping who it is', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    const before = { ...b };
    const stock = { ...s.resources };
    expect(rotate(s, b.id, 1)).toBeNull();
    const after = s.buildings.find((o) => o.id === before.id)!;
    expect(after).toMatchObject({ id: before.id, x: before.x, y: before.y, done: true });
    expect(after.rot).toBeCloseTo(STEP, 2);
    expect(s.map.pads.find((p) => p.ownerId === before.id)!.rot).toBe(after.rot);
    expect(s.resources).toEqual(stock);
  });

  it('turns back the other way to exactly where it was', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    rotate(s, b.id, 1);
    expect(rotate(s, b.id, -1)).toBeNull();
    expect(b.rot).toBeCloseTo(0, 6);
  });

  it('is remembered by a save', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    rotate(s, b.id, 2);
    expect(deserialize(serialize(s))!.buildings.find((o) => o.id === b.id)!.rot).toBe(b.rot);
  });

  it('is refused when the turned building would not fit, and nothing changes', () => {
    const s = createFullVillage(1);
    const field = built(s, 'fishPond');
    // Another building just off one side: clear of the pond as it lies, but not of its turned corner.
    addBuilding(s, 'storehouse', { x: field.x + 2.1, y: field.y, rot: 0 }, { done: true });
    expect(rotate(s, field.id, 3)).toMatch(/open land/);
    expect(field.rot).toBe(0);
  });

  it('is refused for a house, which faces its street', () => {
    const s = createFullVillage(1);
    const house = s.buildings.find((b) => b.kind === 'house')!;
    const rot = house.rot;
    expect(rotate(s, house.id, 1)).toBe('A house faces the street, so it cannot be turned');
    expect(house.rot).toBe(rot);
  });

  it('is refused for a building site', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse', false);
    expect(rotate(s, b.id, 1)).toBe('Only a finished building can be turned');
  });

  it("works for the village's barn, which is the only one there can be", () => {
    const s = createInitialState(1);
    const hall = s.buildings.find((b) => b.kind === 'villageHall')!;
    const results = [1, -1].map((steps) => rotate(s, hall.id, steps));
    expect(results).toContain(null);
    expect(results.join()).not.toMatch(/only one/);
  });

  it('forgets the remembered walking routes and free room', () => {
    const s = createFullVillage(1);
    const b = built(s, 'fishPond');
    const [from, to]: [[number, number], [number, number]] = [[b.x - 4, b.y], [b.x + 4, b.y]];
    const route = routeBetween(s, from, to);
    const key = spotKey(s);
    expect(rotate(s, b.id, 3)).toBeNull();
    expect(routeBetween(s, from, to)).not.toEqual(route);
    expect(spotKey(s)).not.toBe(key);
  });

  it('comes back to the same angle after a whole circle', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    for (let i = 0; i < 360 / balance.placement.rotationStep; i++) expect(rotate(s, b.id, 1)).toBeNull();
    expect(Math.cos(b.rot)).toBeCloseTo(1, 6);
    expect(Math.sin(b.rot)).toBeCloseTo(0, 4);
  });

  it('moves the door a load is being carried to out of the turned walls', () => {
    const s = createInitialState(1);
    // A barn out on open ground, with room to swing round.
    const hall = built(s, 'villageHall');
    // Just past the short side: clear now, inside once the long side swings round.
    const door = (): [number, number] => [hall.x - Math.sin(hall.rot) * 1.25, hall.y + Math.cos(hall.rot) * 1.25];
    const old = door();
    const v = s.villagers[0];
    const task: Extract<Task, { type: 'gather' }> = { type: 'gather', nodeId: s.nodes[0].id, kind: s.nodes[0].kind, x: s.nodes[0].x, y: s.nodes[0].y, leg: 'back', legT: 0.5, door: old, previousJob: 'idle' };
    v.task = task;
    for (let i = 0; i < 6; i++) expect(rotate(s, hall.id, 1)).toBeNull();
    expect(pointInObb(old, solidBox(hall))).toBe(true);
    expect(pointInObb(task.door!, solidBox(hall))).toBe(false);
  });

  /** Two huts, and the first villager carrying wood to the first one (their own). */
  function twoHuts() {
    const s = createInitialState(1);
    const own = built(s, 'woodcutterHut');
    const other = addBuilding(s, 'woodcutterHut', { x: own.x + 6, y: own.y, rot: 0 }, { done: true });
    for (const v of s.villagers) v.job = 'idle';
    const v = s.villagers[0];
    v.job = 'woodcutter';
    const round: Round = { job: 'woodcutter', leg: 'back', t: 0.5, at: [own.x, own.y + 3], door: doorPoint(own) };
    v.round = round;
    return { s, own, other, v, round };
  }

  /** A clear side of the woodcutter's own hut. */
  function expectOwnSide(s: GameState, own: Building, door: [number, number]) {
    expect(Math.hypot(door[0] - own.x, door[1] - own.y)).toBeCloseTo(own.w / 2 + 0.25, 5);
    expect(inSolid(s.buildings, ...door)).toBe(false);
  }

  it("does not send a woodcutter to another hut's door when turning it covers theirs", () => {
    const { s, own, other, round } = twoHuts();
    // The other hut's walls now stand over the door the load was bound for.
    [other.x, other.y] = round.door!;
    moveDoorsOut(s, other);
    expectOwnSide(s, own, round.door!);
  });

  it('does not send a woodcutter back to their own door while another building stands on it', () => {
    const { s, own, other, round } = twoHuts();
    // An earlier turn walled in their own door; this one covers where the load went instead.
    [other.x, other.y] = round.door!;
    round.door = [other.x + 8, other.y];
    const barn = addBuilding(s, 'storehouse', { x: round.door[0], y: round.door[1], rot: 0 }, { done: true });
    moveDoorsOut(s, barn);
    expectOwnSide(s, own, round.door!);
  });

  it('takes the next load to a clear side too while their own door is walled in', () => {
    const { s, own, other, v, round } = twoHuts();
    [other.x, other.y] = round.door!;
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    const load = balance.orders.rounds.woodcutter.load;
    v.carrying = { resource: 'wood', amount: load, hut: load };
    Object.assign(round, { leg: 'work', nodeId: tree.id, at: [own.x, own.y + 3], door: undefined });
    stepRounds(s, 0.3, 0.3001);
    expectOwnSide(s, own, round.door!);
  });

  it("sends a woodcutter to their own turned hut's new door", () => {
    const { s, own, round } = twoHuts();
    round.door = [own.x, own.y];
    moveDoorsOut(s, own);
    expect(round.door).toEqual(doorPoint(own));
  });

  it('does not call a turned building new in the village log', () => {
    const s = createFullVillage(1);
    const field = built(s, 'fishPond');
    const v = s.villagers[0];
    v.task = { type: 'go', x: field.x + 1.65, y: field.y, fromX: field.x + 5, fromY: field.y, walked: 0, previousJob: 'idle' } as never;
    expect(rotate(s, field.id, 3)).toBeNull();
    expect(s.log.map((l) => l.text).join()).toContain('made way for the turned building');
  });

  it('is allowed despite something that was already too close where it stands', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    s.nodes.push({ id: s.nextId++, kind: 'sheep', x: b.x, y: b.y, amount: 1 });
    expect(rotate(s, b.id, 1)).toBeNull();
  });

  it('levels its ground with a neighbouring pad its turned corner now touches', () => {
    const s = createFullVillage(1);
    const field = built(s, 'fishPond');
    const own = s.map.pads.find((p) => p.ownerId === field.id)!;
    const level = own.level + 0.4;
    s.map.pads.push({ x: field.x + 2.1, y: field.y, rot: 0, w: 0.6, h: 0.6, level, blend: own.blend, ownerId: -1 });
    expect(rotate(s, field.id, 3)).toBeNull();
    expect(own.level).toBe(level);
  });

  it('is still refused by a second thing in the way, when another was already too close', () => {
    const s = createFullVillage(1);
    const field = built(s, 'fishPond');
    // One neighbour already touches it; the turned corner would reach a second one.
    addBuilding(s, 'storehouse', { x: field.x - 1.8, y: field.y, rot: 0 }, { done: true });
    addBuilding(s, 'storehouse', { x: field.x + 2.1, y: field.y, rot: 0 }, { done: true });
    expect(rotate(s, field.id, 3)).toMatch(/open land/);
  });
});


describe('the people around a turned building', () => {
  const near = (a: [number, number], b: [number, number]) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.05);
  const drawn = (s: GameState, v: Villager) => villagerPosition(s, v, s.dayClock, true);

  /** A clay pit with everyone idle but one clay digger, at midday (drawn ground is redrawn, never turned). */
  function farm() {
    const s = createInitialState(1);
    const field = built(s, 'clayPit');
    for (const o of s.villagers) o.job = 'idle';
    s.buildings = s.buildings.filter((b) => b.kind !== 'clayPit' || b === field);
    const v = s.villagers.find((x) => x.age >= 20)!;
    v.job = 'clayDigger';
    s.day = balance.daysPerSeason;
    s.dayClock = 0.6;
    return { s, field, v };
  }

  it('walk to their new places rather than jump', () => {
    const { s, field, v } = farm();
    const before = drawn(s, v);
    expect(rotate(s, field.id, 3)).toBeNull();
    near(drawn(s, v), before);
    expect(workplaceOf(s, v)).not.toEqual(before);
    near(villagerPosition(s, v, 0.75, true), workplaceOf(s, v));
  });

  it('stay where they are when a load bound for a door the turn covers goes elsewhere', () => {
    const s = createInitialState(1);
    const hall = built(s, 'villageHall');
    const door: [number, number] = [hall.x - Math.sin(hall.rot) * 1.25, hall.y + Math.cos(hall.rot) * 1.25];
    const v = s.villagers[0];
    const node = s.nodes[0];
    const task: Extract<Task, { type: 'gather' }> = { type: 'gather', nodeId: node.id, kind: node.kind, x: node.x, y: node.y, leg: 'back', legT: 0.5, door, previousJob: 'idle' };
    v.task = task;
    s.dayClock = 0.4;
    for (let i = 0; i < 6; i++) {
      const before = drawn(s, v);
      expect(rotate(s, hall.id, 1)).toBeNull();
      near(drawn(s, v), before);
    }
    expect(pointInObb(task.door!, solidBox(hall))).toBe(false);
  });

  it('carry on a round from where they are', () => {
    const { s, field, v } = farm();
    v.round = { job: 'clayDigger', leg: 'back', t: 0.5, at: [field.x - 4, field.y], door: [field.x + 4, field.y] };
    const before = drawn(s, v);
    expect(rotate(s, field.id, 3)).toBeNull();
    near(drawn(s, v), before);
  });

  it('keep their walk to a spot going from where they are, days after it was ordered', () => {
    const { s, field, v } = farm();
    v.job = 'idle';
    const task: Extract<Task, { type: 'go' }> = { type: 'go', x: field.x + 5, y: field.y, fromX: field.x - 5, fromY: field.y, walked: 1, previousJob: 'idle' };
    v.task = task;
    s.dayClock = 0.1;
    const before = drawn(s, v);
    expect(rotate(s, field.id, 3)).toBeNull();
    near(drawn(s, v), before);
  });
});

describe('a walk with no way left after a turn', () => {
  it('ends where the walker was drawn, and says so', () => {
    const s = createInitialState(1);
    const v = s.villagers[0];
    // Bound for a spot off the map, so no way can be found to it.
    v.task = { type: 'go', x: -5, y: -5, fromX: 10, fromY: 10, walked: 0, previousJob: 'idle' };
    s.dayClock = 0.1;
    let drawn: [number, number] = [10, 10];
    keepingSpots(s, (o) => (o === v ? drawn : [0, 0]), () => {
      drawn = [12, 10];
    });
    expect(v.task).toBeUndefined();
    expect(v.lead).toMatchObject({ x: 10, y: 10, at: 0.1 });
    expect(s.log.at(-1)!.text).toContain('found no way round the turned building');
  });
});
