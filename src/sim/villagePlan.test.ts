import { hasSpot } from './building';
import { obbCorners, obbOverlap, obbPolylineDistance, pointInObb } from './geom';
import { createFullVillage as newVillage, createInitialState as newGame, layOutPlannedVillage, type GameState } from './state';
import { openMap } from './testing/openMap';

/** These tests place things anywhere on the map, so the fog is lifted. */
const createFullVillage = (...args: Parameters<typeof newVillage>) => openMap(newVillage(...args));
const createInitialState = (...args: Parameters<typeof newGame>) => openMap(newGame(...args));
import { inClearing, terrainHeight } from './terrain';
import { nearestOnPolyline, polylineLength } from './spline';
import { unlockAll } from './unlocks';
import { distanceToPaths, pathSamples } from './paths';
import { distanceToRegion } from './world';
import balance from './balance.json';
import { planVillage } from './villagePlan';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const villages = SEEDS.map((seed) => createInitialState(seed));

const home = (s: GameState) => s.buildings.find((b) => b.kind === 'house')!;

describe('the starting village layout', () => {
  it('is the same for the same seed', () => {
    expect(planVillage(5, 36, 26)).toEqual(planVillage(5, 36, 26));
    expect(createInitialState(5).plots).toEqual(createInitialState(5).plots);
  });

  it('lies in different places on different maps', () => {
    const spots = new Set(villages.map((s) => `${Math.round(home(s).x / 4)},${Math.round(home(s).y / 4)}`));
    expect(spots.size).toBeGreaterThan(8);
  });

  it('runs its street mostly east-west on some maps and north-south on others', () => {
    const horizontal = villages.map((s) => {
      const pts = s.map.paths[0].points;
      const [a, b] = [pts[0], pts.at(-1)!];
      return Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    });
    expect(horizontal).toContain(true);
    expect(horizontal).toContain(false);
  });

  it('puts its plots square to the path on either side of it, the house on the first', () => {
    const sides = new Set<number>();
    const bothSides = villages.filter((s) => {
      const line = pathSamples(s.map.paths[0]);
      const mine = new Set<number>();
      for (const p of s.plots) {
        // The depth axis runs away from the path, so it lies across the path's tangent where the plot's front meets it.
        const depth: [number, number] = [-Math.sin(p.rot), Math.cos(p.rot)];
        const n = nearestOnPolyline(line, [p.x - (depth[0] * p.h) / 2, p.y - (depth[1] * p.h) / 2]);
        expect(Math.abs(depth[0] * n.tangent[0] + depth[1] * n.tangent[1])).toBeLessThan(0.25);
        const side = Math.sign((p.x - n.point[0]) * -n.tangent[1] + (p.y - n.point[1]) * n.tangent[0]);
        sides.add(side);
        mine.add(side);
      }
      return mine.size === 2;
    });
    expect(sides).toEqual(new Set([1, -1]));
    expect(bothSides.length).toBeGreaterThan(villages.length / 2);
  });

  it('keeps one street of a few units, its plots beside it and apart, and the house on the first plot', () => {
    for (const s of villages) {
      expect(s.map.paths).toHaveLength(1);
      const length = polylineLength(pathSamples(s.map.paths[0]));
      expect(length).toBeGreaterThanOrEqual(4.5);
      expect(length).toBeLessThanOrEqual(24);
      const line = pathSamples(s.map.paths[0]);
      const clear = balance.paths.width / 2 + balance.placement.pathClearance;
      s.plots.forEach((p, i) => {
        expect(p).toMatchObject({ w: balance.placement.plot.width, h: balance.map.plotDepth, pathId: s.map.paths[0].id });
        // Its front stands just clear of the path, never touching it and never far from it.
        const d = obbPolylineDistance(p, line);
        expect(d).toBeGreaterThanOrEqual(clear - 1e-6);
        expect(d).toBeLessThan(clear + 0.7);
        for (const o of s.plots.slice(i + 1)) expect(obbOverlap(p, o)).toBe(false);
      });
      const h = home(s);
      expect(s.plots.some((p) => obbCorners(h).every((c) => pointInObb(c, { ...p, w: p.w + 0.02, h: p.h + 0.02 })))).toBe(true);
    }
  });

  it('sits in a level, open clearing that moves with it', () => {
    for (const s of villages) {
      const points = [...pathSamples(s.map.paths[0]), ...s.plots.flatMap((p) => obbCorners(p))];
      for (const [x, y] of points) expect(inClearing(s.map, x, y)).toBe(true);
      const heights = points.map(([x, y]) => terrainHeight(s.map, x, y));
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.01);
    }
  });

  it('still leaves room on every map for a reed bed, clay pit, woodcutter, field and green, and a thicket near home', () => {
    for (const s of villages) {
      unlockAll(s);
      for (const kind of ['reedBed', 'clayPit', 'woodcutterHut', 'field', 'green'] as const) expect(hasSpot(s, kind)).toBe(true);
      const h = home(s);
      expect(s.nodes.filter((n) => n.kind === 'bush' && Math.hypot(n.x - h.x, n.y - h.y) <= 6).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives the first house its own roof, porch and shutters on different maps', () => {
    const looks = new Set(villages.map((s) => JSON.stringify(home(s).house)));
    expect(looks.size).toBeGreaterThan(3);
  });

  it('leaves the test village of four families where it always was', () => {
    const s = createFullVillage(3);
    const half = balance.paths.width / 2;
    expect(distanceToPaths(s, 9.5, 13.5)).toBeLessThanOrEqual(half);
    expect(distanceToPaths(s, 26.5, 13.5)).toBeLessThanOrEqual(half);
  });
});

describe('the starting village path', () => {
  it('is one gently curved path through three to five control points', () => {
    for (const s of villages) {
      expect(s.map.paths).toHaveLength(1);
      expect(s.map.paths[0].points.length).toBeGreaterThanOrEqual(3);
      expect(s.map.paths[0].points.length).toBeLessThanOrEqual(5);
      expect(s.map.paths[0].width).toBe(balance.paths.width);
    }
  });

  it('has a plan with the path as control points', () => {
    const plan = planVillage(5, 36, 26);
    expect(plan.path.length).toBeGreaterThanOrEqual(3);
    expect(plan.path.length).toBeLessThanOrEqual(5);
  });

  it('is not perfectly straight on every map', () => {
    const wobbly = villages.filter((s) => {
      const [a, , b] = [s.map.paths[0].points[0], 0, s.map.paths[0].points.at(-1)!];
      return s.map.paths[0].points.some(([x, y]) => {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / len > 0.1;
      });
    });
    expect(wobbly.length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('never has a sample in or beside the pond, for seeds 1 to 20', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createInitialState(seed);
      expect(s.map.paths).toHaveLength(1);
      for (const [x, y] of pathSamples(s.map.paths[0])) {
        expect(distanceToRegion(s.map, 'pond', x, y)).toBeGreaterThanOrEqual(balance.paths.width / 2);
        expect(x).toBeGreaterThan(0);
        expect(y).toBeGreaterThan(0);
        expect(x).toBeLessThan(s.map.width);
        expect(y).toBeLessThan(s.map.height);
      }
    }
  }, 60_000);

  it('stays inside the level clearing', () => {
    for (const s of villages)
      for (const [x, y] of pathSamples(s.map.paths[0])) expect(inClearing(s.map, x, y)).toBe(true);
  });
});

describe('laying out a plan', () => {
  it('fails loudly instead of quietly leaving out a plot the plan got wrong', () => {
    const s = createInitialState(1);
    const plan = planVillage(1, s.map.width, s.map.height);
    // An empty plot nowhere near the street.
    const bad = { ...plan, emptyPlots: [{ x: plan.path[0][0] + 6, y: plan.path[0][1] + 6, rot: 0, w: 1.2, h: 3 }] };
    s.map.paths = [];
    s.plots = [];
    s.buildings = [];
    expect(() => layOutPlannedVillage(s, bad)).toThrow(/plot/i);
  });
});

describe('planVillage with an awkward plot spacing', () => {
  it('still finds a home plot when the usual spacing leaves no room along the path', () => {
    const spacing = balance.placement.plot.spacing;
    balance.placement.plot.spacing = 1000;
    try {
      const plan = planVillage(5, 36, 26);
      expect(plan.home).toBeDefined();
      expect(plan.path.length).toBeGreaterThan(1);
    } finally {
      balance.placement.plot.spacing = spacing;
    }
  });
});
