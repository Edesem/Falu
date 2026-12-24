import balance from './balance.json';
import { addBuilding } from './building';
import { festivalReadiness, festivalScore, holdFestival } from './festival';
import { openMarket, trade, marketGoods } from './market';
import progression from './progression.json';
import { workerOutputMultiplier } from './jobs';
import { createFullVillage, type GameState, type WorkJob } from './state';
import { dailyDelta, advanceDay } from './tick';
import { dailyHeatingNeed, heatAndFeed } from './winter';
import { stockOf, visibleProducts, workshopStatus, outputsOf, recipes } from './workshops';

/** A village with `jobs` given to its first adults, every other villager idle, and a done mill and bakery. */
function village(jobs: string[]): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  jobs.forEach((j, i) => {
    adults[i].job = j as WorkJob;
    adults[i].skills = {};
  });
  addBuilding(s, 'mill', { x: 10, y: 10, rot: 0 }, { done: true });
  addBuilding(s, 'bakery', { x: 14, y: 10, rot: 0 }, { done: true });
  return s;
}

describe('grain → flour → bread', () => {
  it('a Mezőség bakery bakes a quarter more bread from a batch', () => {
    const s = village(['baker']);
    s.location = 'Mezőség';
    expect(outputsOf(s, recipes().baker, 'baker').bread).toBeCloseTo(2.5);
  });

  it('fields still give food as before, plus a side stock of grain (1 for every 4 food)', () => {
    const s = village(['farmer']);
    s.day = balance.daysPerSeason; // summer: the farmer works
    const farmer = s.villagers.find((v) => v.job === 'farmer')!;
    const food = balance.jobs.farmer.perDay.summer * workerOutputMultiplier(s, farmer);
    expect(dailyDelta(s).grain).toBeCloseTo(food * 0.25, 2);
    const none = village([]);
    none.day = s.day;
    // The food the farmer brings in is the same as it was without grain: the village is that much better fed than one with no farmer.
    expect(dailyDelta(s).food - dailyDelta(none).food).toBeGreaterThan(food * 0.9);
    advanceDay(s);
    expect(stockOf(s, 'grain')).toBeCloseTo(food * 0.25, 1);
  });

  it('a village with no mill keeps its grain and loses nothing', () => {
    const s = village(['farmer']);
    s.buildings = s.buildings.filter((b) => b.kind !== 'mill' && b.kind !== 'bakery');
    s.day = balance.daysPerSeason;
    advanceDay(s);
    expect(stockOf(s, 'grain')).toBeGreaterThan(0);
    expect(stockOf(s, 'flour')).toBe(0);
    expect(stockOf(s, 'bread')).toBe(0);
  });

  it('the mill turns grain into flour and the bakery turns it into bread the same day', () => {
    const s = village(['miller', 'baker']);
    s.products.grain = 20;
    advanceDay(s);
    expect(stockOf(s, 'grain')).toBeLessThan(20);
    expect(stockOf(s, 'bread')).toBeGreaterThan(0);
    expect(stockOf(s, 'bread')).toBeGreaterThan(stockOf(s, 'flour'));
  });

  it('the ovens burn 1 wood for each batch of 1 flour', () => {
    const s = village(['baker']);
    s.resources.wood = 100;
    s.products.flour = 100;
    const { batches } = workshopStatus(s, 'baker');
    expect(batches).toBeGreaterThan(0);
    const idle = village([]);
    idle.resources.wood = 100;
    idle.products.flour = 100;
    expect(dailyDelta(idle).wood - dailyDelta(s).wood).toBeCloseTo(batches, 5);
    advanceDay(s);
    advanceDay(idle);
    expect(idle.resources.wood - s.resources.wood).toBeCloseTo(batches, 5);
  });

  it('the baker leaves the wood the fires need today, and says why they idle', () => {
    const s = village(['baker']);
    s.products.flour = 100;
    s.resources.wood = dailyHeatingNeed(s);
    expect(workshopStatus(s, 'baker')).toMatchObject({ batches: 0, reason: expect.stringMatching(/fires/) });
    advanceDay(s);
    expect(stockOf(s, 'bread')).toBe(0);
    expect(s.families.some((f) => f.cold)).toBe(false);
  });

  it('a mill with no grain says why its miller idles', () => {
    const s = village(['miller']);
    s.products.grain = 0;
    expect(workshopStatus(s, 'miller').reason).toMatch(/grain/i);
  });

  it('bread feeds 1.5 times as well as food, and only after the food runs out', () => {
    const s = village([]);
    s.resources.food = 0;
    s.products.bread = 100;
    const before = s.products.bread;
    const { eaten } = heatAndFeed(s);
    expect(eaten).toBeGreaterThan(0);
    expect(before - s.products.bread).toBeCloseTo(eaten / balance.food.breadValue, 5);
    expect(s.families.some((f) => f.hungry)).toBe(false);
    const t = village([]);
    t.resources.food = 1000;
    t.products.bread = 100;
    heatAndFeed(t);
    expect(t.products.bread).toBe(100);
  });

  it('bread spoils at about a third of the rate of raw food', () => {
    expect(balance.products.bread.spoilagePerDay).toBeLessThanOrEqual(balance.spoilagePerDay / 3 + 1e-9);
  });

  it('forecast matches the day for the whole chain, bread meals included', () => {
    const s = village(['farmer', 'miller', 'baker']);
    s.day = balance.daysPerSeason;
    s.products.grain = 10;
    s.products.bread = 10;
    s.resources.food = 5; // short of the day's need, so bread is eaten
    const delta = dailyDelta(s);
    const copy = structuredClone(s);
    advanceDay(copy);
    for (const id of ['grain', 'flour', 'bread']) expect(copy.products[id] ?? 0).toBeCloseTo(stockOf(s, id) + (delta[id] ?? 0), 4);
  });

  it('bread on the table raises the harvest feast, up to the feast food the player set aside', () => {
    const s = village([]);
    s.resources.food = 100;
    s.festival.feast = 10;
    const without = festivalScore(s, 'harvest');
    s.products.bread = 4;
    expect(festivalScore(s, 'harvest').total).toBe(without.total + 4 * balance.festival.breadPoints);
    s.products.bread = 50;
    expect(festivalScore(s, 'harvest').bread).toBe(10); // no more than was set aside
  });

  it('bread alone makes a feast, with no food on the table', () => {
    const s = village(['musician']);
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.resources.food = 0;
    s.festival.feast = 10;
    s.products.bread = 10;
    expect(festivalReadiness(s, 'harvest').find((r) => r.label.match(/feast/i))!.met).toBe(true);
    expect(festivalScore(s, 'harvest')).toMatchObject({ spent: 0, bread: 10, breadPoints: 10 * balance.festival.breadPoints });
    holdFestival(s, 'harvest');
    expect(s.products.bread).toBe(0);
  });

  it('bread the player has not set a feast for stays in the store', () => {
    const s = village([]);
    s.festival.feast = 0;
    s.products.bread = 10;
    expect(festivalScore(s, 'harvest').bread).toBe(0);
  });

  it('the forecast is a number, not NaN, with bread in stock and no baker', () => {
    const s = village([]);
    s.resources.food = 0;
    s.products.bread = 20;
    const delta = dailyDelta(s);
    for (const v of Object.values(delta)) expect(Number.isFinite(v)).toBe(true);
    expect(delta.bread).toBeLessThan(0);
  });

  it('forecast matches the day with several families sharing a short food store', () => {
    const s = village(['miller', 'baker']);
    s.resources.food = 3;
    s.products.bread = 40;
    const delta = dailyDelta(s);
    const copy = structuredClone(s);
    advanceDay(copy);
    expect(copy.products.bread).toBeCloseTo(stockOf(s, 'bread') + delta.bread, 4);
  });

  it('a farmer too young to work brings in no grain', () => {
    const s = village(['farmer']);
    s.day = balance.daysPerSeason;
    s.villagers.find((v) => v.job === 'farmer')!.age = balance.work.minWorkingAge - 1;
    expect(dailyDelta(s).grain ?? 0).toBeCloseTo(0, 3);
  });

  it('bread sells at market once the bakery is learned', () => {
    const s = village([]);
    s.products.bread = 10;
    expect(marketGoods(s)).not.toContain('bread');
    s.progression.taken.push('bakery');
    expect(visibleProducts(s)).toContain('bread');
    openMarket(s);
    const coins = s.resources.coins;
    expect(trade(s, 0, 'bread', -5)).toBeNull();
    expect(s.resources.coins).toBeGreaterThan(coins);
  });

  it('the mill and the bakery are Know-how nodes of the large village that grant their building and job', () => {
    const nodes = progression.nodes as { id: string; tier: number; grants: unknown[] }[];
    for (const id of ['mill', 'bakery']) {
      const n = nodes.find((x) => x.id === id)!;
      expect(n.tier).toBe(2);
      expect(n.grants).toContainEqual({ kind: 'building', building: id });
    }
  });
});
