import { hillColor, meadowColor } from './groundColor';

describe('ground colour', () => {
  const W = 36;
  const H = 30;

  it('the hills meet the playable meadow without a seam on every edge', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const)
      for (const [x, z] of [[W + 0.01, 10], [-0.01, 7], [12, H + 0.01], [20, -0.01], [W + 0.01, H + 0.01]]) {
        const inX = Math.min(W, Math.max(0, x));
        const inZ = Math.min(H, Math.max(0, z));
        const inner = meadowColor(inX, inZ, season);
        const outer = hillColor(x, z, 0, season, W, H);
        for (let i = 0; i < 3; i++) expect(Math.abs(inner[i] - outer[i])).toBeLessThan(0.03);
      }
  });

  it('varies across the meadow, so it never looks like one flat colour', () => {
    const samples = Array.from({ length: 50 }, (_, i) => meadowColor(i * 0.7, i * 0.3, 'summer')[1]);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.04);
  });

  it('changes with the seasons', () => {
    expect(meadowColor(5, 5, 'winter')).not.toEqual(meadowColor(5, 5, 'summer'));
  });
});
