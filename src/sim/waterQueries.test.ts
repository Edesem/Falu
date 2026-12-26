import { finishedBridge } from './testing/bridge';
import { drawPath } from './paths';
import { placementProblem } from './building';
import type { GameState } from './state';
import type { Stream } from './map';
import { applyCommand } from './commands';
import { bareWorld } from './testing/testPose';
import { workplaceOf } from './positions';
import { distanceToWater, inWater, isOpenGround, riverBankPoint } from './world';
import { revealVillage, isExplored } from './fog';
import { obbStreamDistance } from './building';
import { streamDistance } from './streams';
import { forestCells } from './terrain';

/** A straight stream along (x0, y0) to (x1, y1), a point every half unit. */
function straight(kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number): Stream {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map(() => 0) };
}

/** The bare world with the lake at (2..6, 2..6), a river down x = 40 (2 wide) and a creek along y = 50 (0.6 wide). */
function world(): GameState {
  const s = bareWorld();
  s.map.streams = [straight('river', [40, 0], [40, 40], 2), straight('creek', [20, 50], [60, 50], 0.6)];
  return s;
}

describe('water queries', () => {
  it('tell the lake, the rivers and the creeks from dry land', () => {
    const s = world();
    expect(inWater(s.map, 4, 4)).toBe(true);
    expect(inWater(s.map, 40, 20)).toBe(true);
    expect(inWater(s.map, 40.9, 20)).toBe(true);
    expect(inWater(s.map, 41.2, 20)).toBe(false);
    expect(inWater(s.map, 30, 50.2)).toBe(true);
    expect(inWater(s.map, 30, 50.5)).toBe(false);
    expect(inWater(s.map, 70, 30)).toBe(false);
  });

  it('measure the signed distance to the nearest water, negative inside', () => {
    const s = world();
    expect(distanceToWater(s.map, 40, 20)).toBeCloseTo(-1);
    expect(distanceToWater(s.map, 43, 20)).toBeCloseTo(2);
    expect(distanceToWater(s.map, 30, 52)).toBeCloseTo(1.7);
    expect(distanceToWater(s.map, 8, 4)).toBeCloseTo(2);
    expect(distanceToWater(s.map, 90, 70, 5)).toBeGreaterThan(5);
    s.map.regions = s.map.regions.filter((r) => r.kind !== 'pond');
    s.map.streams = undefined;
    expect(distanceToWater(s.map, 8, 4)).toBe(Infinity);
    expect(inWater(s.map, 8, 4)).toBe(false);
  });

  it('count a stream as water for open-ground checks', () => {
    const s = world();
    expect(isOpenGround(s, 40, 20)).toBe(false);
    expect(isOpenGround(s, 45, 20)).toBe(true);
  });
});

