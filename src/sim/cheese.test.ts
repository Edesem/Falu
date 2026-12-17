import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { applyCommand } from './commands';
import { festivalScore, prepareFestival, unprepareFestival } from './festival';
import { marketGoods, openMarket } from './market';
import { learnNode } from './progression';
import { createFullVillage, type GameState, type WorkJob } from './state';
import { advanceDay, dailyDelta } from './tick';
import { REGIONS } from './newGame';
import { addStock, productDefs, recipes, stockOf, visibleProducts, workshopStatus } from './workshops';

const D = balance.daysPerSeason;

/** A village with a cowshed and a dairy, whose adults are all idle but for `milkers` and `cheesemakers`. */
function dairyVillage(milkers: number, cheesemakers: number): GameState {
  const s = createFullVillage();
  addBuilding(s, 'cowshed', { x: 14, y: 14, rot: 0 }, { done: true });
  addBuilding(s, 'dairy', { x: 18, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('cowshed', 'dairy');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, milkers).forEach((v) => (v.job = 'milker' as WorkJob));
  adults.slice(milkers, milkers + cheesemakers).forEach((v) => (v.job = 'cheesemaker' as WorkJob));
  for (const v of adults) v.skills = {};
  s.resources.food = 200;
  s.resources.wood = 200;
  return s;
}

describe('milk to cheese', () => {
  it('the cowshed and the dairy offer places to their workers', () => {
    const s = dairyVillage(0, 0);
    expect(jobCapacity(s, 'milker' as WorkJob)).toBeGreaterThan(0);
    expect(jobCapacity(s, 'cheesemaker' as WorkJob)).toBeGreaterThan(0);
  });

  it('milkers turn fodder into milk, and the dairy turns the milk into cheese the same day', () => {
    const s = dairyVillage(1, 1);
    const food = s.resources.food;
    advanceDay(s);
    expect(s.resources.food).toBeLessThan(food); // fodder (and meals)
    expect(stockOf(s, 'cheese')).toBeGreaterThan(0);
    expect(stockOf(s, 'milk')).toBeGreaterThanOrEqual(0);
  });

  it('with no milk the cheesemakers idle and say why', () => {
    const s = dairyVillage(0, 1);
    const st = workshopStatus(s, 'cheesemaker');
    expect(st.batches).toBe(0);
    expect(st.reason).toMatch(/milk/i);
  });

  it('with no fodder the milkers idle and say why', () => {
    const s = dairyVillage(1, 0);
    s.resources.food = 0;
    expect(workshopStatus(s, 'milker').reason).toMatch(/food/i);
  });

  it('the forecast in the top bar includes cheese', () => {
    const s = dairyVillage(1, 1);
    expect(dailyDelta(s).cheese).toBeGreaterThan(0);
  });

  it('cheese keeps through a winter while milk does not', () => {
    const s = dairyVillage(0, 0);
    s.products.cheese = 100;
    s.products.milk = 100;
    for (let i = 0; i < D; i++) advanceDay(s);
    expect(s.products.cheese).toBeGreaterThan(95);
    expect(s.products.milk).toBeLessThan(20);
  });

  it('a village in Székelyföld makes more cheese from the same milk than one in Mezőség', () => {
    const make = (location: string) => {
      const s = dairyVillage(0, 1);
      s.location = location;
      s.products.milk = 100;
      advanceDay(s);
      return stockOf(s, 'cheese');
    };
    expect(make('Székelyföld')).toBeGreaterThan(make('Mezőség'));
  });
});

describe('what cheese is for', () => {
  it('feeds a hungry village when the food has run out', () => {
    const s = dairyVillage(0, 0);
    s.resources.food = 0;
    s.products.cheese = 100;
    advanceDay(s);
    expect(s.products.cheese).toBeLessThan(99);
    expect(s.families.some((f) => f.hungry)).toBe(false);
  });

  it('is not eaten while there is food', () => {
    const s = dairyVillage(0, 0);
    s.products.cheese = 100;
    advanceDay(s);
    expect(s.products.cheese).toBeGreaterThan(99);
  });

  it('a cheese board raises the score of St Martin\'s Day, and can be taken back', () => {
    const s = dairyVillage(0, 0);
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.day = 2 * D + 5;
    s.festival.next = { id: 'stMartin', day: 2 * D + 10 };
    s.products.cheese = 10;
    const before = festivalScore(s, 'stMartin').total;
    expect(prepareFestival(s, 'stMartin', 'cheese')).toBeNull();
    expect(s.products.cheese).toBeLessThan(10);
    expect(festivalScore(s, 'stMartin').total).toBeGreaterThan(before);
    expect(unprepareFestival(s, 'stMartin', 'cheese')).toBeNull();
    expect(s.products.cheese).toBe(10);
  });

  it('a cheese board needs cheese', () => {
    const s = dairyVillage(0, 0);
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.day = 2 * D + 5;
    s.festival.next = { id: 'stMartin', day: 2 * D + 10 };
    expect(prepareFestival(s, 'stMartin', 'cheese')).toMatch(/cheese/i);
  });

  it('sells at market once the dairy is learned, and neighbours may want it', () => {
    const s = dairyVillage(0, 0);
    expect(marketGoods(s)).toContain('cheese');
    s.progression.taken = s.progression.taken.filter((n) => n !== 'dairy');
    expect(marketGoods(s)).not.toContain('cheese');
    s.progression.taken.push('dairy');
    const wanted = new Set<string>();
    for (let i = 0; i < 60; i++) {
      s.rngSeed = i * 7919 + 1;
      openMarket(s);
      s.market!.neighbours.forEach((n) => wanted.add(n.wants));
    }
    expect(wanted.has('cheese')).toBe(true);
    s.day = s.market!.day;
    addStock(s, 'cheese', 10);
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'cheese', amount: -5 })).toBeNull();
    expect(s.resources.coins).toBeGreaterThan(coins + 5);
  });
});

