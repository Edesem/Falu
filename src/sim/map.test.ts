import { pointInObb } from './geom';
import { generateMap } from './map';
import { generateNodes } from './nodes';
import { createFullVillage } from './state';

describe('generated map', () => {
  const map = generateMap(1);

  it('has a pond, a clay pit and forest where trees stand, and no tile grid', () => {
    expect(map.regions.map((r) => r.kind)).toEqual(['pond', 'clay']);
    expect(generateNodes(map, 1).some((n) => n.kind === 'tree')).toBe(true);
    expect('tiles' in map).toBe(false);
  });

  it('is the same for the same seed', () => {
    expect(generateMap(1)).toEqual(map);
  });

});

describe('starting village', () => {
  const s = createFullVillage();

  it('has a street, and no tile grid', () => {
    expect(s.map.paths.length).toBeGreaterThan(0);
    expect('tiles' in s.map).toBe(false);
  });

  it('has four finished houses, one per founding family', () => {
    const houses = s.buildings.filter((b) => b.kind === 'house');
    expect(houses).toHaveLength(4);
    expect(houses.every((h) => h.done)).toBe(true);
    expect(new Set(houses.map((h) => h.familyId))).toEqual(new Set(s.families.map((f) => f.id)));
  });

  it('has two fields and one woodcutter’s hut', () => {
    expect(s.buildings.filter((b) => b.kind === 'field')).toHaveLength(2);
    expect(s.buildings.filter((b) => b.kind === 'woodcutterHut')).toHaveLength(1);
  });

  it('each house stands on a plot along the street', () => {
    for (const h of s.buildings.filter((b) => b.kind === 'house')) {
      expect(s.plots.some((p) => pointInObb([h.x, h.y], p))).toBe(true);
    }
  });
});
