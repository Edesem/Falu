import balance from './balance.json';
import { addBuilding, storageCap } from './building';
import { createFullVillage, type GameState, type WorkJob } from './state';
import { advanceDay, dailyDelta } from './tick';
import { addStock, productDefs, stockOf } from './workshops';

/** The full village, everyone idle, with the bread and cheese chains learned. */
function village(): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) {
    v.job = 'idle';
    v.skills = {};
  }
  s.progression.taken.push('bakery', 'cowshed', 'dairy');
  s.resources.wood = 200;
  return s;
}

/** What one real day changes, on a copy. */
function realChange(s: GameState, id: string): number {
  const after = structuredClone(s);
  advanceDay(after);
  return stockOf(after, id) - stockOf(s, id);
}

describe('the forecast follows the order of the real day', () => {
  it('matches for a product near the storage cap: spoilage first, then the cap', () => {
    const s = village();
    addBuilding(s, 'bakery', { x: 14, y: 14, rot: 0 }, { done: true });
    const baker = s.villagers.find((v) => v.age >= balance.work.minWorkingAge)!;
    baker.job = 'baker' as WorkJob;
    s.resources.food = 100;
    addStock(s, 'flour', 50);
    addStock(s, 'bread', storageCap(s) - 1);
    expect(dailyDelta(s).bread).toBeCloseTo(realChange(s, 'bread'), 9);
  });

  it('matches for cheese eaten when the food is gone: meals before spoilage', () => {
    const s = village();
    s.resources.food = 0;
    addStock(s, 'cheese', 1);
    expect(productDefs().cheese.spoilagePerDay).toBeGreaterThan(0);
    expect(dailyDelta(s).cheese).toBeCloseTo(realChange(s, 'cheese'), 9);
  });

  it('has no entries for products the village has neither learned nor holds', () => {
    const s = village();
    s.progression.taken = [];
    s.resources.food = 100;
    const delta = dailyDelta(s);
    for (const id of Object.keys(productDefs())) expect(delta).not.toHaveProperty(id);
  });

  it('leaves the state alone', () => {
    const s = village();
    s.resources.food = 0;
    addStock(s, 'cheese', 1);
    const before = structuredClone(s);
    dailyDelta(s);
    expect(s).toEqual(before);
  });
});