describe('learning the chain', () => {
  it('cheese shows in the stock bar only once the dairy is learned, and milk never does', () => {
    const s = dairyVillage(0, 0);
    expect(visibleProducts(s)).toEqual(['cheese']);
    s.progression.taken = ['cowshed'];
    expect(visibleProducts(s)).toEqual([]);
  });

  it('the dairy needs the cowshed first, and the cowshed opens the cowshed building', () => {
    const s = createFullVillage();
    s.progression.tier = 2;
    s.renown = 100;
    s.built.house = 3;
    expect(learnNode(s, 'dairy')).toMatch(/cowshed/i);
    expect(learnNode(s, 'cowshed')).toBeNull();
    s.built.cowshed = 1;
    expect(learnNode(s, 'dairy')).toBeNull();
    expect(visibleProducts(s)).toEqual(['cheese']);
  });
});

describe('cheese as food (review fixes)', () => {
  it('the forecast shows the cheese a short day would eat', () => {
    const s = dairyVillage(0, 0);
    s.resources.food = 0;
    s.products.cheese = 100;
    const delta = dailyDelta(s);
    expect(delta.cheese).toBeLessThan(0);
    const before = s.products.cheese;
    const copy = structuredClone(s);
    advanceDay(copy);
    expect(copy.products.cheese - before).toBeCloseTo(delta.cheese, 0);
  });

  it('is not eaten before the dairy is learned', () => {
    const s = dairyVillage(0, 0);
    s.progression.taken = s.progression.taken.filter((n) => n !== 'dairy');
    s.resources.food = 0;
    s.products.cheese = 100;
    advanceDay(s);
    expect(s.products.cheese).toBeGreaterThan(99);
  });

  it('turning food into cheese never makes food: a wheel is worth less than the fodder it took', () => {
    const milker = recipes().milker;
    const dairy = recipes().cheesemaker;
    const cheesePerFood = (milker.outputs.milk / milker.inputs.food / dairy.inputs.milk) * dairy.outputs.cheese;
    expect(cheesePerFood * (productDefs().cheese.foodValue ?? 0)).toBeLessThanOrEqual(1);
  });

  it('the regions with a bonus are real regions', () => {
    for (const r of Object.values(recipes())) for (const region of Object.keys(r.regionBonus ?? {})) expect(REGIONS).toContain(region);
  });
});
