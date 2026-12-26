import balance from './balance.json';
import { polygonArea, distanceToPolygon, pointInPolygon } from './geom';
import { generateMap, type GameMap, type Stream } from './map';
import { MAP_SIZES } from './newGame';
import { deserialize, serialize } from './save';
import { createInitialState } from './state';
import { hasSpot } from './building';
import { createOpenInitialState } from './testing/openMap';
import { unlockAll } from './unlocks';
import { distanceToWater, inWater } from './world';
import { forestCells, generateHills, generateTerrain, hillHeightAt, terrainHeight } from './terrain';
import { streamDistance } from './streams';

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const maps = SEEDS.map((s) => generateMap(s));
const lakeOf = (m: GameMap) => m.regions.find((r) => r.kind === 'pond')?.points;
const streamsOf = (m: GameMap): Stream[] => m.streams ?? [];
const C = balance.map.clearing;

const end = (s: Stream) => s.points[s.points.length - 1];
const start = (s: Stream) => s.points[0];
const atEdge = (m: GameMap, [x, y]: [number, number]) => x <= 0.001 || y <= 0.001 || x >= m.width - 0.001 || y >= m.height - 0.001;

describe('lakes of every size and shape', () => {
  const areas = maps.map((m) => (lakeOf(m) ? polygonArea(lakeOf(m)!) : 0)).filter((a) => a > 0);

  it('range from tiny ponds to huge lakes', () => {
    expect(Math.min(...areas)).toBeLessThan(10);
    expect(Math.max(...areas)).toBeGreaterThan(300);
  });

  it('are sometimes missing, and then a river or creek supplies the water', () => {
    const noLake = maps.filter((m) => !lakeOf(m));
    expect(noLake.length).toBeGreaterThan(3);
    expect(noLake.length).toBeLessThan(maps.length / 3);
    for (const m of noLake) {
      expect(streamsOf(m).length).toBeGreaterThan(0);
      expect(m.waterLevel).toBeUndefined();
    }
  });

  it('are one smooth counter-clockwise polygon on the map, clear of the village clearing', () => {
    for (const m of maps) {
      const lake = lakeOf(m);
      if (!lake) continue;
      expect(polygonArea(lake)).toBeGreaterThan(0);
      for (const [x, y] of lake) {
        expect(x).toBeGreaterThan(0);
        expect(y).toBeGreaterThan(0);
        expect(x).toBeLessThan(m.width);
        expect(y).toBeLessThan(m.height);
      }
      for (let x = C.x; x <= C.x + C.w; x += 1) for (let y = C.y; y <= C.y + C.h; y += 1) expect(pointInPolygon([x, y], lake)).toBe(false);
      expect(lake.length).toBeLessThan(1500);
    }
  });

  it('take long thin shapes and round ones, and kidney shapes that are not convex', () => {
    const aspect = maps.filter((m) => lakeOf(m)).map((m) => {
      const xs = lakeOf(m)!.map((p) => p[0]);
      const ys = lakeOf(m)!.map((p) => p[1]);
      return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
    });
    expect(Math.min(...aspect)).toBeLessThan(0.6);
    expect(Math.max(...aspect)).toBeGreaterThan(1.8);
    const nonConvex = maps.filter((m) => {
      const lake = lakeOf(m);
      if (!lake || polygonArea(lake) < 60) return false;
      let hull = 0;
      const n = lake.length;
      for (let i = 0; i < n; i++) {
        const [a, b, c] = [lake[i], lake[(i + 1) % n], lake[(i + 2) % n]];
        if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-6) hull++;
      }
      return hull > 4;
    });
    expect(nonConvex.length).toBeGreaterThan(5);
  });

  it('sit with their shore at the water level and the bed below', () => {
    for (const m of maps.slice(0, 40)) {
      const lake = lakeOf(m);
      if (!lake) continue;
      const [cx, cy] = lake.reduce(([a, b], [x, y]) => [a + x / lake.length, b + y / lake.length], [0, 0]);
      if (pointInPolygon([cx, cy], lake)) expect(terrainHeight(m, cx, cy)).toBeLessThan(m.waterLevel! + 1e-6);
    }
  });
});

