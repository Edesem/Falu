import { pointInObb } from './geom';
import { generateMap, tileAt } from './map';
import { createFullVillage } from './state';

describe('generated map', () => {
  const map = generateMap(1);

  it('has forest, a pond, a clay pit area and open meadow', () => {
    const kinds = new Set(map.tiles.map((t) => t.terrain));
    expect(kinds).toEqual(new Set(['meadow', 'forest', 'pond', 'clay']));
  });

  it('is the same for the same seed', () => {
    expect(generateMap(1)).toEqual(map);
  });

  it('tileAt returns undefined outside the map', () => {
    expect(tileAt(map, -1, 0)).toBeUndefined();
    expect(tileAt(map, map.width, 0)).toBeUndefined();
    expect(tileAt(map, 0, 0)).toBeDefined();
  });
});

describe('starting village', () => {
  const s = createFullVillage();

  it('has a street', () => {
    expect(s.map.tiles.some((t) => t.street)).toBe(true);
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
