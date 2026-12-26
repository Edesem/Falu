import balance from './balance.json';
import { carve, streamTails, waterSurfaceAt, watersNear } from './channel';
import { generateMap, type GameMap, type Stream } from './map';
import { distanceToPolygon } from './geom';
import { surfaceHeight, terrainHeight } from './terrain';
import { bareWorld } from './testing/testPose';
import { distanceToWater } from './world';

const maps = Array.from({ length: 40 }, (_, i) => generateMap(i + 1));
const hilly = Array.from({ length: 12 }, (_, i) =>
  generateMap(i + 1, undefined, { relief: 2.8, hillCount: 2.8, hillHeight: 2.4, water: { lakeClass: 3, rivers: 1, creeks: 2 } }),
);
const S = balance.map.streams;

const straight = (kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number, level = 0): Stream => {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map(() => level) };
};

/** Points `off` past the water's edge on both sides of a stream, on dry land inside the map, with the level of the water nearest them. */
function banks(m: GameMap, s: Stream, off: number): { at: [number, number]; level: number }[] {
  const levelBy = (at: [number, number]) => watersNear(m, ...at).reduce((a, b) => (b.rel < a.rel ? b : a)).level;
  return s.points.slice(1, -1).flatMap((p, i) => {
    const [a, b] = [s.points[i], s.points[i + 2]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [1, -1]
      .map((side) => {
        const d = (s.widths[i + 1] / 2 + off) * side;
        return [p[0] - ((b[1] - a[1]) / len) * d, p[1] + ((b[0] - a[0]) / len) * d] as [number, number];
      })
      .filter(([x, y]) => x > 0 && y > 0 && x < m.width && y < m.height && distanceToWater(m, x, y) > off * 0.9)
      .map((at) => ({ at, level: levelBy(at) }));
  });
}

describe('water sinks into the land', () => {
  it.each([['usual', maps], ['very hilly', hilly]] as const)('the ground stands above a stream along both banks on %s maps, so no water hangs in the air', (_, list) => {
    let checked = 0;
    for (const m of list)
      for (const s of m.streams ?? [])
        for (const { at, level } of banks(m, s, 0.8)) {
          checked++;
          expect(terrainHeight(m, ...at)).toBeGreaterThan(level + 0.03);
        }
    expect(checked).toBeGreaterThan(500);
  });

  it('a stream runs in a bed well below its surface', () => {
    for (const m of [...maps, ...hilly])
      for (const s of m.streams ?? []) {
        const depth = s.kind === 'river' ? S.rivers.depth : S.creeks.depth;
        s.points.forEach((p, i) => expect(terrainHeight(m, ...p)).toBeLessThan(s.levels[i] - depth * 0.8));
      }
  });

  it('a lake lies in a hollow: shore above the water all round, bed deepening inwards', () => {
    let lakes = 0;
    for (const m of [...maps, ...hilly]) {
      const lake = m.regions.find((r) => r.kind === 'pond');
      if (!lake) continue;
      lakes++;
      const box = lake.points.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
      for (let x = box[0] - 1; x < box[2] + 1; x += 0.4)
        for (let y = box[1] - 1; y < box[3] + 1; y += 0.4) {
          const d = distanceToPolygon([x, y], lake.points);
          if (d < -0.3) expect(terrainHeight(m, x, y)).toBeLessThan(m.waterLevel! - 0.05);
          else if (d > 0.6 && d < 1 && distanceToWater(m, x, y) > 0.6) expect(terrainHeight(m, x, y)).toBeGreaterThan(m.waterLevel! + 0.03);
        }
    }
    expect(lakes).toBeGreaterThan(20);
  });

  it('cuts a channel under a narrow creek of an older save too, on land that has none', () => {
    const s = bareWorld();
    s.map.streams = [straight('creek', [40.3, 20.3], [60.3, 31.7], 0.4)];
    for (const [i, p] of s.map.streams[0].points.entries()) {
      expect(terrainHeight(s.map, ...p)).toBeLessThan(-0.2);
      if (i && i + 1 < s.map.streams[0].points.length) for (const { at } of banks(s.map, s.map.streams[0], 1)) expect(terrainHeight(s.map, ...at)).toBeGreaterThan(0.03);
    }
  });

  it('leaves land far from any water alone', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 4)];
    expect(carve(s.map, 60, 20, 1.234)).toBe(1.234);
    expect(watersNear(s.map, 60, 20)).toHaveLength(0);
  });
});

describe('the water surface', () => {
  it('is known over water and nowhere else, and things are drawn on it rather than on the bed', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 4, -0.1)];
    expect(waterSurfaceAt(s.map, 41, 20)).toBeCloseTo(-0.1);
    expect(waterSurfaceAt(s.map, 43, 20)).toBeUndefined();
    expect(surfaceHeight(s.map, 41, 20)).toBeCloseTo(-0.1);
    expect(surfaceHeight(s.map, 50, 20)).toBe(terrainHeight(s.map, 50, 20));
  });
});

describe('streams past the edge of the map', () => {
  it('carry on into the hills as the same water, in the same direction, through a valley', () => {
    const s = bareWorld();
    const { height } = s.map;
    s.map.streams = [straight('river', [40, 0], [40, height], 4, -0.1)];
    const tails = streamTails(s.map);
    expect(tails).toHaveLength(2);
    const [up, down] = tails;
    // Upstream it comes from beyond the edge to the source; downstream it leaves from the mouth.
    expect(up.points[up.points.length - 1]).toEqual([40, 0]);
    expect(up.points[0][1]).toBeLessThan(-30);
    expect(down.points[0]).toEqual([40, height]);
    expect(down.points[down.points.length - 1][1]).toBeGreaterThan(height + 30);
    for (const t of tails) t.points.forEach((p, i) => expect(terrainHeight(s.map, ...p)).toBeLessThan(t.levels[i] - 0.3));
  });

  it('are none for a stream that begins at a spring and ends in the lake', () => {
    const s = bareWorld();
    s.map.streams = [straight('creek', [20, 5], [5, 5], 1)];
    expect(streamTails(s.map)).toHaveLength(0);
  });
});
