import { houseVariety } from './houseVariety';

describe('house variety', () => {
  it('is the same for the same house every time', () => {
    expect(houseVariety(7)).toEqual(houseVariety(7));
  });

  it('differs between houses', () => {
    const keys = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(houseVariety(i + 1))));
    expect(keys.size).toBeGreaterThan(8);
  });

  it('stays within believable proportions', () => {
    for (let id = 1; id < 200; id++) {
      const v = houseVariety(id);
      expect(v.length).toBeGreaterThanOrEqual(0.92);
      expect(v.length).toBeLessThanOrEqual(1.08);
      expect(v.pitch).toBeGreaterThanOrEqual(0.88);
      expect(v.pitch).toBeLessThanOrEqual(1.15);
      expect(v.chimney).toBeGreaterThanOrEqual(-1);
      expect(v.chimney).toBeLessThanOrEqual(1);
      expect(v.wall).toMatch(/^#[0-9a-f]{6}$/);
      expect(v.roofTint).toBeGreaterThanOrEqual(0.85);
      expect(v.roofTint).toBeLessThanOrEqual(1.1);
    }
  });

  it('uses each optional yard detail on some houses but not all', () => {
    const all = Array.from({ length: 60 }, (_, i) => houseVariety(i + 1));
    for (const key of ['flowerBox', 'well', 'woodpile', 'beam'] as const) {
      const n = all.filter((v) => v[key]).length;
      expect(n).toBeGreaterThan(5);
      expect(n).toBeLessThan(55);
    }
  });

  it('differs for the same house id on different maps, so the first house is not the same every game', () => {
    const keys = new Set(Array.from({ length: 12 }, (_, seed) => JSON.stringify(houseVariety(5, seed + 1))));
    expect(keys.size).toBeGreaterThan(8);
  });
});