describe('rivers and creeks', () => {
  it('are missing from a good share of maps, and common on the rest', () => {
    const none = maps.filter((m) => streamsOf(m).length === 0).length;
    expect(none).toBeGreaterThan(maps.length * 0.2);
    expect(none).toBeLessThan(maps.length * 0.5);
    expect(maps.filter((m) => streamsOf(m).some((s) => s.kind === 'river')).length).toBeGreaterThan(20);
    expect(maps.filter((m) => streamsOf(m).some((s) => s.kind === 'creek')).length).toBeGreaterThan(20);
  });

  it('always leave a map with some water', () => {
    for (const m of maps) expect(Boolean(lakeOf(m)) || streamsOf(m).length > 0).toBe(true);
  });

  it('have widths in range, wider downstream for a river', () => {
    for (const m of maps)
      for (const s of streamsOf(m)) {
        expect(s.points.length).toBeGreaterThan(5);
        expect(s.widths).toHaveLength(s.points.length);
        expect(s.levels).toHaveLength(s.points.length);
        const [lo, hi] = s.kind === 'river' ? [balance.map.streams.rivers.width[0], balance.map.streams.rivers.maxWidth] : balance.map.streams.creeks.width;
        for (const w of s.widths) {
          expect(w).toBeGreaterThanOrEqual(lo * 0.8 - 1e-6);
          expect(w).toBeLessThanOrEqual(hi + 1e-6);
        }
        if (s.kind === 'river') expect(s.widths[s.widths.length - 1]).toBeGreaterThanOrEqual(s.widths[0]);
      }
  });

  it('are big: a river takes a bridge to cross, a creek more than a stride', () => {
    const wide = (kind: Stream['kind']) => maps.flatMap((m) => streamsOf(m).filter((s) => s.kind === kind).flatMap((s) => s.widths));
    expect(Math.min(...wide('river'))).toBeGreaterThan(2.5);
    expect(Math.max(...wide('river'))).toBeGreaterThan(5.5);
    expect(Math.min(...wide('creek'))).toBeGreaterThan(0.9);
  });

  it('wind like a worm: always turning, never sharply', () => {
    let winding = 0;
    let rivers = 0;
    for (const m of maps)
      for (const s of streamsOf(m)) {
        let length = 0;
        for (let i = 1; i < s.points.length; i++) {
          const [a, b] = [s.points[i - 1], s.points[i]];
          length += Math.hypot(b[0] - a[0], b[1] - a[1]);
          const c = s.points[i + 1];
          if (!c) continue;
          const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
          expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(0.6);
        }
        if (s.kind !== 'river') continue;
        rivers++;
        if (length > Math.hypot(end(s)[0] - start(s)[0], end(s)[1] - start(s)[1]) * 1.05) winding++;
      }
    expect(winding).toBeGreaterThan(rivers * 0.6);
  });

  it('cut many a map in two: most rivers leave no dry way round from one bank to the other', () => {
    const across = maps.filter((m) => streamsOf(m).some((s) => s.kind === 'river' && atEdge(m, start(s)) && atEdge(m, end(s)))).length;
    const rivers = maps.filter((m) => streamsOf(m).some((s) => s.kind === 'river')).length;
    expect(across).toBeGreaterThan(rivers * 0.4);
  });

  it('never run uphill: levels do not rise from the source to the mouth', () => {
    for (const m of maps)
      for (const s of streamsOf(m)) for (let i = 1; i < s.levels.length; i++) expect(s.levels[i]).toBeLessThanOrEqual(s.levels[i - 1]);
  });

  it('end at the map edge, in the lake, or in another stream, and begin at a spring, an edge or the lake', () => {
    for (const m of maps) {
      const lake = lakeOf(m);
      for (const s of streamsOf(m)) {
        const e = end(s);
        const ok =
          atEdge(m, e) ||
          (lake && pointInPolygon(e, lake)) ||
          streamsOf(m).some((o) => o !== s && streamDistance(o, e[0], e[1]) < 0.05);
        expect(ok).toBe(true);
        if (s.kind === 'river') {
          const b = start(s);
          expect(atEdge(m, b) || (lake && pointInPolygon(b, lake))).toBe(true);
        }
      }
    }
  });

  it('come in every topology: across the map, into the lake, out of the lake, creeks into lakes, rivers and off the map', () => {
    let across = 0;
    let intoLake = 0;
    let outOfLake = 0;
    let creekToLake = 0;
    let creekToRiver = 0;
    let creekToEdge = 0;
    for (const m of maps) {
      const lake = lakeOf(m);
      for (const s of streamsOf(m)) {
        const inLake = (p: [number, number]) => lake !== undefined && pointInPolygon(p, lake);
        if (s.kind === 'river') {
          if (atEdge(m, start(s)) && atEdge(m, end(s))) across++;
          if (inLake(end(s))) intoLake++;
          if (inLake(start(s))) outOfLake++;
        } else if (inLake(end(s))) creekToLake++;
        else if (atEdge(m, end(s))) creekToEdge++;
        else if (streamsOf(m).some((o) => o.kind === 'river' && streamDistance(o, end(s)[0], end(s)[1]) < 0.05)) creekToRiver++;
      }
    }
    for (const n of [across, intoLake, outOfLake, creekToLake, creekToRiver, creekToEdge]) expect(n).toBeGreaterThan(0);
  });

  it('keep clear of the village clearing, and the clay pit never lies in the water', () => {
    for (const m of maps) {
      for (let x = C.x; x <= C.x + C.w; x += 1) for (let y = C.y; y <= C.y + C.h; y += 1) expect(inWater(m, x, y)).toBe(false);
      const clay = m.regions.find((r) => r.kind === 'clay')!.points;
      for (const [x, y] of clay) expect(distanceToWater(m, x, y)).toBeGreaterThan(0.5);
      const [cx, cy] = clay.reduce(([a, b], [x, y]) => [a + x / clay.length, b + y / clay.length], [0, 0]);
      expect(distanceToWater(m, cx, cy)).toBeGreaterThan(0.5);
    }
  });

  it('keep the stream bed at or below the water and the trees off the banks', () => {
    for (const m of maps.slice(0, 60)) {
      for (const s of streamsOf(m)) {
        for (let i = 0; i < s.points.length; i += 6) {
          const [x, y] = s.points[i];
          // The channel is cut to the water: the ground on the centreline is never above the surface (a hair for the lattice's slope).
          expect(terrainHeight(m, x, y)).toBeLessThanOrEqual(s.levels[i] + 0.05);
        }
      }
      for (const [x, y] of forestCells(m, 1)) expect(distanceToWater(m, x + 0.5, y + 0.5)).toBeGreaterThan(0.5);
    }
  });

  it('never climb a hill unasked: with other water on the map, no stream runs past the hill limit', () => {
    const W = balance.map.width;
    const H = balance.map.height;
    const style = { hillCount: 2.8, hillHeight: 2.4, relief: 2.8 };
    let streams = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const hills = generateHills(seed, W, H, C, style.hillCount, style.hillHeight);
      const t = generateTerrain(seed, W, H, C, { ...style, water: { lakeClass: 1, rivers: 2, creeks: 3 }, askedWater: {} });
      for (const s of t.streams ?? []) {
        streams++;
        for (const [x, y] of s.points) expect(hillHeightAt(hills, x, y)).toBeLessThanOrEqual(balance.map.streams.hillLimit + 1e-6);
      }
    }
    expect(streams).toBeGreaterThan(30);
  }, 30_000);

  it('are the same for the same seed and different for another', () => {
    expect(generateMap(12).streams).toEqual(generateMap(12).streams);
    const other = [...Array(30).keys()].filter((i) => JSON.stringify(maps[i].streams) !== JSON.stringify(maps[i + 1].streams));
    expect(other.length).toBeGreaterThan(5);
  });
});

