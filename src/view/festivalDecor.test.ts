// @vitest-environment jsdom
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

describe('carol lantern', () => {
  it('is a small glowing lantern on a pole', () => {
    const lantern = buildCarolLantern();
    expect(lantern.children.length).toBeGreaterThanOrEqual(2);
    expect(lantern.userData.carolLantern).toBe(true);
  });
});
