import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { pointInObb } from './geom';
import { pathLength } from './pathfinding';
import { endOrdersInside, stepWork, walkUnitsPerDay, walkerSpot, yardOf } from './orders';
import { villagerPosition } from './positions';
import { deserialize, serialize } from './save';
import type { GameState, Task, Villager } from './state';
import { bareWorld } from './testing/testPose';
import type { Building } from './map';
import type { GameNode } from './nodes';

type Go = Extract<Task, { type: 'go' }>;
type Pt = [number, number];

/** A blank summer meadow with no jobs and one grown-up, who stands at the middle of the clearing. */
function stage() {
  const s = bareWorld();
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  const who = s.villagers.find((v) => v.age >= 20)!;
  const at = villagerPosition(s, who, 0, true);
  return { s, who, at };
}

/** A solid block of a building, `w` wide and `h` deep, centred at a point. */
function block(s: GameState, [x, y]: Pt, w: number, h: number, kind: Building['kind'] = 'storehouse'): Building {
  const b = addBuilding(s, kind, { x, y, rot: 0 }, { done: true });
  b.w = w;
  b.h = h;
  return b;
}

function addNode(s: GameState, kind: GameNode['kind'], x: number, y: number): GameNode {
  const n: GameNode = { id: s.nextId++, kind, x, y, amount: 10 };
  s.nodes = [...s.nodes, n];
  return n;
}

const goTo = (s: GameState, who: Villager, x: number, y: number, dayFraction?: number) =>
  applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y, dayFraction } });

/** Where the villager is drawn at 2000 moments of the day: a step of well under half a unit at walking pace. */
const day = (s: GameState, who: Villager): Pt[] => Array.from({ length: 2001 }, (_, i) => villagerPosition(s, who, i / 2000, true));

describe('a move order will not end on something solid', () => {
  it.each(['tree', 'stone', 'bush', 'outcrop'] as const)('refuses a spot on a %s', (kind) => {
    const { s, who, at } = stage();
    const n = addNode(s, kind, at[0] + 8, at[1]);
    expect(goTo(s, who, n.x, n.y)).toBe("They can't walk there");
    expect(who.task).toBeUndefined();
  });

  it('refuses a spot in a plot', () => {
    const { s, who, at } = stage();
    s.plots.push({ id: s.nextId++, x: at[0] + 8, y: at[1], rot: 0, w: 2, h: 2, pathId: 0 });
    expect(goTo(s, who, at[0] + 8, at[1])).toBe("They can't walk there");
  });

  it('allows a spot right beside a tree, where a woodcutter stands', () => {
    const { s, who, at } = stage();
    const n = addNode(s, 'tree', at[0] + 8, at[1]);
    expect(goTo(s, who, n.x + 0.6, n.y)).toBeNull();
  });

  it('refuses a spot nobody can get to', () => {
    const { s, who, at } = stage();
    const [tx, ty] = [at[0] + 12, at[1]];
    block(s, [tx, ty - 3], 8, 1);
    block(s, [tx, ty + 3], 8, 1);
    block(s, [tx - 4, ty], 1, 7);
    block(s, [tx + 4, ty], 1, 7);
    expect(goTo(s, who, tx, ty)).toBe("They can't find a way there");
    expect(who.task).toBeUndefined();
  });
});

