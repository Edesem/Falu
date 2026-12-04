import balance from './balance.json';
import { freeSpots } from './building';
import { generateMap, NEIGHBOURS, tileAt, type GameMap, type Terrain } from './map';
import { createFullVillage, createInitialState } from './state';
import { generateTerrain, terrainHeight, vertexHeight } from './terrain';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const maps = SEEDS.map((s) => generateMap(s));

const count = (m: GameMap, t: Terrain) => m.tiles.filter((x) => x.terrain === t).length;
const cellsOf = (m: GameMap, t: Terrain): [number, number][] =>
  m.tiles.flatMap((x, i) => (x.terrain === t ? [[i % m.width, Math.floor(i / m.width)] as [number, number]] : []));
const centroid = (cells: [number, number][]) => cells.reduce(([a, b], [x, y]) => [a + x / cells.length, b + y / cells.length], [0, 0]);

/** Whether all the given tiles are one 4-connected patch. */
function connected(cells: [number, number][]): boolean {
  const key = (x: number, y: number) => `${x},${y}`;
  const all = new Set(cells.map(([x, y]) => key(x, y)));
  const seen = new Set([key(...cells[0])]);
  const todo = [cells[0]];
  while (todo.length) {
    const [x, y] = todo.pop()!;
    for (const [dx, dy] of NEIGHBOURS) {
      const k = key(x + dx, y + dy);
      if (all.has(k) && !seen.has(k)) {
        seen.add(k);
        todo.push([x + dx, y + dy]);
      }
    }
  }
  return seen.size === all.size;
}

const C = balance.map.clearing;
const inClearing = (x: number, y: number) => x >= C.x && y >= C.y && x < C.x + C.w && y < C.y + C.h;

describe('random worlds', () => {
  it('range from open plains with little wood to dense forest', () => {
    const cover = maps.map((m) => count(m, 'forest') / m.tiles.length);
    expect(Math.min(...cover)).toBeLessThan(0.08);
    expect(Math.max(...cover)).toBeGreaterThan(0.3);
  });

  it('always leave some forest to cut and a spot for a woodcutter', () => {
    for (const s of SEEDS) {
      const state = createInitialState(s);
      expect(count(state.map, 'forest')).toBeGreaterThanOrEqual(balance.map.forest.minTiles);
      expect(freeSpots(state, 'woodcutterHut').length).toBeGreaterThan(0);
    }
  });

  it('put the lake in different places, sizes and shapes, always in one piece', () => {
    const ponds = maps.map((m) => cellsOf(m, 'pond'));
    for (const p of ponds) {
      expect(p.length).toBeGreaterThanOrEqual(balance.map.pond.minTiles);
      expect(connected(p)).toBe(true);
    }
    const sizes = ponds.map((p) => p.length);
    expect(Math.max(...sizes)).toBeGreaterThan(Math.min(...sizes) * 2);
    const places = new Set(ponds.map((p) => centroid(p).map((v) => Math.round(v / 4)).join()));
    expect(places.size).toBeGreaterThan(5);
    // Not just ellipses: some lakes are wider than they are tall and some the other way round.
    const aspect = ponds.map((p) => {
      const xs = p.map((c) => c[0]);
      const ys = p.map((c) => c[1]);
      return (Math.max(...xs) - Math.min(...xs) + 1) / (Math.max(...ys) - Math.min(...ys) + 1);
    });
    expect(Math.min(...aspect)).toBeLessThan(1);
    expect(Math.max(...aspect)).toBeGreaterThan(1.3);
  });

  it('put the clay pit in different places, always in one piece with room for a pit', () => {
    const places = new Set<string>();
    for (const s of SEEDS) {
      const state = createInitialState(s);
      const clay = cellsOf(state.map, 'clay');
      expect(connected(clay)).toBe(true);
      expect(freeSpots(state, 'clayPit').length).toBeGreaterThan(0);
      places.add(centroid(clay).map((v) => Math.round(v / 4)).join());
    }
    expect(places.size).toBeGreaterThan(5);
  });

  it('always leave room for a reed bed by the lake', () => {
    for (const s of SEEDS) expect(freeSpots(createInitialState(s), 'reedBed').length).toBeGreaterThan(0);
  });

  it('keep the village clearing open meadow, so both starting villages fit', () => {
    for (const m of maps)
      m.tiles.forEach((t, i) => {
        if (inClearing(i % m.width, Math.floor(i / m.width))) expect(t.terrain).toBe('meadow');
      });
    for (const s of SEEDS.slice(0, 10)) expect(() => createFullVillage(s)).not.toThrow();
  });
});

describe('terrain heights', () => {
  it('give every tile corner a height', () => {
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
      const level = m.waterLevel!;
      for (let y = 0; y <= m.height; y++)
        for (let x = 0; x <= m.width; x++) {
          const pondWithin = (r: number) => {
            for (let ty = y - r; ty < y + r; ty++) for (let tx = x - r; tx < x + r; tx++) if (tileAt(m, tx, ty)?.terrain === 'pond') return true;
            return false;
          };
          if (pondWithin(1)) expect(vertexHeight(m, x, y)).toBeLessThanOrEqual(level + 1e-6);
          // The ground around the lake, two tiles out, is at least as high as the water.
          else if (pondWithin(3)) expect(vertexHeight(m, x, y)).toBeGreaterThanOrEqual(level - 1e-6);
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
      expect(t.tiles.some((x) => x.terrain === 'pond')).toBe(true);
      expect(t.tiles.some((x) => x.terrain === 'clay')).toBe(true);
    }
  });
});