describe('a new game on a map with streams', () => {
  it('puts no tree, bush, stone or sheep in the water, and gives the village a woodcutter spot and a reed bed spot', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      if (!streamsOf(maps[seed - 1]).length) continue;
      if (++checked > 12) break;
      const state = createOpenInitialState(seed);
      unlockAll(state);
      for (const n of state.nodes) expect(inWater(state.map, n.x, n.y)).toBe(false);
      expect(hasSpot(state, 'woodcutterHut')).toBe(true);
      expect(hasSpot(state, 'reedBed')).toBe(true);
      expect(hasSpot(state, 'clayPit')).toBe(true);
    }
  }, 60_000);
});

describe('water on every map size', () => {
  it.each(['small', 'medium', 'large'] as const)('works on a %s map, and a large one has bigger lakes at the top end', (size) => {
    const { width, height } = MAP_SIZES[size];
    let big = 0;
    let streams = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const m = generateMap(seed, balance.map.clearing, undefined, { width, height });
      const lake = lakeOf(m);
      expect(Boolean(lake) || streamsOf(m).length > 0).toBe(true);
      if (lake) {
        expect(polygonArea(lake)).toBeGreaterThan(0);
        big = Math.max(big, polygonArea(lake));
        // The copse by the village still has room for the first woodcutter.
        const near = forestCells(m, seed).filter(([x, y]) => x + 0.5 > C.x - 4 && x + 0.5 < C.x + C.w + 4 && y + 0.5 > C.y - 4 && y + 0.5 < C.y + C.h + 4);
        expect(near.length).toBeGreaterThanOrEqual(balance.map.forest.startWood.minCells);
        for (const [x, y] of near) expect(distanceToPolygon([x + 0.5, y + 0.5], lake)).toBeGreaterThan(0);
      }
      for (const s of streamsOf(m)) {
        streams++;
        for (const [x, y] of s.points) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(width);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(height);
        }
      }
    }
    expect(big).toBeGreaterThan(size === 'small' ? 100 : 200);
    expect(streams).toBeGreaterThan(5);
  }, 60_000);
});

describe('saves', () => {
  it('round-trip a map with streams exactly', () => {
    const seed = SEEDS.find((s) => streamsOf(maps[s - 1]).length > 0)!;
    const state = createInitialState(seed);
    expect(streamsOf(state.map).length).toBeGreaterThan(0);
    expect(deserialize(serialize(state)).map.streams).toEqual(state.map.streams);
    expect(deserialize(serialize(state)).map).toEqual(state.map);
  });

  it('load an older save that has no streams or lake level', () => {
    const state = createInitialState(3);
    const old = JSON.parse(serialize(state));
    delete old.state.map.streams;
    delete old.state.map.waterLevel;
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.map.streams).toBeUndefined();
    expect(inWater(loaded.map, -5, -5)).toBe(false);
  });
});
