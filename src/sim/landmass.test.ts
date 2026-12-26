import type { Crossing } from './crossings';
import { landJoins } from './landmass';
import { createInitialState } from './state';
import type { GameMap, Stream } from './map';

type Pt = [number, number];
const map = (streams: Stream[], regions: GameMap['regions'] = []) => ({ width: 40, height: 40, streams, regions, paths: [] }) as unknown as GameMap;
const stream = (points: Pt[], width = 3, kind: Stream['kind'] = 'river'): Stream => ({ kind, points, widths: points.map(() => width), levels: points.map(() => 0) });
const across = stream([[20, 0], [20, 20], [20, 40]]);
const bridge = (x: number, y: number, length = 3): Crossing => ({ kind: 'bridge', x, y, angle: 0, length, width: length, level: 0, pathWidth: 1 });

describe('the clay of a new map', () => {
  it('lies on the village side of every river', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = createInitialState(seed, 'T', 'bare', { rivers: 'one' });
      const hall = s.buildings.find((b) => b.kind === 'villageHall')!;
      const clay = s.map.regions.find((r) => r.kind === 'clay')!;
      for (const p of clay.points) expect(landJoins(s.map, [], [hall.x, hall.y], p)).toBe(true);
    }
  });
});

describe('landJoins', () => {
  it('says no when a river from edge to edge lies between, and yes on one side of it', () => {
    const m = map([across]);
    expect(landJoins(m, [], [5, 5], [35, 5])).toBe(false);
    expect(landJoins(m, [], [5, 5], [5, 35])).toBe(true);
  });

  it('says yes once there is a bridge, and no again when it is gone', () => {
    const m = map([across]);
    expect(landJoins(m, [bridge(20, 30)], [5, 5], [35, 5])).toBe(true);
    expect(landJoins(m, [], [5, 5], [35, 5])).toBe(false);
  });

  it('says yes round the head of a stream that begins in the open', () => {
    expect(landJoins(map([stream([[20, 10], [20, 25], [20, 40]], 1.2, 'creek')]), [], [18, 30], [22, 30])).toBe(true);
  });

  it('needs a bridge over each of two rivers', () => {
    const m = map([stream([[14, 0], [14, 40]]), stream([[26, 0], [26, 40]])]);
    expect(landJoins(m, [bridge(14, 20)], [5, 5], [35, 5])).toBe(false);
    expect(landJoins(m, [bridge(14, 20), bridge(26, 5)], [5, 5], [35, 5])).toBe(true);
  });

  it('counts someone at the waterside, or a step into the water, as on the bank beside them', () => {
    const m = map([across]);
    expect(landJoins(m, [], [18.6, 20], [5, 5])).toBe(true);
    expect(landJoins(m, [], [18.6, 20], [35, 5])).toBe(false);
  });

  it('does not judge a spot out in open water', () => {
    const pond = { kind: 'pond', points: [[10, 10], [30, 10], [30, 30], [10, 30]] } as GameMap['regions'][number];
    expect(landJoins(map([], [pond]), [], [20, 20], [2, 2])).toBe(true);
  });
});
