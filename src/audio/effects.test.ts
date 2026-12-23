import { effectSamples, EFFECTS, TAP_SOUNDS, WORK_SOUNDS, type Effect } from './effects';

const RATE = 32000;
const peak = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const energy = (a: Float32Array) => a.reduce((sum, v) => sum + v * v, 0);
/** How often the sound crosses zero a second, weighed by nothing: higher means brighter. */
const brightness = (a: Float32Array) => {
  let n = 0;
  for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 !== a[i] < 0) n++;
  return (n * RATE) / a.length;
};
/** Averaged over a few takes, since each one is different. */
const typical = (e: Effect, of: (a: Float32Array) => number) => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + of(effectSamples(e, RATE, seed)), 0) / 6;
/** The first moment, where the blow itself is. */
const blow = (a: Float32Array) => a.slice(0, RATE * 0.05);
/** The seconds until nine tenths of the sound has been heard. */
const length90 = (a: Float32Array) => {
  const all = energy(a);
  let sum = 0;
  return a.findIndex((v) => (sum += v * v) > all * 0.9) / RATE;
};

describe('the sounds of clicks and work', () => {
  it.each([...EFFECTS])('%s is a short, clean sound that ends in silence', (e) => {
    for (const seed of [1, 2, 3, 4]) {
      const a = effectSamples(e, RATE, seed);
      expect(a.every(Number.isFinite)).toBe(true);
      expect(peak(a)).toBeGreaterThan(0.3);
      expect(peak(a)).toBeLessThanOrEqual(1);
      expect(a.length / RATE).toBeLessThan(1);
      expect(Math.abs(a[a.length - 1])).toBeLessThan(0.001);
    }
  });

  it.each([...EFFECTS])('%s sounds different from one take to the next, and the same for the same take', (e) => {
    const one = effectSamples(e, RATE, 1);
    expect(effectSamples(e, RATE, 1)).toEqual(one);
    const two = effectSamples(e, RATE, 2);
    let apart = 0;
    for (let i = 0; i < Math.min(one.length, two.length); i++) apart += (one[i] - two[i]) ** 2;
    expect(apart).toBeGreaterThan(energy(one) * 0.1);
  });

  it('an axe in a trunk thuds, a pick on stone clinks', () => {
    expect(typical('mine', (a) => brightness(blow(a)))).toBeGreaterThan(typical('chop', (a) => brightness(blow(a))) * 1.5);
  });

  it('the smith’s anvil rings longer than the builder’s hammer', () => {
    expect(typical('smith', length90)).toBeGreaterThan(typical('build', length90) * 1.5);
  });

  it('keeps clicks and work apart', () => {
    expect(EFFECTS).toHaveLength(new Set([...TAP_SOUNDS, ...WORK_SOUNDS]).size);
  });
});