describe('building by the water', () => {
  it('refuses a building standing in a river or a creek', () => {
    const s = world();
    expect(placementProblem(s, 'field', { x: 40, y: 20, rot: 0 })).toBe('Cannot build on the water');
    expect(placementProblem(s, 'field', { x: 30, y: 50, rot: 0 })).toBe('Cannot build on the water');
    // A box that straddles the bank still touches the water.
    expect(placementProblem(s, 'field', { x: 42, y: 20, rot: 0 })).toBe('Cannot build on the water');
    expect(placementProblem(s, 'field', { x: 50, y: 20, rot: 0 })).toBeNull();
  });

  it('lets a reed bed go next to a creek or a river, and not far from any water', () => {
    const s = world();
    expect(placementProblem(s, 'reedBed', { x: 30, y: 52, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'reedBed', { x: 43, y: 20, rot: 0 })).toBeNull();
    expect(placementProblem(s, 'reedBed', { x: 70, y: 20, rot: 0 })).toMatch(/pond/);
  });
});

describe('paths and streams', () => {
  it('may cross a creek by a ford, and a river by a bridge', () => {
    const s = world();
    expect(drawPath(s, [[35, 20], [45, 20]])).toMatch(/build a bridge/);
    finishedBridge(s, 40, 20);
    expect(drawPath(s, [[35, 20], [45, 20]])).toBeNull();
    expect(drawPath(s, [[30, 46], [30, 54]])).toBeNull();
  });

  it('may cross a wide creek at a slant, but not at a shallow angle that runs along it', () => {
    const s = world();
    s.map.streams = [straight('creek', [40, 0], [40, 40], 2.4)];
    const at = (deg: number): [[number, number], [number, number]] => [[34, 14], [46, 14 + 12 / Math.tan((deg * Math.PI) / 180)]];
    // 35 degrees to the river: about 4.2 units wet along the street, a crossing all the same.
    expect(drawPath(s, at(35))).toBeNull();
    // 15 degrees: it would stay in the water for about 9 units, which is walking along it.
    expect(drawPath(s, [[37, 40 - 0.1], [43, 40 - 0.1 - 6 / Math.tan((15 * Math.PI) / 180)]])).toMatch(/water|river|creek/i);
  });

  it('may not run along inside the water', () => {
    const s = world();
    expect(drawPath(s, [[40, 5], [40, 15]])).toMatch(/water|river|creek/i);
    expect(drawPath(s, [[30, 50], [40, 50.1]])).toMatch(/water|river|creek/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('does not count a crossing of another stream that the path neither entered nor left the water by', () => {
    const s = world();
    // A wide creek, and a short stream that runs into it from the north. The path dips into the creek and back out on the
    // same bank, cutting across the short stream's mouth on the way.
    s.map.streams = [straight('creek', [30, 20], [50, 20], 2), straight('creek', [40, 16], [40, 20.8], 0.6)];
    expect(drawPath(s, [[37, 22], [40, 20.5], [43, 22]])).toMatch(/run along/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('may cross a creek at another’s mouth, entering or leaving the water by the creek', () => {
    const s = world();
    s.map.streams = [straight('creek', [40, 0], [40, 40], 2), straight('creek', [30, 20], [40, 20], 1)];
    // Into the creek from its south bank, over the other, out on the far side: the first one's own line is never crossed.
    expect(drawPath(s, [[36, 21], [44, 19.5]])).toBeNull();
    s.map.paths = [];
    expect(drawPath(s, [[44, 19.5], [36, 21]])).toBeNull();
  });

  it('may not end in the water', () => {
    const s = world();
    expect(drawPath(s, [[35, 20], [40, 20]])).toMatch(/water|river|creek/i);
  });
});

const goTo = (s: GameState, who: GameState['villagers'][number], x: number, y: number) =>
  applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y } });

describe('orders and streams', () => {
  it('refuses a move order into a river, but allows one across it', () => {
    const s = world();
    const who = s.villagers[0];
    expect(goTo(s, who, 40, 20)).toBe("They can't walk there");
    expect(goTo(s, who, 30, 50)).toBe("They can't walk there");
    expect(goTo(s, who, 45, 20)).toBeNull();
  });
});

describe('fishers and streams', () => {
  it('stand on the dry bank of a river when there is one, rather than on a creek', () => {
    const s = world();
    // No lake: the river is the only fishing water (the creek is too small).
    s.map.regions = s.map.regions.filter((r) => r.kind !== 'pond');
    s.buildings.push({ id: 1, kind: 'house', x: 36, y: 25, rot: 0, w: 2, h: 2, progress: 1, required: 1, done: true });
    const fishers = s.villagers.slice(0, 4);
    fishers.forEach((v) => (v.job = 'fisher'));
    const seen = new Set<string>();
    for (const v of fishers) {
      const [x, y] = workplaceOf(s, v);
      expect(inWater(s.map, x, y)).toBe(false);
      expect(streamDistance(s.map.streams![0], x, y)).toBeLessThan(1);
      seen.add(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('fall back to a creek bank when creeks are the only water', () => {
    const s = world();
    s.map.regions = s.map.regions.filter((r) => r.kind !== 'pond');
    s.map.streams = [straight('creek', [20, 50], [60, 50], 0.6)];
    s.buildings.push({ id: 1, kind: 'house', x: 36, y: 40, rot: 0, w: 2, h: 2, progress: 1, required: 1, done: true });
    const [x, y] = workplaceOf(s, s.villagers.map((v) => ((v.job = 'fisher'), v))[0]);
    expect(inWater(s.map, x, y)).toBe(false);
    expect(streamDistance(s.map.streams[0], x, y)).toBeLessThan(1);
  });

  it('riverBankPoint stands beside the water on alternating banks', () => {
    const river = straight('river', [40, 0], [40, 40], 2);
    const a = riverBankPoint(river, [40, 20], 0, 0.3, 3);
    const b = riverBankPoint(river, [40, 20], 1, 0.3, 3);
    expect(Math.abs(a[0] - 40)).toBeCloseTo(1.3);
    expect(Math.abs(b[0] - 40)).toBeCloseTo(1.3);
    expect(Math.sign(a[0] - 40)).not.toBe(Math.sign(b[0] - 40));
  });
});

describe('fog and trees near streams', () => {
  it('lifts the fog over a stream near the village', () => {
    const s = world();
    s.explored.fill(0);
    s.buildings.push({ id: 1, kind: 'house', x: 15, y: 15, rot: 0, w: 2, h: 2, progress: 1, required: 1, done: true });
    revealVillage(s);
    const col = Math.floor(40 / 2.5);
    const row = Math.floor(20 / 2.5);
    const cols = Math.ceil(s.map.width / 2.5);
    expect(s.explored[row * cols + col]).toBe(1);
  });

  it('keeps trees off the water and its banks', () => {
    const s = world();
    for (const [x, y] of forestCells(s.map, 3)) {
      expect(streamDistance(s.map.streams![0], x + 0.5, y + 0.5)).toBeGreaterThan(1.5);
      expect(streamDistance(s.map.streams![1], x + 0.5, y + 0.5)).toBeGreaterThan(0.8);
    }
  });

describe('water edge cases', () => {
  it('keeps a river bank spot on the map', () => {
    const river = straight('river', [0.5, 0], [0.5, 40], 2);
    for (let n = 0; n < 6; n++) {
      const [x, y] = riverBankPoint(river, [0.5, 20], n, 0.3, 4, { width: 100, height: 100 });
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps a river bank spot on the map where both banks of a stretch are off it (#379)', () => {
    // The river starts in the very corner, running diagonally: both banks of its first point are off the map.
    const river = straight('river', [0, 0], [30, 30], 2);
    for (let n = 0; n < 4; n++) {
      const [x, y] = riverBankPoint(river, [0, 0], n, 0.3, 4, { width: 100, height: 100 });
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(streamDistance(river, x, y)).toBeGreaterThan(0);
    }
  });

  it('lifts the fog over a short creek that passes near the door', () => {
    const s = bareWorld();
    s.explored.fill(0);
    s.buildings.push({ id: 1, kind: 'house', x: 60, y: 60, rot: 0, w: 2, h: 2, progress: 1, required: 1, done: true });
    // Five points, the first 35 away from the door, the rest within sight: only the first was ever tried.
    const points: [number, number][] = [[95, 60], [80, 60], [75, 62], [72, 64], [70, 66]];
    s.map.streams = [{ kind: 'creek', points, widths: points.map(() => 0.5), levels: points.map(() => 0) }];
    revealVillage(s);
    expect(isExplored(s, 80, 60)).toBe(true);
  });

  it('measures distance to a widening river at the box, not at the wider end', () => {
    const s = bareWorld();
    s.map.streams = [{ kind: 'river', points: [[40, 0], [40, 10]], widths: [1.2, 1.5], levels: [0, 0] }];
    // A box beside the narrow end (half-width 0.6), 0.1 clear of that bank.
    const box = { x: 40 + 0.6 + 0.1 + 0.5, y: 0.5, w: 1, h: 1, rot: 0 };
    expect(obbStreamDistance(s, box)).toBeGreaterThan(0.08);
  });
});
});
