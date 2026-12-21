import balance from './balance.json';

describe('house plot width', () => {
  it('is wide enough for the yard scenery drawn beside the house (well, fruit tree, woodpile)', () => {
    // The view draws yard objects out to about 0.7 either side of the plot's middle (see `buildings.ts`).
    const yardReach = 0.7;
    expect(balance.placement.plot.width).toBeGreaterThanOrEqual(yardReach * 2 + 0.1);
  });

  it('still fits beside the next plot with its fence gap, at the standard spacing', () => {
    const p = balance.placement.plot;
    expect(p.width + p.fenceGap).toBeLessThanOrEqual(p.spacing);
  });
});
