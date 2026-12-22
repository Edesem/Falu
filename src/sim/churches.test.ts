import { applyBuilderWork, placeBuilding, placementProblem } from './building';
import balance from './balance.json';
import { beautyScore } from './beauty';
import { CHURCH_KINDS, isChurch, isWoodenChurch } from './churches';
import { addBuilding } from './building';
import { BUILDING_SPECS } from './map';
import { learnNode, nodeById, nodeGranting } from './progression';
import { deserialize, serialize } from './save';
import { createOpenFullVillage } from './testing/openMap';
import { unlockAll, unlockSentence } from './unlocks';
import { BUILD_CATEGORIES } from '../ui/buildCategories';
import { BUILDING_LABELS } from '../ui/labels';

function village() {
  const s = createOpenFullVillage(1, 'T');
  s.nodes = []; // open meadow: no tree or stone in the way
  Object.assign(s.resources, { wood: 5000, stone: 5000, reed: 5000, clay: 5000 });
  return s;
}

const churchPoints = (s: ReturnType<typeof village>) => beautyScore(s).parts.find((p) => p.id === 'churches')?.points;

describe('churches', () => {
  it('offers the six denominations of Transylvania under their own tab, each with its name', () => {
    expect(CHURCH_KINDS.map((k) => BUILDING_LABELS[k])).toEqual(['Roman Catholic church', 'Reformed church', 'Unitarian church', 'Lutheran church', 'Orthodox church', 'Greek Catholic church']);
    const tab = BUILD_CATEGORIES.find((c) => c.id === 'churches')!;
    expect(tab.entries.flatMap((e) => (e.type === 'building' ? [e.kind] : []))).toEqual(CHURCH_KINDS);
    expect(isChurch('reformedChurch')).toBe(true);
    expect(isChurch('house')).toBe(false);
  });

  it('builds the Orthodox and Greek Catholic churches mostly of wood, the others mostly of stone', () => {
    expect(CHURCH_KINDS.filter(isWoodenChurch)).toEqual(['orthodoxChurch', 'greekCatholicChurch']);
    for (const kind of CHURCH_KINDS) {
      const { wood = 0, stone = 0 } = BUILDING_SPECS[kind].cost;
      expect(wood > stone, kind).toBe(isWoodenChurch(kind));
    }
  });

  it('never asks for more of a material than a village without a storehouse can hold', () => {
    for (const kind of CHURCH_KINDS) for (const n of Object.values(BUILDING_SPECS[kind].cost)) expect(n, kind).toBeLessThanOrEqual(balance.storage.base);
  });

  it('is learned once, in a large village, and opens all six', () => {
    const s = village();
    expect(CHURCH_KINDS.map((k) => nodeGranting(k)?.id)).toEqual(CHURCH_KINDS.map(() => 'churches'));
    expect(placementProblem(s, 'orthodoxChurch', { x: 12, y: 26, rot: 0 })).toMatch(/not yet known/);
    s.progression.tier = 2;
    s.built.house = nodeById('churches').deed.built!.house;
    s.renown = nodeById('churches').renownCost;
    expect(learnNode(s, 'churches')).toBeNull();
    for (const kind of CHURCH_KINDS) expect(placementProblem(s, kind, { x: 12, y: 26, rot: 0 }), kind).toBeNull();
  });

  it('announces the churches together, not one by one', () => {
    expect(unlockSentence([...CHURCH_KINDS])).toBe('The village has learned to build churches.');
  });

  it('is placed, built by the builders and kept by a save', () => {
    const s = village();
    unlockAll(s);
    expect(placeBuilding(s, 'greekCatholicChurch', 12, 26, 0)).toBeNull();
    applyBuilderWork(s, BUILDING_SPECS.greekCatholicChurch.buildPoints);
    expect(deserialize(serialize(s)).buildings.find((b) => b.kind === 'greekCatholicChurch')?.done).toBe(true);
  });

  it('makes the village lovelier: once per denomination, and only when finished', () => {
    const s = village();
    const points = balance.beauty.churchPoints;
    expect(churchPoints(s)).toBe(0);
    addBuilding(s, 'reformedChurch', { x: 12, y: 26, rot: 0 });
    expect(churchPoints(s)).toBe(0);
    addBuilding(s, 'reformedChurch', { x: 18, y: 26, rot: 0 }, { done: true });
    addBuilding(s, 'reformedChurch', { x: 24, y: 26, rot: 0 }, { done: true });
    expect(churchPoints(s)).toBe(points);
    addBuilding(s, 'orthodoxChurch', { x: 30, y: 26, rot: 0 }, { done: true });
    expect(churchPoints(s)).toBe(2 * points);
  });
});
