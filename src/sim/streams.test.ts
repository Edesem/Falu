import type { Stream } from './map';
import { inStream, segmentsNear, streamDistance } from './streams';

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
