// @vitest-environment jsdom
import { Box3 } from 'three';
import { buildCarolLantern, buildFestivalDecor, festivalLookFor } from './effects';

describe('festival decorations on the green', () => {
  it('each festival has its own look', () => {
    expect(festivalLookFor('harvest')).toBe('sheaves');
    expect(festivalLookFor('midsummer')).toBe('bonfire');
    expect(festivalLookFor('carolling')).toBe('lanterns');
    expect(festivalLookFor('stMartin')).toBe('table');
    expect(festivalLookFor('easter')).toBe('eggs');
    expect(festivalLookFor('unknown')).toBe('bunting');
  });

  it('builds a group with parts for every look', () => {
    for (const look of ['sheaves', 'bonfire', 'lanterns', 'table', 'eggs', 'bunting'] as const) {
      const g = buildFestivalDecor(look);
      expect(g.children.length).toBeGreaterThan(0);
    }
  });
});

describe("St Martin's long table", () => {
  const length = (g: ReturnType<typeof buildFestivalDecor>) => {
    const box = new Box3().setFromObject(g);
    return box.max.x - box.min.x;
  };

  it('grows with the households that sit at it, up to a limit', () => {
    const small = length(buildFestivalDecor('table', { households: 2 }));
    const big = length(buildFestivalDecor('table', { households: 6 }));
    const huge = length(buildFestivalDecor('table', { households: 60 }));
    expect(big).toBeGreaterThan(small);
    expect(huge).toBeLessThan(10);
  });

  it('has benches on both sides and a goose on the table', () => {
    const g = buildFestivalDecor('table', { households: 4 });
    expect(g.children.length).toBeGreaterThan(12);
    expect(g.children.some((c) => c.name === 'goose')).toBe(true);
    expect(g.children.filter((c) => c.name === 'bench')).toHaveLength(2);
  });
});

describe('carol lantern', () => {
  it('is a small glowing lantern on a pole', () => {
    const lantern = buildCarolLantern();
    expect(lantern.children.length).toBeGreaterThanOrEqual(2);
    expect(lantern.userData.carolLantern).toBe(true);
  });
});
