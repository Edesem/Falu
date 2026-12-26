import balance from './balance.json';
import { hasSpot } from './building';
import { generateMap, type GameMap } from './map';
import { generateNodes } from './nodes';
import { createFullVillage as newVillage } from './state';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenFullVillage as createFullVillage, createOpenInitialState as createInitialState } from './testing/openMap';
import { unlockAll } from './unlocks';
import { polygonArea } from './geom';
import { distanceToRegion } from './world';
import { forestCells, generateHills, generateTerrain, hillHeightAt, terrainHeight, vertexHeight } from './terrain';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const maps = SEEDS.map((s) => generateMap(s));

/** Remembers one result per seed: building a world is the slow part of these tests, and several of them only read the same ones. */
function perSeed<T>(make: (seed: number) => T): (seed: number) => T {
  const made = new Map<number, T>();
  return (seed) => {
    if (!made.has(seed)) made.set(seed, make(seed));
    return made.get(seed)!;
  };
}
const treesOf = perSeed((s) => generateNodes(generateMap(s), s).filter((n) => n.kind === 'tree'));
/** The new game of a seed, explored and with every building unlocked. Shared between tests: read it, never change it. */
const openWorld = perSeed((s) => {
  const state = createInitialState(s);
  unlockAll(state);
  return state;
});
const polygonOf = (m: GameMap, kind: 'pond' | 'clay') => m.regions.find((r) => r.kind === kind)!.points;
const centroid = (poly: [number, number][]) => poly.reduce(([a, b], [x, y]) => [a + x / poly.length, b + y / poly.length], [0, 0]);

const C = balance.map.clearing;
const inClearing = (x: number, y: number) => x >= C.x && y >= C.y && x < C.x + C.w && y < C.y + C.h;

describe('random worlds', () => {
  it('range from open plains with little wood to dense forest', () => {
    const cover = SEEDS.map((s) => treesOf(s).length / (maps[0].width * maps[0].height));
    expect(Math.min(...cover)).toBeLessThan(0.08);
    expect(Math.max(...cover)).toBeGreaterThan(0.2);
  }, 60_000);

  it('always leave some forest to cut and a spot for a woodcutter', () => {
    for (const s of SEEDS) {
      const state = openWorld(s);
      expect(state.nodes.filter((n) => n.kind === 'tree').length).toBeGreaterThanOrEqual(balance.map.forest.minTrees);
      expect(hasSpot(state, 'woodcutterHut')).toBe(true);
    }
  }, 60_000);

  it('put the lake in different places, sizes and shapes', () => {
    const ponds = maps.filter((m) => m.regions.some((r) => r.kind === 'pond')).map((m) => polygonOf(m, 'pond'));
    const sizes = ponds.map(polygonArea);
    expect(Math.min(...sizes)).toBeGreaterThan(0);
    expect(Math.max(...sizes)).toBeGreaterThan(Math.min(...sizes) * 2);
    const places = new Set(ponds.map((p) => centroid(p).map((v) => Math.round(v / 4)).join()));
    expect(places.size).toBeGreaterThan(5);
    // Not just ellipses: some lakes are wider than they are tall and some the other way round.
    const aspect = ponds.map((p) => {
      const xs = p.map((c) => c[0]);
      const ys = p.map((c) => c[1]);
      return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
    });
    expect(Math.min(...aspect)).toBeLessThan(1);
    expect(Math.max(...aspect)).toBeGreaterThan(1.3);
  });

  it('put the clay pit in different places, with room for a pit', () => {
    const places = new Set<string>();
    for (const s of SEEDS) {
      const state = openWorld(s);
      expect(hasSpot(state, 'clayPit')).toBe(true);
      places.add(centroid(polygonOf(state.map, 'clay')).map((v) => Math.round(v / 4)).join());
    }
    expect(places.size).toBeGreaterThan(5);
  }, 60_000);

  it('always leave room for a reed bed by the lake', () => {
    for (const s of SEEDS) {
      const state = openWorld(s);
      expect(hasSpot(state, 'reedBed')).toBe(true);
    }
  }, 60_000);

  it('keep the village clearing open meadow, so both starting villages fit', () => {
    for (const s of SEEDS) {
      const m = maps[s - 1];
      for (const t of treesOf(s)) expect(inClearing(t.x, t.y)).toBe(false);
      // Neither the lake nor the clay pit reaches into the clearing.
      for (let x = C.x; x <= C.x + C.w; x += 0.5)
        for (const y of [C.y, C.y + C.h]) for (const kind of ['pond', 'clay'] as const) expect(distanceToRegion(m, kind, x, y)).toBeGreaterThan(0);
    }
    for (const s of SEEDS.slice(0, 10)) expect(() => createFullVillage(s)).not.toThrow();
  }, 60_000);
});

