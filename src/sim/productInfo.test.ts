import balance from './balance.json';
import { addBuilding } from './building';
import { productInfo, type ProductInfo } from './productInfo';
import { daysToMature } from './vintage';
import { createFullVillage, createInitialState, type GameState } from './state';
import { dailyDelta } from './tick';

const of = (s: GameState, id: string): ProductInfo => productInfo(s).find((p) => p.id === id)!;
const chain = (s: GameState, id: string) => of(s, id).steps.map((step) => step.job);

/** A village that has learned to bake, with its adults idle. */
function baking(): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  s.progression.taken.push('mill', 'bakery');
  s.resources.wood = 200;
  s.resources.food = 200;
  return s;
}
const work = (s: GameState, job: 'farmer' | 'miller' | 'baker') => {
  const v = s.villagers.find((x) => x.job === 'idle' && x.age >= 15)!;
  v.job = job;
  v.skills = {};
};
const states = (s: GameState) => of(s, 'bread').steps.map((step) => step.state);

describe('the chain of each product', () => {
  it('walks back from the eight finished goods, step by step', () => {
    const s = createFullVillage();
    expect(Object.fromEntries(productInfo(s).map((p) => [p.id, chain(s, p.id)]))).toEqual({
      bread: ['farmer', 'miller', 'baker'],
      embroidery: ['shepherd', 'woolSpinner', 'embroiderer'],
      cheese: ['milker', 'cheesemaker'],
      fish: ['pondKeeper'],
      wine: ['vintner'],
      salt: ['saltBoiler'],
      carving: ['carver'],
      palinka: ['fruitGrower', 'distiller'],
    });
    expect(of(s, 'palinka').steps.map((step) => [step.building, step.output, step.amount])).toEqual([
      ['orchard', 'fruit', 2],
      ['still', 'palinka', 1],
    ]);
  });

  it('says what stands in the way of each step', () => {
    const fresh = createInitialState(1, 'x');
    expect(of(fresh, 'bread').steps.map((step) => step.state)).toEqual(['notBuilt', 'notLearned', 'notLearned']);
    const s = baking();
    expect(states(s)).toEqual(['noWorkers', 'notBuilt', 'notBuilt']);
    addBuilding(s, 'mill', { x: 14, y: 14, rot: 0 }, { done: true });
    addBuilding(s, 'bakery', { x: 20, y: 14, rot: 0 }, { done: true });
    expect(states(s)).toEqual(['noWorkers', 'noWorkers', 'noWorkers']);
    work(s, 'farmer');
    work(s, 'miller');
    work(s, 'baker');
    expect(states(s)).toEqual(['ready', 'short', 'short']);
    expect(of(s, 'bread').steps[1].reason).toBe('no grain');
    s.products.grain = 10;
    s.products.flour = 10;
    expect(states(s)).toEqual(['ready', 'ready', 'ready']);
  });

  it('counts what the day brings in before calling a step short', () => {
    const s = baking();
    addBuilding(s, 'mill', { x: 14, y: 14, rot: 0 }, { done: true });
    addBuilding(s, 'bakery', { x: 20, y: 14, rot: 0 }, { done: true });
    // Room for all nine farmers: the harvest is limited by the land.
    for (let i = 0; i < 3; i++) addBuilding(s, 'field', { x: 26 + 4 * i, y: 14, rot: 0 }, { done: true });
    for (let i = 0; i < 9; i++) work(s, 'farmer');
    work(s, 'miller');
    work(s, 'baker');
    expect(s.products.grain ?? 0).toBe(0);
    expect(of(s, 'bread').steps[1].state).not.toBe('notBuilt');
    expect(dailyDelta(s).bread).toBeGreaterThan(0);
    expect(of(s, 'bread').steps[2].state).not.toBe('notBuilt');
    expect(of(s, 'bread').steps[1].reason).toBeUndefined();
  });

  it('says the fields give nothing in winter', () => {
    const s = baking();
    work(s, 'farmer');
    s.day = 3 * balance.daysPerSeason + 1;
    expect(of(s, 'bread').steps[0]).toMatchObject({ state: 'short', reason: 'nothing to do in this season' });
  });

  it('asks for the press house before anyone is set to the vines', () => {
    const s = createFullVillage();
    s.progression.taken.push('vineyard', 'pressHouse');
    addBuilding(s, 'vineyard', { x: 14, y: 14, rot: 0 }, { done: true });
    expect(of(s, 'wine').steps[0]).toMatchObject({ state: 'notBuilt', reason: 'no press house' });
  });

  it('says while vines and trees are still young', () => {
    const s = createFullVillage();
    s.progression.taken.push('vineyard', 'pressHouse', 'orchard', 'still');
    const vines = addBuilding(s, 'vineyard', { x: 14, y: 14, rot: 0 }, { done: true });
    const trees = addBuilding(s, 'orchard', { x: 26, y: 14, rot: 0 }, { done: true });
    vines.built = { day: s.day };
    trees.built = { day: s.day };
    expect(of(s, 'wine').steps[0].note).toBe(`young vines, poor wine for ${daysToMature(s, vines)} days`);
    expect(of(s, 'palinka').steps[0].note).toBe(`young trees, 40% of a crop for ${daysToMature(s, trees)} days`);
    s.day += daysToMature(s, vines) + daysToMature(s, trees);
    expect(of(s, 'wine').steps[0].note).toBeUndefined();
    expect(of(s, 'palinka').steps[0].note).toBeUndefined();
  });

  it('gives the amount, the change a day, the quality and the fame of a learned product', () => {
    const s = baking();
    s.products.bread = 7.5;
    s.craft = { bread: 0.6 };
    s.fame.bread = { points: 30, peak: 2, sold: 0 };
    expect(of(s, 'bread')).toMatchObject({ learned: true, amount: 7, change: dailyDelta(s).bread, quality: 'fine', fame: 2 });
    expect(of(s, 'bread').node).toBeUndefined();
  });

  it('names the first skill missing for a product not yet learned, and where it comes easier', () => {
    const s = createInitialState(1, 'x');
    expect(of(s, 'embroidery')).toMatchObject({ learned: false, node: { id: 'sheepfold' }, regions: ['Kalotaszeg'] });
    expect(of(s, 'wine').node?.id).toBe('vineyard');
    expect(of(s, 'palinka').regions).toEqual(['Szilágyság', 'Maros-Küküllő']);
    s.progression.taken.push('vineyard');
    expect(of(s, 'wine').node?.id).toBe('pressHouse');
  });
});
