// @vitest-environment jsdom
import { buildFestivalDecor, festivalLookFor } from './effects';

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
