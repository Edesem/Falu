import balance from './balance.json';
import { buildingObb, placeBuilding, placementProblem, storageCap } from './building';
import { applyCommand } from './commands';
import { obbOverlap, pointInObb } from './geom';
import { hallDoor, placeHall } from './hall';
import { hints } from './hints';
import { BUILDABLE_KINDS, BUILDING_SPECS, type Building } from './map';
import { advanceDay } from './tick';
import { dropOffPoint, homeDoor, orderVillager, startDay, stepWork, walkable, WORK_DAY } from './orders';
import { bedOf } from './orders';
import { blockedAt } from './pathfinding';
import { pathSamples } from './paths';
import { checkTier, hallStage, TIERS } from './progression';
import { deserialize, serialize } from './save';
import { nearestOnPolyline, polylineLength } from './spline';
import { createFullVillage, createInitialState, type GameState } from './state';
import { planVillage } from './villagePlan';
import { openMap } from './testing/openMap';
import { distanceToPaths } from './paths';

const hallOf = (s: GameState) => s.buildings.find((b) => b.kind === 'villageHall')!;
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const villages = SEEDS.map((seed) => createInitialState(seed));

function addStore(s: GameState, x: number, y: number): Building {
  const b: Building = { id: s.nextId++, kind: 'storehouse', x, y, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true };
  s.buildings.push(b);
  return b;
}

/** Ground with nothing on it for a few units round. */
function openSpot(s: GameState): [number, number] {
  s.nodes = [];
  for (let y = 5; y < s.map.height - 5; y++)
    for (let x = 5; x < s.map.width - 5; x++) {
      const free = [-3, -2, -1, 0, 1, 2, 3].every((dx) => [-3, -2, -1, 0, 1, 2, 3].every((dy) => !blockedAt(s, x + dx, y + dy)));
      if (free && s.buildings.every((b) => Math.hypot(b.x - x, b.y - y) > 6)) return [x, y];
    }
  throw new Error('no open ground');
}

describe('the starting barn', () => {
  it('stands finished in every new village, beside the middle of the street, clear of the plots', () => {
    for (const s of villages) {
      const halls = s.buildings.filter((b) => b.kind === 'villageHall');
      expect(halls).toHaveLength(1);
      expect(halls[0].done).toBe(true);
      const line = pathSamples(s.map.paths[0]);
      const near = nearestOnPolyline(line, [halls[0].x, halls[0].y]);
      const at = line.findIndex((p) => Math.hypot(p[0] - near.point[0], p[1] - near.point[1]) < 0.3);
      const share = polylineLength(line.slice(0, at + 1)) / polylineLength(line);
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.75);
      for (const p of s.plots) expect(obbOverlap(buildingObb(halls[0]), p)).toBe(false);
    }
  });

  it('leaves the family their house and at least two empty plots', () => {
    for (const s of villages) {
      expect(s.buildings.filter((b) => b.kind === 'house')).toHaveLength(1);
      expect(s.plots.length).toBeGreaterThanOrEqual(3);
    }
    for (let seed = 41; seed <= 1500; seed++) expect(planVillage(seed, 100, 75).emptyPlots.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
  });

  it('has its door on the street side, where someone can stand', () => {
    for (const s of villages) {
      const h = hallOf(s);
      const [x, y] = hallDoor(h);
      expect(pointInObb([x, y], h)).toBe(false);
      expect(walkable(s, x, y)).toBe(true);
      expect(distanceToPaths(s, x, y)).toBeLessThan(distanceToPaths(s, h.x, h.y));
    }
  });

  it('cannot be built, taken down or moved', () => {
    const s = openMap(createInitialState(1));
    const h = hallOf(s);
    expect(BUILDABLE_KINDS).not.toContain('villageHall');
    expect(BUILDABLE_KINDS).toContain('house');
    expect(placementProblem(s, 'villageHall', { x: 5, y: 5, rot: 0 })).toMatch(/one/);
    expect(placeBuilding(s, 'villageHall', 5, 5, 0)).toMatch(/one/);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: h.id })).not.toBeNull();
    expect(applyCommand(s, { type: 'removeDecoration', buildingId: h.id })).not.toBeNull();
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: h.id, x: h.x + 5, y: h.y, rot: 0 })).not.toBeNull();
    expect(s.buildings).toContain(h);
  });

  it('does not open the job board tip by itself', () => {
    expect(hints(createInitialState(1))[0]).toMatch(/first orders/);
  });
});

