import type { Stream } from './map';
import { inStream, segmentCrossesStream, segmentsNear, streamBox, streamDistance } from './streams';

/** A winding river 80 m long, sampled about every half metre, its width varying. */
function river(): Stream {
  const points: [number, number][] = [];
  const widths: number[] = [];
  for (let i = 0; i <= 160; i++) {
    points.push([10 + i / 2, 20 + 8 * Math.sin(i / 17)]);
    widths.push(1.5 + Math.sin(i / 9));
  }
  return { kind: 'river', points, widths, levels: points.map(() => 0) };
}

describe('inStream', () => {
  const s = river();

  it('says the same as measuring to every stretch, on and off the water', () => {
    let wet = 0;
    for (let x = 0; x <= 100; x += 0.37) {
      for (let y = 5; y <= 35; y += 0.29) {
        const expected = streamDistance(s, x, y) < 0;
        expect(inStream(s, x, y), `${x},${y}`).toBe(expected);
        if (expected) wet++;
      }
    }
    expect(wet).toBeGreaterThan(500);
  });

  it('looks only at the stretches near the point, however long the river (#804)', () => {
    let most = 0;
    for (let x = 0; x <= 100; x += 1) for (let y = 5; y <= 35; y += 1) most = Math.max(most, segmentsNear(s, x, y).length);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(30);
  });
});

describe('segmentCrossesStream', () => {
  const stream = (points: [number, number][]): Stream => ({ kind: 'creek', points, widths: points.map(() => 0.5), levels: points.map(() => 0) });
  const down = stream([[10, 0], [10, 10], [10, 20]]);

  it('finds a segment that cuts the centreline, or touches it with an end', () => {
    expect(segmentCrossesStream(down, [8, 5], [12, 5])).toBe(true);
    expect(segmentCrossesStream(down, [8, 5], [10, 5])).toBe(true);
    expect(segmentCrossesStream(down, [8, 10], [12, 10])).toBe(true);
  });

  it('does not count a segment of no length (#378)', () => {
    // A repeated path sample in line with the stream, well past its end.
    expect(segmentCrossesStream(down, [10, 25], [10, 25])).toBe(false);
  });

  it('does not count a segment in line with the stream (#378)', () => {
    expect(segmentCrossesStream(down, [10, 25], [10, 30])).toBe(false);
    expect(segmentCrossesStream(down, [10, 2], [10, 4])).toBe(false);
  });

  it('is not fooled by a repeated point in the stream (#378)', () => {
    const doubled = stream([[10, 0], [10, 10], [10, 10], [10, 20]]);
    expect(segmentCrossesStream(doubled, [10, 25], [10, 30])).toBe(false);
    expect(segmentCrossesStream(doubled, [8, 10], [12, 10])).toBe(true);
  });

  it('does not walk the stream for a segment outside its box (#382)', () => {
    const s = stream([[10, 0], [10, 10], [10, 20]]);
    streamBox(s);
    const points = s.points;
    let reads = 0;
    Object.defineProperty(s, 'points', { get: () => (reads++, points) });
    expect(segmentCrossesStream(s, [30, 5], [35, 5])).toBe(false);
    expect(reads).toBe(0);
  });
});
