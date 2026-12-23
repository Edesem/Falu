import { addBuilding, groundProblem, poseObb } from './building';
import { pointInObb } from './geom';
import type { Building, BuildingKind } from './map';
import { doorPoint, endOrdersInside, moveDoorsOut, roundSpot, woodcutterDoor } from './orders';
import { workBuildingOf, workplaceOf } from './positions';
import { inSolid, solidBox } from './solid';
import { createInitialState, type GameState, type Round, type Task } from './state';
import { sharedPlace } from './workShare';

/** A finished building of the kind on open ground with room around it. */
function built(s: GameState, kind: BuildingKind) {
  for (let y = 6; y < s.map.height - 6; y++)
    for (let x = 6; x < s.map.width - 6; x++) {
      const roomy = [-3, 0, 3].every((dx) => [-3, 0, 3].every((dy) => groundProblem(s, poseObb(kind, { x: x + dx, y: y + dy, rot: 0 })) === null));
      if (roomy) return addBuilding(s, kind, { x, y, rot: 0 }, { done: true });
    }
  throw new Error('no free spot');
}

/** Walls of any size, for shaping the ground. */
function wall(s: GameState, x: number, y: number, w: number, h: number): Building {
  const b: Building = { id: s.nextId++, kind: 'storehouse', x, y, rot: 0, w, h, done: true, progress: 0, required: 0 };
  s.buildings = [...s.buildings, b];
  return b;
}

/** A woodcutter on a round at their own hut. */
function woodcutter(round: Partial<Round> = {}) {
  const s = createInitialState(1);
  const hut = built(s, 'woodcutterHut');
  for (const v of s.villagers) v.job = 'idle';
  const v = s.villagers[0];
  v.job = 'woodcutter';
  const r: Round = { job: 'woodcutter', leg: 'back', t: 0.5, at: [hut.x, hut.y - 4], door: doorPoint(hut), ...round };
  v.round = r;
  return { s, hut, v, r };
}

const covered = (b: Building, p: [number, number]) => pointInObb(p, solidBox(b));

describe('a building set down over a load door', () => {
  it('moves the door of a round out of the walls, without moving the walker', () => {
    const { s, r } = woodcutter();
    const before = roundSpot(s, r);
    const b = wall(s, r.door![0], r.door![1], 0.6, 0.4);
    endOrdersInside(s, b);
    expect(covered(b, r.door!)).toBe(false);
    expect(Math.hypot(roundSpot(s, r)[0] - before[0], roundSpot(s, r)[1] - before[1])).toBeLessThan(0.1);
  });

  it("moves a gatherer's door out too", () => {
    const { s, hut, v } = woodcutter();
    v.round = undefined;
    const node = s.nodes.find((n) => n.kind === 'tree')!;
    const task: Extract<Task, { type: 'gather' }> = { type: 'gather', nodeId: node.id, kind: node.kind, x: node.x, y: node.y, leg: 'back', legT: 0.5, door: doorPoint(hut), from: { x: hut.x, y: hut.y - 4 }, previousJob: 'idle' };
    v.task = task;
    const b = wall(s, task.door![0], task.door![1], 0.6, 0.4);
    endOrdersInside(s, b);
    expect(covered(b, task.door!)).toBe(false);
  });
});

describe("a round's other points under new walls", () => {
  it('moves someone waiting at the door with their load out to the new one', () => {
    const { s, hut, v, r } = woodcutter({ leg: 'done' });
    r.at = doorPoint(hut);
    v.carrying = { resource: 'wood', amount: 1 };
    const b = wall(s, r.at[0], r.at[1], 0.6, 0.4);
    moveDoorsOut(s, b);
    expect(covered(b, r.at)).toBe(false);
    expect(r.at).toEqual(r.door);
  });

  it('moves where a walk out started out of the walls', () => {
    const { s, hut, r } = woodcutter({ leg: 'out', t: 0.5 });
    r.from = doorPoint(hut);
    const before = roundSpot(s, r);
    const b = wall(s, r.from[0], r.from[1], 0.6, 0.4);
    moveDoorsOut(s, b);
    expect(covered(b, r.from!)).toBe(false);
    expect(Math.hypot(roundSpot(s, r)[0] - before[0], roundSpot(s, r)[1] - before[1])).toBeLessThan(0.1);
  });

  it('ends the round of someone who has since taken another job, leaving them where they are', () => {
    const { s, v, r } = woodcutter();
    const before = roundSpot(s, r);
    v.job = 'farmer';
    const b = wall(s, r.door![0], r.door![1], 0.6, 0.4);
    moveDoorsOut(s, b);
    expect(v.round).toBeUndefined();
    expect([v.lead!.x, v.lead!.y]).toEqual(before);
  });
});

describe('a load door with no way out', () => {
  it('is passed over for a side that can be walked away from', () => {
    const { s, hut, v } = woodcutter();
    v.round = undefined;
    const [dx, dy] = doorPoint(hut);
    wall(s, dx, dy, 0.4, 0.3);
    // Box in the first side spot: walls beyond it, above and below.
    const side = hut.x + hut.w / 2 + 0.25;
    wall(s, side + 1, hut.y, 0.8, 4);
    wall(s, side, hut.y - 1.4, 2.4, 1);
    wall(s, side, hut.y + 1.4, 2.4, 1);
    const door = woodcutterDoor(s, v, [hut.x, hut.y - 4]);
    expect(inSolid(s.buildings, ...door)).toBe(false);
    expect(door[0]).toBeLessThan(side - 0.5);
  });
});

describe('the sharing of workers among buildings', () => {
  it('is the one rule for where they work and where they carry to', () => {
    const { s, hut } = woodcutter();
    const other = addBuilding(s, 'woodcutterHut', { x: hut.x + 4, y: hut.y, rot: 0 }, { done: true });
    for (const v of s.villagers.slice(0, 3)) v.job = 'woodcutter';
    const places = s.villagers.slice(0, 3).map((v) => sharedPlace(s, v, 'woodcutter', 'woodcutterHut'));
    expect(places.map((p) => [p!.building.id, p!.slot])).toEqual([[hut.id, 0], [other.id, 0], [hut.id, 1]]);
    for (const v of s.villagers.slice(0, 3)) {
      const b = workBuildingOf(s, v)!;
      expect(b).toBe(sharedPlace(s, v, 'woodcutter', 'woodcutterHut')!.building);
      expect(Math.hypot(workplaceOf(s, v)[0] - b.x, workplaceOf(s, v)[1] - b.y)).toBeLessThan(2);
    }
  });
});