describe('the barn grows with the village', () => {
  it('has a stage for every tier, each holding more than the last', () => {
    const s = createInitialState(1);
    const names: string[] = [];
    let last = -1;
    TIERS.forEach((_, tier) => {
      s.progression.tier = tier;
      names.push(hallStage(s).en);
      expect(storageCap(s)).toBeGreaterThan(last);
      last = storageCap(s);
    });
    expect(names).toEqual(['Barn', 'Village barn', 'Village hall', 'Town hall']);
  });

  it('starts with the plain storage, and a village without a hall gains nothing from its tier', () => {
    const s = createInitialState(1);
    expect(storageCap(s)).toBe(balance.storage.base);
    s.progression.tier = 3;
    s.buildings = s.buildings.filter((b) => b.kind !== 'villageHall');
    expect(storageCap(s)).toBe(balance.storage.base);
  });

  it('is told in the chronicle when the village grows', () => {
    const s = createFullVillage(1);
    placeHall(openMap(s));
    s.progression.tier = 0;
    const house = s.buildings.find((b) => b.kind === 'house')!;
    s.buildings.push({ ...house, id: 9001, kind: 'green' });
    checkTier(s);
    expect(s.progression.tier).toBeGreaterThan(0);
    expect(s.log.some((l) => l.chronicle && /barn has grown into a village barn/i.test(l.text))).toBe(true);
  });
});

describe('where loads are brought', () => {
  it('is the barn, not the family’s own door', () => {
    const s = createInitialState(1);
    expect(dropOffPoint(s, s.villagers[0])).toEqual(hallDoor(hallOf(s)));
  });

  it('is the storehouse when that is the shorter walk from the work, and never an unfinished one', () => {
    const s = createInitialState(1);
    const h = hallOf(s);
    const at: [number, number] = [h.x + 14, h.y];
    const store = addStore(s, h.x + 11, h.y);
    const v = s.villagers[0];
    expect(dropOffPoint(s, v, at)).toEqual(hallDoor(store));
    expect(dropOffPoint(s, v, [h.x, h.y - 2])).toEqual(hallDoor(h));
    store.done = false;
    expect(dropOffPoint(s, v, at)).toEqual(hallDoor(h));
  });

  it('is a work hut that takes that good when the hut is the shorter walk', () => {
    const s = createInitialState(1);
    const h = hallOf(s);
    const v = s.villagers[0];
    const at: [number, number] = [h.x + 14, h.y];
    const goods = { woodcutterHut: 'wood', quarry: 'stone', gatherersHut: 'food' } as const;
    for (const [kind, good] of Object.entries(goods) as [keyof typeof goods, (typeof goods)[keyof typeof goods]][]) {
      const hut = addStore(s, h.x + 11, h.y);
      hut.kind = kind;
      expect(dropOffPoint(s, v, at, good)).toEqual(hallDoor(hut));
      expect(dropOffPoint(s, v, [h.x, h.y - 2], good)).toEqual(hallDoor(h));
      // A hut takes only its own good.
      for (const other of Object.values(goods).filter((g) => g !== good)) expect(dropOffPoint(s, v, at, other)).toEqual(hallDoor(h));
      hut.done = false;
      expect(dropOffPoint(s, v, at, good)).toEqual(hallDoor(h));
      s.buildings.pop();
    }
  });

  it('sees someone with no such job carry stone to a quarry nearer than the barn', () => {
    const s = createInitialState(1);
    const h = hallOf(s);
    const v = s.villagers[0];
    const [x, y] = openSpot(s);
    const quarry = addStore(s, x, y);
    quarry.kind = 'quarry';
    s.nodes = [{ id: 9001, kind: 'stone', x, y: y - 2.5, amount: 100 }];
    expect(Math.hypot(h.x - x, h.y - y)).toBeGreaterThan(5);
    v.job = 'idle';
    expect(orderVillager(s, v.id, { type: 'node', id: 9001, dayFraction: 0 })).toBeNull();
    const stone = s.resources.stone;
    for (let f = 0.001; f < WORK_DAY.leaveWork && s.resources.stone === stone; f += 0.0005) stepWork(s, f);
    expect(s.resources.stone).toBeGreaterThan(stone);
    if (v.task?.type !== 'gather') throw new Error('still at it');
    expect(v.task.door).toEqual(hallDoor(quarry));
  });

  it('is the family’s own door in an old village without a barn', () => {
    const s = createFullVillage(1);
    expect(dropOffPoint(s, s.villagers[0])).toEqual(homeDoor(s, s.villagers[0]));
  });

  it('sees a gatherer walk the load to the barn door, where the stores grow', () => {
    const s = createInitialState(1);
    const v = s.villagers[0];
    const tree = s.nodes.filter((n) => n.kind === 'tree').sort((a, b) => Math.hypot(a.x - v.id - hallOf(s).x, a.y - hallOf(s).y) - Math.hypot(b.x - v.id - hallOf(s).x, b.y - hallOf(s).y))[0];
    expect(orderVillager(s, v.id, { type: 'node', id: tree.id, dayFraction: 0 })).toBeNull();
    const wood = s.resources.wood;
    let delivered = false;
    for (let f = 0.001; f < WORK_DAY.leaveWork && !delivered; f += 0.0005) {
      stepWork(s, f);
      delivered = s.resources.wood > wood;
    }
    expect(delivered).toBe(true);
    if (v.task?.type !== 'gather') throw new Error('still at it');
    expect(v.task.door).toEqual(hallDoor(hallOf(s)));
  });

  it('moves to a free side when something stands hard against the front, and passes over a store shut in on every side', () => {
    const s = structuredClone(villages[0]);
    const v = s.villagers[0];
    const [x, y] = openSpot(s);
    const store = addStore(s, x, y);
    const [fx, fy] = hallDoor(store);
    expect(dropOffPoint(s, v, [x, y - 2])).toEqual([fx, fy]);
    addStore(s, x, y - 1.06).kind = 'well';
    const side = dropOffPoint(s, v, [x, y - 2]);
    expect(side).not.toEqual([fx, fy]);
    expect(blockedAt(s, ...side)).toBe(false);
    expect(Math.hypot(side[0] - x, side[1] - y)).toBeLessThan(1);
    for (const [dx, dy] of [[1.06, 0], [-1.06, 0], [0, 1.06]]) addStore(s, x + dx, y + dy).kind = 'well';
    expect(dropOffPoint(s, v, [x, y - 2])).toEqual(hallDoor(hallOf(s)));
  });

  it('does not make anyone jump when a nearer storehouse is finished while they work', async () => {
    const { gatherSpot } = await import('./orders');
    const s = createInitialState(1);
    const v = s.villagers[0];
    const h = hallOf(s);
    const tree = s.nodes.filter((n) => n.kind === 'tree' && Math.hypot(n.x - h.x, n.y - h.y) > 9).sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
    orderVillager(s, v.id, { type: 'node', id: tree.id, dayFraction: 0 });
    let prev: [number, number] | undefined;
    let longest = 0;
    for (let f = 0.001, i = 0; f < 0.4; f += 0.0005, i++) {
      stepWork(s, f);
      if (v.task?.type !== 'gather') break;
      const at = gatherSpot(s, v, v.task);
      if (prev) longest = Math.max(longest, Math.hypot(at[0] - prev[0], at[1] - prev[1]));
      prev = at;
      if (i === 60) addStore(s, h.x + (tree.x - h.x) * 0.7, h.y + (tree.y - h.y) * 0.7);
    }
    // 1200 units a day at 0.0005 of a day a step, and a little for where the step falls.
    expect(longest).toBeLessThan(balance.orders.walkUnitsPerDay * 0.0005 * 1.5);
  });

  it('sets out from home in the morning, not from the barn', () => {
    const s = createInitialState(1);
    const v = s.villagers[0];
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    orderVillager(s, v.id, { type: 'node', id: tree.id, dayFraction: 0 });
    stepWork(s, 1);
    s.day++;
    startDay(s);
    if (v.task?.type !== 'gather') throw new Error('the order stands');
    const [x, y] = bedOf(s, v)!.step!;
    expect(v.task.from).toEqual({ x, y });
  });
});