describe('terrain heights', () => {
  it('give every lattice vertex a height', () => {
    for (const m of maps) expect(m.heights).toHaveLength((m.width + 1) * (m.height + 1));
  });

  it('are not flat: each map has rises and dips, some much hillier than others', () => {
    const relief = maps.map((m) => Math.max(...m.heights!) - Math.min(...m.heights!));
    for (const r of relief) expect(r).toBeGreaterThan(0.3);
    expect(Math.max(...relief)).toBeGreaterThan(Math.min(...relief) * 1.8);
  });

  it('keep the village clearing level', () => {
    for (const m of maps) {
      const hs: number[] = [];
      for (let y = C.y; y <= C.y + C.h; y++) for (let x = C.x; x <= C.x + C.w; x++) hs.push(vertexHeight(m, x, y));
      expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(0.01);
    }
  });

  it('sit the lake in a hollow: water never spills over its shore', () => {
    for (const m of maps) {
      if (m.waterLevel === undefined) continue;
      const level = m.waterLevel;
      for (let y = 0; y <= m.height; y++)
        for (let x = 0; x <= m.width; x++) {
          const d = distanceToRegion(m, 'pond', x, y);
          if (d <= 0) expect(terrainHeight(m, x, y)).toBeLessThanOrEqual(level + 1e-6);
          // The ground around the lake, a few units out, is at least as high as the water (unless a stream cuts its channel there).
          else if (d < 3 && !m.streams) expect(terrainHeight(m, x, y)).toBeGreaterThanOrEqual(level - 1e-6);
        }
    }
  });

  it('terrainHeight follows the corners inside the map and meets them at the edge', () => {
    const m = maps[0];
    expect(terrainHeight(m, 3, 4)).toBeCloseTo(vertexHeight(m, 3, 4));
    const mid = terrainHeight(m, 3.5, 4);
    expect(mid).toBeCloseTo((vertexHeight(m, 3, 4) + vertexHeight(m, 4, 4)) / 2);
    expect(terrainHeight(m, -0.001, 10)).toBeCloseTo(terrainHeight(m, 0, 10), 2);
    expect(terrainHeight(m, m.width + 0.001, 5)).toBeCloseTo(terrainHeight(m, m.width, 5), 2);
  });

  it('raise hills around the map, higher on some maps than others', () => {
    const rise = maps.map((m) => {
      let sum = 0;
      for (let i = 0; i < 40; i++) sum += terrainHeight(m, -20, i * 2 - 20) - terrainHeight(m, 0, Math.min(m.height, Math.max(0, i * 2 - 20)));
      return sum / 40;
    });
    for (const r of rise) expect(r).toBeGreaterThan(0.5);
    expect(Math.max(...rise)).toBeGreaterThan(Math.min(...rise) * 1.8);
  });

  it('are flat for maps from old saves that have no heights', () => {
    const m = generateMap(1);
    delete m.heights;
    expect(terrainHeight(m, 5.5, 7.2)).toBe(0);
    expect(vertexHeight(m, 5, 7)).toBe(0);
  });
});

describe('placing the lake and clay pit on a cramped map', () => {
  it('falls back to a small pond and pit instead of failing', () => {
    for (const seed of [1, 2, 3]) {
      const t = generateTerrain(seed, 13, 8);
      expect(t.regions.map((r) => r.kind)).toEqual(['pond', 'clay']);
      for (const r of t.regions) expect(polygonArea(r.points)).toBeGreaterThan(0);
    }
  });
});

describe('lake and clay pit polygons', () => {
  const S20 = Array.from({ length: 20 }, (_, i) => i + 1);

  it('store a counter-clockwise lake and clay pit polygon on the map', () => {
    for (const s of S20) {
      const m = generateMap(s);
      // The lake comes first when the map has one; some maps have only streams.
      expect(m.regions.map((r) => r.kind)).toEqual(m.regions.length === 2 ? ['pond', 'clay'] : ['clay']);
      for (const r of m.regions) expect(polygonArea(r.points)).toBeGreaterThan(0);
      expect(m.regions[m.regions.length - 1].points.length).toBe(balance.map.regionVertices);
    }
  });

  it('are at least the minimum area', () => {
    for (const s of S20) {
      const regions = generateMap(s).regions;
      const clay = regions[regions.length - 1];
      // The smallest pond a size class makes, or the 2 x 2 square the map falls back on when nothing fits.
      if (regions.length === 2) expect(polygonArea(regions[0].points)).toBeGreaterThanOrEqual(4);
      expect(polygonArea(clay.points)).toBeGreaterThanOrEqual(balance.map.clay.minArea);
    }
  });

  it('are the same for the same seed', () => {
    expect(generateMap(7).regions).toEqual(generateMap(7).regions);
    expect(generateMap(7).regions).not.toEqual(generateMap(8).regions);
  });
});

