import { createPerlin, fractalNoise } from './perlin';

describe('seeded Perlin noise', () => {
  it('gives the same values for the same seed', () => {
    const a = createPerlin(7);
    const b = createPerlin(7);
    for (let i = 0; i < 20; i++) expect(a(i * 0.37, i * 0.71)).toBe(b(i * 0.37, i * 0.71));
  });

  it('gives different fields for different seeds', () => {
    const a = createPerlin(1);
    const b = createPerlin(2);
    let diff = 0;
    for (let i = 0; i < 50; i++) diff += Math.abs(a(i * 0.37, i * 0.53) - b(i * 0.37, i * 0.53));
    expect(diff).toBeGreaterThan(1);
  });

  it('is zero on the integer lattice and stays within [-1, 1]', () => {
    const p = createPerlin(3);
    expect(p(4, 9)).toBeCloseTo(0);
    let min = Infinity;
    let max = -Infinity;
    for (let y = 0; y < 60; y++)
      for (let x = 0; x < 60; x++) {
        const v = p(x * 0.173, y * 0.191);
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    // It actually varies, both ways.
    expect(min).toBeLessThan(-0.3);
    expect(max).toBeGreaterThan(0.3);
  });

  it('is smooth: nearby points have nearby values', () => {
    const p = createPerlin(5);
    for (let i = 0; i < 100; i++) {
      const x = i * 0.29;
      const y = i * 0.17;
      expect(Math.abs(p(x + 0.001, y) - p(x, y))).toBeLessThan(0.01);
    }
  });

  it('fractal noise adds octaves and stays within [-1, 1]', () => {
    const p = createPerlin(9);
    let differs = false;
    for (let i = 0; i < 40; i++) {
      const v = fractalNoise(p, i * 0.41, i * 0.23, 4);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      if (Math.abs(v - p(i * 0.41, i * 0.23)) > 1e-3) differs = true;
    }
    expect(differs).toBe(true);
  });
});
