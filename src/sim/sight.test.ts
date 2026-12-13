import balance from './balance.json';
import { createInitialState } from './state';
import { isExplored } from './fog';
import { advanceDay } from './tick';
import { villagerPosition } from './positions';
import { revealWalkedDay } from './sight';

const R = balance.fog.sightRadius;

describe('sight from the day\'s walking', () => {
  it('a day passing explores every point along the villagers\' walk, with no gaps in the trail', () => {
    const s = createInitialState(1);
    const v = s.villagers.find((x) => x.job !== 'idle') ?? s.villagers[0];
    s.explored.fill(0);
    const day = s.day;
    revealWalkedDay(s);
    expect(s.day).toBe(day);
    // Every position the villager holds during the day has been seen (the sampling is finer than the sight radius).
    for (let i = 0; i <= 400; i++) {
      const [x, y] = villagerPosition(s, v, i / 400, true);
      expect(isExplored(s, x, y)).toBe(true);
    }
    expect(R).toBeGreaterThan(0);
  });

  it('advanceDay explores without any view', () => {
    const s = createInitialState(1);
    s.explored.fill(0);
    advanceDay(s);
    expect(s.explored.some((c) => c === 1)).toBe(true);
  });
});
