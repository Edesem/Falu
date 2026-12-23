import { applyCommand } from './commands';
import { addBuilding, placeBuilding, placementProblem } from './building';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { createOpenFullVillage } from './testing/openMap';
import { deserialize, serialize } from './save';
import { NODES, nodeGranting } from './progression';
import { noteBuilt, unlockAll } from './unlocks';
import { removeTarget } from '../view/removeTarget';
import { BUILD_CATEGORIES } from '../ui/buildCategories';

const NEW: BuildingKind[] = ['waysideCross', 'bench', 'flowerBed', 'fence', 'noticeBoard', 'maypole'];

function village() {
  const s = createOpenFullVillage(1, 'T');
  unlockAll(s);
  s.nodes = []; // open meadow: no tree or stone in the way
  Object.assign(s.resources, { wood: 1000, stone: 1000, reed: 1000, clay: 1000 });
  return s;
}

describe('village decorations', () => {
  it('has six new decorations besides the well, each its own Know-how node, placed freely', () => {
    for (const kind of NEW) {
      expect(BUILDING_SPECS[kind], kind).toBeDefined();
      expect(BUILDING_SPECS[kind].rule).toBe('open');
      expect(BUILDING_SPECS[kind].decoration).toBe(true);
      expect(nodeGranting(kind), kind).toBeDefined();
    }
    expect(NODES.filter((n) => n.grants.some((g) => g.kind === 'building' && NEW.includes(g.building as BuildingKind)))).toHaveLength(6);
  });

  it('shows all of them under the Village tab of the build menu', () => {
    const village = BUILD_CATEGORIES.find((c) => c.id === 'village')!;
    const kinds = village.entries.flatMap((e) => (e.type === 'building' ? [e.kind] : []));
    for (const kind of [...NEW, 'well'] as BuildingKind[]) expect(kinds).toContain(kind);
  });

  it('is locked until its node is learned', () => {
    const s = createOpenFullVillage(1, 'T');
    expect(placementProblem(s, 'bench', { x: 12, y: 22, rot: 0 })).toMatch(/locked/);
  });

  it('places each on open ground, saves it and loads it back', () => {
    const s = village();
    NEW.forEach((kind, i) => expect(placeBuilding(s, kind, 8 + i * 3, 24, 0), kind).toBeNull());
    const loaded = deserialize(serialize(s));
    for (const kind of NEW) expect(loaded.buildings.some((b) => b.kind === kind)).toBe(true);
  });

  it('refuses a spot where something already stands', () => {
    const s = village();
    expect(placeBuilding(s, 'bench', 10, 24, 0)).toBeNull();
    expect(placeBuilding(s, 'maypole', 10, 24, 0)).toMatch(/free open land/);
  });

  it('the Remove tool takes a finished decoration back and returns part of the cost', () => {
    const s = village();
    const b = addBuilding(s, 'bench', { x: 10, y: 24, rot: 0 }, { done: true, paid: { wood: 10 } });
    const wood = s.resources.wood;
    expect(removeTarget(s, 10, 24)).toEqual({ type: 'removeDecoration', buildingId: b.id });
    expect(applyCommand(s, { type: 'removeDecoration', buildingId: b.id })).toBeNull();
    expect(s.buildings.some((x) => x.id === b.id)).toBe(false);
    expect(s.resources.wood).toBeGreaterThan(wood);
  });

  it('no longer counts a removed decoration as built', () => {
    const s = village();
    noteBuilt(s, 'bench');
    noteBuilt(s, 'bench');
    const b = addBuilding(s, 'bench', { x: 10, y: 24, rot: 0 }, { done: true });
    expect(applyCommand(s, { type: 'removeDecoration', buildingId: b.id })).toBeNull();
    expect(s.built.bench).toBe(1);
    const uncounted = addBuilding(s, 'maypole', { x: 14, y: 24, rot: 0 }, { done: true });
    applyCommand(s, { type: 'removeDecoration', buildingId: uncounted.id });
    expect(s.built.maypole ?? 0).toBe(0);
  });

  it('never removes a finished house or other real building as a decoration', () => {
    const s = village();
    const done = s.buildings.find((b) => b.done && b.kind === 'house')!;
    expect(applyCommand(s, { type: 'removeDecoration', buildingId: done.id })).toMatch(/not a decoration/i);
    expect(removeTarget(s, done.x, done.y)?.type).not.toBe('removeDecoration');
  });

  it('Remove still finds a thin fence when the click is a little off its line', () => {
    const s = village();
    const f = addBuilding(s, 'fence', { x: 10, y: 24, rot: 0 }, { done: true });
    expect(removeTarget(s, 10.3, 24.25)).toEqual({ type: 'removeDecoration', buildingId: f.id });
    expect(removeTarget(s, 10, 25.5)).toBeNull();
  });
});