describe('storehouses away from the street', () => {
  it('may stand on any free ground', () => {
    expect(BUILDING_SPECS.storehouse.rule).toBe('open');
  });
});

describe('saves from before the barn', () => {
  const old = (s: GameState) => {
    const data = JSON.parse(serialize(s));
    data.version = 9;
    return JSON.stringify(data);
  };

  it('are given one near the street, on free ground, already finished', () => {
    for (const seed of [1, 2, 3]) {
      const s = createFullVillage(seed);
      for (let i = 0; i < 5; i++) advanceDay(s);
      const loaded = deserialize(old(s));
      const halls = loaded.buildings.filter((b) => b.kind === 'villageHall');
      expect(halls).toHaveLength(1);
      expect(halls[0].done).toBe(true);
      for (const b of loaded.buildings) if (b !== halls[0]) expect(obbOverlap(buildingObb(halls[0]), buildingObb(b))).toBe(false);
      for (const p of loaded.plots) expect(obbOverlap(buildingObb(halls[0]), p)).toBe(false);
      const [x, y] = hallDoor(halls[0]);
      expect(walkable(loaded, x, y)).toBe(true);
    }
  });

  it('keep their houses as drop-offs when there is no room for it', () => {
    const s = createFullVillage(1);
    s.explored.fill(0);
    const loaded = deserialize(old(s));
    expect(loaded.buildings.some((b) => b.kind === 'villageHall')).toBe(false);
  });

  it('do not gain a second one', () => {
    const s = createInitialState(1);
    expect(deserialize(old(s)).buildings.filter((b) => b.kind === 'villageHall')).toHaveLength(1);
    expect(deserialize(serialize(createFullVillage(1))).buildings.some((b) => b.kind === 'villageHall')).toBe(false);
  });
});