describe('a move order goes round things', () => {
  it('walks round a building in the way, and arrives', () => {
    const { s, who, at } = stage();
    const wall = block(s, [at[0] + 6, at[1]], 3, 8);
    const target: Pt = [at[0] + 12, at[1]];
    expect(goTo(s, who, target[0], target[1])).toBeNull();
    const t = who.task as Go;
    expect(t.path!.length).toBeGreaterThan(2);
    expect(pathLength(t.path!)).toBeGreaterThan(12);
    for (const p of day(s, who)) expect(pointInObb(p, wall)).toBe(false);
    expect(day(s, who).at(-1)).toEqual(target);
  });

  it('keeps clear of trees, stones, bushes and plots on the way', () => {
    const { s, who, at } = stage();
    s.plots.push({ id: s.nextId++, x: at[0] + 4, y: at[1], rot: 0, w: 2, h: 3, pathId: 0 });
    const n1 = addNode(s, 'tree', at[0] + 8, at[1] + 0.1);
    const n2 = addNode(s, 'stone', at[0] + 10.5, at[1] - 0.2);
    const n3 = addNode(s, 'bush', at[0] + 13, at[1]);
    expect(goTo(s, who, at[0] + 16, at[1])).toBeNull();
    for (const p of day(s, who)) {
      expect(pointInObb(p, s.plots[0])).toBe(false);
      for (const n of [n1, n2, n3]) expect(Math.hypot(p[0] - n.x, p[1] - n.y)).toBeGreaterThanOrEqual(0.1);
    }
  });

  it('walks the longer way at the same pace, so the detour takes longer', () => {
    const { s, who, at } = stage();
    block(s, [at[0] + 6, at[1]], 3, 8);
    goTo(s, who, at[0] + 12, at[1]);
    const t = who.task as Go;
    const straightDays = 12 / walkUnitsPerDay(s);
    // At the moment a straight walk would end they are not there yet...
    const p = villagerPosition(s, who, straightDays * 1.05, true);
    expect(Math.hypot(p[0] - t.x, p[1] - t.y)).toBeGreaterThan(0.5);
    // ...but they get there when the real distance has been walked.
    const p2 = villagerPosition(s, who, (pathLength(t.path!) / walkUnitsPerDay(s)) * 1.01, true);
    expect(Math.hypot(p2[0] - t.x, p2[1] - t.y)).toBeLessThan(1e-6);
  });

  it('has no path to store when the way is clear', () => {
    const { s, who, at } = stage();
    goTo(s, who, at[0] + 12, at[1]);
    expect((who.task as Go).path).toBeUndefined();
  });

  it('is kept by a save', () => {
    const { s, who, at } = stage();
    block(s, [at[0] + 6, at[1]], 3, 8);
    goTo(s, who, at[0] + 12, at[1]);
    const loaded = deserialize(serialize(s));
    expect((loaded.villagers.find((v) => v.id === who.id)!.task as Go).path).toEqual((who.task as Go).path);
  });

  it('finds a new way round a building put down across the route after the order was given', () => {
    const { s, who, at } = stage();
    goTo(s, who, at[0] + 12, at[1]);
    expect((who.task as Go).path).toBeUndefined();
    s.dayClock = 0.001; // a little way along
    const wall = block(s, [at[0] + 6, at[1]], 3, 8);
    endOrdersInside(s, wall); // what placing a building does
    const t = who.task as Go;
    expect(t.path!.length).toBeGreaterThan(2);
    for (const p of day(s, who).filter((_, i) => i >= 2)) expect(pointInObb(p, wall)).toBe(false);
    expect(day(s, who).at(-1)).toEqual([at[0] + 12, at[1]]);
  });

  it('leaves a walk alone when the new building is nowhere near it', () => {
    const { s, who, at } = stage();
    goTo(s, who, at[0] + 12, at[1]);
    const before = { ...(who.task as Go) };
    endOrdersInside(s, block(s, [at[0] + 6, at[1] + 20], 3, 3));
    expect(who.task).toEqual(before);
  });
});

describe('a walk that a new building seals off', () => {
  it('ends, and the chronicle says why', () => {
    const { s, who, at } = stage();
    const [tx, ty] = [at[0] + 12, at[1]];
    goTo(s, who, tx, ty);
    s.dayClock = 0.001;
    // The spot is walled in by the new building and three that were already up.
    for (const [x, y, w, h] of [[tx, ty - 3, 8, 1], [tx - 4, ty, 1, 7], [tx, ty + 3, 8, 1]]) endOrdersInside(s, block(s, [x, y], w, h)); // walks round to the open side
    expect(who.task).toBeDefined();
    endOrdersInside(s, block(s, [tx + 4, ty], 1, 7)); // and the last side is closed
    expect(who.task).toBeUndefined();
    expect(s.log.at(-1)!.text).toMatch(/no way/);
  });
});

describe('sent too far to come home from', () => {
  it('is judged by the walk, not the straight line, so a spot behind a wall is too far', () => {
    const { s, who, at } = stage();
    const reach = (balance.orders.dailyTripMax * balance.orders.walkUnitsPerDay);
    const spot: Pt = [at[0] + reach * 0.9, at[1]]; // near enough as the crow flies
    block(s, [at[0] + reach * 0.45, at[1]], 1, reach * 1.2); // but a long way round
    expect(goTo(s, who, spot[0], spot[1])).toBeNull();
    const t = who.task as Go;
    t.walked = 1;
    const yard = yardOf(s, who);
    expect(walkerSpot(s, t, yard, 0.95, yard)).toEqual(spot); // still there at night: they camp
  });
});

describe('the daily walk to work goes round things', () => {
  it('a woodcutter walks round a building between their home and their hut', () => {
    const { s, who, at } = stage();
    who.job = 'woodcutter';
    const hut = block(s, [at[0] + 16, at[1]], 2, 2, 'woodcutterHut');
    const wall = block(s, [at[0] + 8, at[1]], 3, 8);
    expect(pointInObb([hut.x, hut.y], hut)).toBe(true);
    const seen = day(s, who);
    for (const p of seen) expect(pointInObb(p, wall)).toBe(false);
    // They do get to the hut and home again.
    expect(Math.hypot(seen[1000][0] - hut.x, seen[1000][1] - hut.y)).toBeLessThan(2);
    expect(Math.hypot(seen[2000][0] - at[0], seen[2000][1] - at[1])).toBeLessThan(1e-6);
  });
});

describe('gatherers go round things', () => {
  it('a gatherer walks round a building on the way to their tree and back', () => {
    const { s, who, at } = stage();
    const wall = block(s, [at[0] + 6, at[1]], 3, 8);
    const tree = addNode(s, 'tree', at[0] + 12, at[1]);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id, dayFraction: 0 } })).toBeNull();
    for (let f = 0.0005; f <= 0.05; f += 0.0005) {
      stepWork(s, f);
      expect(pointInObb(villagerPosition(s, who, f, true), wall)).toBe(false);
    }
  });
});
