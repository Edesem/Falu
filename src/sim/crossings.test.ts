import { drawPath } from './paths';
import { pathCrossings } from './crossings';
import { finishedBridge } from './testing/bridge';
import type { Stream } from './map';
import { bareWorld } from './testing/testPose';

const straight = (kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number): Stream => {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map(() => 0.5) };
};

describe('pathCrossings', () => {
  it('finds a bridge where one was built over a river and a ford where a street crosses a creek', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 2), straight('creek', [20, 50], [60, 50], 0.6)];
    finishedBridge(s, 40, 20);
    expect(drawPath(s, [[35, 20], [45, 20]])).toBeNull();
    expect(drawPath(s, [[30, 46], [30, 54]])).toBeNull();
    const crossings = pathCrossings(s.map);
    expect(crossings.map((c) => c.kind).sort()).toEqual(['bridge', 'ford']);
    const bridge = crossings.find((c) => c.kind === 'bridge')!;
    expect(bridge.x).toBeCloseTo(40, 0);
    expect(bridge.y).toBeCloseTo(20, 0);
    expect(bridge.angle).toBeCloseTo(0, 1);
    expect(bridge.length).toBeGreaterThan(1.5);
    expect(bridge.length).toBeLessThan(3);
    expect(bridge.level).toBe(0.5);
  });

  it('leaves room for the rails on a bridge, however wide', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 2)];
    finishedBridge(s, 40, 20, { width: 1.8 });
    expect(pathCrossings(s.map)[0].pathWidth).toBeCloseTo(1.5);
  });

  it('finds nothing on a map without streams or streets in the water', () => {
    const s = bareWorld();
    expect(pathCrossings(s.map)).toEqual([]);
    s.map.streams = [straight('river', [40, 0], [40, 40], 2)];
    drawPath(s, [[10, 10], [20, 10]]);
    expect(pathCrossings(s.map)).toEqual([]);
  });

  it('finds a ford where no street sample lies in a narrow creek', () => {
    const s = bareWorld();
    // A street sample every 0.25 can step clean over a 0.3 wide creek running at an angle to it.
    s.map.streams = [straight('creek', [30.125, 40], [30.125, 60], 0.2)];
    expect(drawPath(s, [[20, 50], [40, 50]])).toBeNull();
    const found = pathCrossings(s.map);
    expect(found.map((c) => c.kind)).toEqual(['ford']);
    expect(found[0].x).toBeCloseTo(30.125, 0);
  });

  it('refuses a street that dips into a creek and leaves on the same side', () => {
    const s = bareWorld();
    s.map.streams = [straight('creek', [40, 0], [40, 40], 2)];
    expect(drawPath(s, [[30, 20], [39.6, 20], [30, 21]])).toMatch(/cross/);
    expect(pathCrossings(s.map)).toEqual([]);
  });
});
