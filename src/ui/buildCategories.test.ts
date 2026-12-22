import { BUILDABLE_KINDS } from '../sim/map';
import { BUILD_CATEGORIES, allBuildEntries } from './buildCategories';

describe('build categories', () => {
  it('lists every kind the player can build in exactly one category', () => {
    const kinds = allBuildEntries().flatMap((e) => (e.type === 'building' ? [e.kind] : []));
    expect([...kinds].sort()).toEqual([...BUILDABLE_KINDS].sort());
  });

  it('lists every tool once and gives each category a name and at least one entry', () => {
    const tools = allBuildEntries().flatMap((e) => (e.type === 'building' ? [] : [e.type]));
    expect([...tools].sort()).toEqual(['path', 'plant', 'plot', 'remove']);
    for (const c of BUILD_CATEGORIES) {
      expect(c.label.length).toBeGreaterThan(0);
      expect(c.entries.length).toBeGreaterThan(0);
    }
  });

  it('puts the house plot with homes and the work buildings under jobs', () => {
    const ids = (cat: string) => BUILD_CATEGORIES.find((c) => c.id === cat)!.entries.map((e) => (e.type === 'building' ? e.kind : e.type));
    expect(ids('homes')).toEqual(expect.arrayContaining(['plot', 'house']));
    expect(ids('jobs')).toEqual(expect.arrayContaining(['field', 'woodcutterHut', 'reedBed']));
  });
});