describe('wood near the start (#229)', () => {
  const near = balance.map.forest.startWood;
  // Distance from a cell's centre to the village clearing's rectangle.
  const distToClearing = (c: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
    Math.hypot(Math.max(0, c.x - x - 0.5, x + 0.5 - c.x - c.w), Math.max(0, c.y - y - 0.5, y + 0.5 - c.y - c.h));

  it.each([7, 17, 30, 20, 12, 27])('keeps enough forest close to the clearing even on a thin map (seed %i)', (seed) => {
    const s = newVillage(seed);
    const c = s.map.clearing!;
    const cells = forestCells(s.map, s.rngSeed).filter(([x, y]) => distToClearing(c, x, y) <= near.radius);
    expect(cells.length).toBeGreaterThanOrEqual(near.minCells);
  });

  it.each([7, 17, 30, 20, 12, 27])('still stands that many trees near the clearing once spacing has thinned them (seed %i)', (seed) => {
    const s = newVillage(seed);
    const c = s.map.clearing!;
    const trees = s.nodes.filter((n) => n.kind === 'tree' && distToClearing(c, Math.floor(n.x), Math.floor(n.y)) <= near.radius);
    expect(trees.length).toBeGreaterThanOrEqual(near.minTrees);
  });

  it.each([7, 17, 30, 20, 12, 27])('keeps at least minTrees trees on a thin map (seed %i)', (seed) => {
    const s = newVillage(seed);
    expect(s.nodes.filter((n) => n.kind === 'tree').length).toBeGreaterThanOrEqual(balance.map.forest.minTrees);
  });

  it('does not change how many trees a map has', () => {
    const s = newVillage(7);
    const target = Math.max(balance.map.forest.minTrees, Math.round((s.map.forestCover ?? 0) * s.map.width * s.map.height));
    expect(forestCells(s.map, s.rngSeed).length).toBe(target);
  });
});

describe('distinct hills', () => {
  const W = balance.map.width;
  const H = balance.map.height;
  const hillsOf = (s: number) => generateHills(s, W, H, C);

  it('rise on every map, each a clear mound that stands well above the rolling ground', () => {
    for (const s of SEEDS) {
      const hills = hillsOf(s);
      expect(hills.length).toBeGreaterThanOrEqual(balance.map.hills.count[0]);
      for (const h of hills) {
        expect(h.height).toBeGreaterThanOrEqual(2.4);
        expect(hillHeightAt([h], h.x, h.y)).toBeCloseTo(h.height, 1);
      }
    }
  });

  it('differ between seeds in number, place and height', () => {
    const counts = new Set(SEEDS.map((s) => hillsOf(s).length));
    expect(counts.size).toBeGreaterThan(1);
    const heights = SEEDS.flatMap((s) => hillsOf(s).map((h) => h.height));
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights) * 1.5);
    const places = new Set(SEEDS.flatMap((s) => hillsOf(s).map((h) => `${Math.round(h.x / 8)},${Math.round(h.y / 8)}`)));
    expect(places.size).toBeGreaterThan(8);
  });

  it('are the same for the same seed', () => {
    expect(hillsOf(7)).toEqual(hillsOf(7));
  });

  it('are climbable: no hill flank is steeper than the limit, so a hill is never a cliff or a mountain', () => {
    for (const s of SEEDS) {
      const hills = hillsOf(s);
      let steepest = 0;
      for (let y = 0; y <= H; y++)
        for (let x = 0; x <= W; x++) {
          const here = hillHeightAt(hills, x, y);
          steepest = Math.max(steepest, Math.abs(hillHeightAt(hills, x + 1, y) - here), Math.abs(hillHeightAt(hills, x, y + 1) - here));
        }
      expect(steepest).toBeLessThanOrEqual(balance.map.hills.maxSlope);
    }
  });

  it('leave the village clearing alone, and keep clear of it however much the outline wobbles', () => {
    for (const s of SEEDS) {
      for (const h of hillsOf(s)) {
        expect(inClearing(h.x, h.y)).toBe(false);
        for (let x = C.x; x <= C.x + C.w; x += 2) for (let y = C.y; y <= C.y + C.h; y += 2) expect(hillHeightAt([h], x, y)).toBe(0);
      }
    }
  });

  it('stand on the map: no summit lies nearer the border than half the hill\'s radius', () => {
    for (const s of SEEDS)
      for (const h of hillsOf(s)) {
        const reach = Math.max(h.rx, h.ry);
        expect(Math.min(h.x, W - h.x, h.y, H - h.y)).toBeGreaterThanOrEqual(reach * 0.5 - 1e-6);
      }
  });

  it('keep the whole foot, wobble included, outside the clearing\'s blend', () => {
    for (const s of SEEDS)
      for (const h of hillsOf(s)) {
        for (let x = C.x - 3; x <= C.x + C.w + 3; x += 1) for (let y = C.y - 3; y <= C.y + C.h + 3; y += 1) expect(hillHeightAt([h], x, y)).toBe(0);
      }
  });

  it('make the land hillier than before: most maps carry a rise of several units', () => {
    const relief = maps.map((m) => Math.max(...m.heights!) - Math.min(...m.heights!));
    expect(relief.filter((r) => r >= 4).length).toBeGreaterThan(SEEDS.length * 0.9);
  });
});
