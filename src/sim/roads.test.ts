import balance from './balance.json';
import { applyCommand } from './commands';
import { tooFarForHome, walkUnitsPerDay, wayTo } from './orders';
import { pathLength, routeBetween, type Pt } from './pathfinding';
import { distanceToPaths, pathSamples, pointAtLength } from './paths';
import { polylineLength } from './spline';
import { villagerPosition } from './positions';
import { travelAlong, travelLength } from './roads';
import { bareWorld } from './testing/testPose';
import type { GameState } from './state';

const P = balance.paths;

/** A blank summer meadow with no paths, and a point well inside it. */
function stage() {
  const s = bareWorld();
  s.day = balance.daysPerSeason;
  s.map.paths = [];
  for (const v of s.villagers) v.job = 'idle';
  const c = s.map.clearing!;
  const at: Pt = [c.x + 2, c.y + 2];
  return { s, at };
}

const lay = (s: GameState, points: Pt[], built?: number) => s.map.paths.push({ id: s.nextId++, points, width: P.width, built });

describe('walking on a path is quicker', () => {
  it('counts a stretch on a path as shorter than the same stretch over grass', () => {
    const { s, at } = stage();
    const walk: Pt[] = [at, [at[0] + 10, at[1]]];
    expect(travelLength(s.map, walk)).toBeCloseTo(10);
    lay(s, [...walk]);
    expect(travelLength(s.map, walk)).toBeCloseTo(10 / P.speedBoost, 1);
  });

  it('gives no boost on a path that is only marked out', () => {
    const { s, at } = stage();
    const walk: Pt[] = [at, [at[0] + 10, at[1]]];
    lay(s, [...walk], 0);
    expect(travelLength(s.map, walk)).toBeCloseTo(10);
  });

  it('covers more ground on the path than over grass in the same time', () => {
    const { s, at } = stage();
    const walk: Pt[] = [at, [at[0] + 10, at[1]], [at[0] + 20, at[1]]];
    lay(s, [walk[0], walk[1]]);
    expect(travelAlong(s.map, walk, 0.5)[0]).toBeGreaterThan(at[0] + 10.5);
  });

  it('brings a villager sent along a path there sooner', () => {
    const { s } = stage();
    const who = s.villagers.find((v) => v.age >= 20)!;
    const from = villagerPosition(s, who, 0, true);
    lay(s, [from, [from[0] + 12, from[1]]]);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: from[0] + 12, y: from[1], dayFraction: 0 } })).toBeNull();
    const days = (12 / walkUnitsPerDay(s) / P.speedBoost) * 1.05;
    expect(villagerPosition(s, who, days, true)[0]).toBeCloseTo(from[0] + 12, 1);
  });
});

describe('walks keep to the paths', () => {
  /** A path that goes round two sides of a shallow bend between two points. */
  const bend = (at: Pt): Pt[] => [at, [at[0] + 3, at[1] + 4], [at[0] + 12, at[1] + 4], [at[0] + 15, at[1]]];

  it('takes the path to the door rather than cutting across', () => {
    const { s, at } = stage();
    const end: Pt = [at[0] + 15, at[1]];
    lay(s, bend(at));
    const way = routeBetween(s, at, end);
    expect(pathLength(way)).toBeGreaterThan(16);
    for (let f = 0; f <= 1; f += 0.02) {
      const p = travelAlong(s.map, way, f);
      expect(distanceToPaths(s, p[0], p[1])).toBeLessThan(P.width);
    }
  });

  it('cuts across when the path goes much too far round', () => {
    const { s, at } = stage();
    lay(s, [at, [at[0], at[1] + 20], [at[0] + 10, at[1] + 20], [at[0] + 10, at[1]]]);
    expect(routeBetween(s, at, [at[0] + 10, at[1]])).toHaveLength(2);
  });

  it('joins a path part of the way along and leaves it near the end', () => {
    const { s, at } = stage();
    lay(s, [[at[0], at[1] + 2], [at[0] + 20, at[1] + 2]]);
    const way = routeBetween(s, at, [at[0] + 20, at[1]]);
    expect(way.filter((p) => Math.abs(p[1] - at[1] - 2) < 0.01).length).toBeGreaterThan(5);
  });

  it('follows from one path onto another that meets it', () => {
    const { s, at } = stage();
    const corner: Pt = [at[0], at[1] + 8];
    const end: Pt = [at[0] + 8, at[1] + 8];
    lay(s, [at, corner]);
    lay(s, [corner, end]);
    const way = routeBetween(s, at, end);
    expect(way.some((p) => Math.hypot(p[0] - corner[0], p[1] - corner[1]) < 1)).toBe(true);
  });

  it('takes the path once it is laid, forgetting the way across the grass', () => {
    const { s, at } = stage();
    const end: Pt = [at[0] + 15, at[1]];
    lay(s, bend(at), 0);
    expect(routeBetween(s, at, end)).toHaveLength(2);
    s.map.paths[0].built = 100;
    expect(routeBetween(s, at, end).length).toBeGreaterThan(2);
  });

  it('keeps its routes while only a little more is paved', () => {
    const { s, at } = stage();
    const end: Pt = [at[0] + 15, at[1]];
    lay(s, bend(at), 50);
    const way = routeBetween(s, at, end);
    s.map.paths[0].built = 51;
    expect(routeBetween(s, at, end)).toBe(way);
  });

  it('goes round rather than follow a path through a tree that has grown on it', () => {
    const { s, at } = stage();
    lay(s, bend(at));
    const line = pathSamples(s.map.paths[0]);
    const [x, y] = pointAtLength(line, polylineLength(line) / 2);
    s.nodes = [{ id: 1, kind: 'tree', x, y, amount: 10 }];
    const way = routeBetween(s, at, [at[0] + 15, at[1]]);
    expect(way).toHaveLength(2);
  });

  it('does not send someone to camp because the path home goes a long way round', () => {
    const { s, at } = stage();
    const far = balance.orders.campDistance * 0.9;
    const home: Pt = [at[0] + far, at[1]];
    lay(s, [at, [at[0] + far / 2, at[1] + far * 0.55], home]);
    expect(pathLength(wayTo(s, at, home))).toBeGreaterThan(balance.orders.campDistance);
    expect(tooFarForHome(s, home, at)).toBe(false);
  });

  it('nor when the walk was first asked for the other way round', () => {
    const { s, at } = stage();
    const far = balance.orders.campDistance * 0.9;
    const home: Pt = [at[0] + far, at[1]];
    lay(s, [at, [at[0] + far / 2, at[1] + far * 0.55], home]);
    wayTo(s, home, at);
    expect(tooFarForHome(s, home, at)).toBe(false);
  });

  it('works out a walk from a doorstep once, not every time it is asked', () => {
    const { s, at } = stage();
    const door = Object.assign([at[0], at[1]] as Pt, { step: [at[0] + 1, at[1]] as Pt });
    const end: Pt = [at[0] + 10, at[1]];
    expect(wayTo(s, door, end)).toBe(wayTo(s, door, end));
  });
});
