import balance from './balance.json';
import { storageCap } from './building';
import { dailyHeatingNeed } from './winter';
import { buildWorkplaces } from './testing/workplaces';
import { createFullVillage, type GameState } from './state';
import { dailyDelta, advanceDay } from './tick';
import { marketGoods } from './market';
import { productDefs, stockOf, visibleProducts, workshopStatus } from './workshops';

// Fixture chain on existing jobs: smith = "mill" (2 wood -> 1 flour), musician = "bakery" (1 flour -> 1 bread).
const B = balance as unknown as {
  products: Record<string, unknown>;
  workshops: Record<string, unknown>;
  jobs: Record<string, { resource: string | null; perDay: Record<string, number> }>;
};
const saved = { jobs: structuredClone(B.jobs) };

beforeEach(() => {
  B.products.flour = { name: 'Flour', spoilagePerDay: 0.001, shown: false };
  B.products.bread = { name: 'Bread', spoilagePerDay: 0.01, shown: true, learnedWith: 'kitchenGarden' };
  B.workshops.smith = { inputs: { wood: 2 }, outputs: { flour: 1 } };
  B.workshops.musician = { inputs: { flour: 1 }, outputs: { bread: 1 } };
  for (const j of ['smith', 'musician']) B.jobs[j] = { resource: null, perDay: { spring: 3, summer: 3, autumn: 3, winter: 3 } };
});
afterEach(() => {
  delete B.products.flour;
  delete B.products.bread;
  delete B.workshops.smith;
  delete B.workshops.musician;
  Object.assign(B.jobs, saved.jobs);
});

function village(jobs: string[]): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  jobs.forEach((j, i) => {
    adults[i].job = j as never;
    adults[i].skills = {};
  });
  s.products ??= {};
  buildWorkplaces(s, jobs);
  return s;
}

describe('workshops', () => {
  it('a workshop turns inputs into outputs, and a second one takes the first one\'s output the same day', () => {
    const s = village(['smith', 'musician']);
    s.resources.wood = 100;
    advanceDay(s);
    expect(s.resources.wood).toBeLessThan(100); // 6 wood milled (more may burn as heat)
    expect(stockOf(s, 'flour')).toBeCloseTo(0, 2); // 3 flour made, all baked
    expect(stockOf(s, 'bread')).toBeCloseTo(3 * (1 - 0.01), 2);
  });

  it('forecast matches the day for a chain', () => {
    const s = village(['smith', 'musician']);
    s.resources.wood = 100;
    s.resources.food = 100;
    const before = { ...s.resources };
    const delta = dailyDelta(s);
    const copy = structuredClone(s);
    advanceDay(copy);
    expect(delta.wood).toBeLessThan(0);
    expect(delta.bread).toBeGreaterThan(0);
    expect(copy.products.bread).toBeCloseTo((s.products.bread ?? 0) + delta.bread, 5);
    expect(before.wood).toBe(100);
  });

  it('workers in a season with nothing to do say so', () => {
    const s = village(['smith']);
    s.day = 3 * balance.daysPerSeason;
    B.jobs.smith.perDay.winter = 0;
    expect(workshopStatus(s, 'smith').reason).toMatch(/season/);
  });

  it('with no input the workers idle and say why', () => {
    const s = village(['smith']);
    s.resources.wood = 0;
    const st = workshopStatus(s, 'smith');
    expect(st.workers).toBe(1);
    expect(st.batches).toBe(0);
    expect(st.reason).toMatch(/wood/i);
    advanceDay(s);
    expect(stockOf(s, 'flour')).toBe(0);
  });

  it('is limited by the scarcest input', () => {
    const s = village(['smith']);
    s.resources.wood = dailyHeatingNeed(s) + 2; // one batch, the fires set aside
    const st = workshopStatus(s, 'smith');
    expect(st.batches).toBeCloseTo(1);
  });

  it('products spoil at their own rate and respect the storage cap', () => {
    const s = village([]);
    s.products.bread = 100;
    advanceDay(s);
    expect(s.products.bread).toBeCloseTo(99);
    s.products.bread = storageCap(s) + 500;
    advanceDay(s);
    expect(s.products.bread).toBeLessThanOrEqual(storageCap(s));
  });

  it('a product shows in the stock bar only once its node is learned', () => {
    const s = village([]);
    expect(visibleProducts(s)).toEqual([]);
    s.progression.taken.push('kitchenGarden');
    expect(visibleProducts(s)).toEqual(['bread']);
  });

  it('no learned product is dropped from the stock bar or the market, however many there are', () => {
    const s = village([]);
    s.progression.taken.push('kitchenGarden');
    const extra = ['a', 'b', 'c', 'd'];
    const prices = balance.market.prices as Record<string, unknown>;
    try {
      for (const id of extra) {
        B.products[id] = { name: id, spoilagePerDay: 0, learnedWith: 'kitchenGarden' };
        prices[id] = { buy: 4, sell: 3 };
      }
      expect(visibleProducts(s)).toEqual(['bread', ...extra]);
      expect(marketGoods(s)).toEqual(expect.arrayContaining(extra));
    } finally {
      for (const id of extra) {
        delete B.products[id];
        delete prices[id];
      }
    }
  });

  it('a workshop that cannot store its output does not burn its inputs', () => {
    const s = village(['smith']);
    s.resources.wood = 50;
    s.products.flour = storageCap(s);
    const st = workshopStatus(s, 'smith');
    expect(st.batches).toBe(0);
    expect(st.reason).toMatch(/full/i);
  });
});

describe('product data', () => {
  it('the limits leave room for salt, fish, carving, fruit and pálinka (epic #60)', () => {
    const { total, shown } = balance.productLimits;
    expect(total - Object.keys(balance.products).length).toBeGreaterThanOrEqual(5);
    const listed = Object.values(productDefs()).filter((d) => d.shown !== false && d.learnedWith !== undefined);
    expect(shown - listed.length).toBeGreaterThanOrEqual(4); // fruit is an ingredient; the other four are listed
  });

  it('the real balance stays within the product limits', () => {
    expect(Object.keys(balance.products).length).toBeLessThanOrEqual(balance.productLimits.total);
    // The stock bar and the market list every learned one, so the data is what keeps that list short.
    const shown = Object.values(productDefs()).filter((d) => d.shown !== false && d.learnedWith !== undefined);
    expect(shown.length).toBeLessThanOrEqual(balance.productLimits.shown);
  });
});

describe('market', () => {
  it('a product with a price can be sold at market day, and an unpriced one cannot', async () => {
    const { openMarket, trade } = await import('./market');
    (balance.market.prices as Record<string, unknown>).bread = { buy: 4, sell: 3 };
    try {
      const s = village([]);
      s.products.bread = 10;
      s.progression.taken.push('kitchenGarden');
      openMarket(s);
      const coins = s.resources.coins;
      expect(trade(s, 0, 'bread', -5)).toBeNull();
      expect(s.products.bread).toBe(5);
      expect(s.resources.coins).toBeGreaterThan(coins);
      expect(trade(s, 0, 'flour', -1)).toMatch(/cannot be traded/);
      expect(trade(s, 0, 'toString', -1)).toMatch(/cannot be traded/);
      // A priced product the village has not learned yet is not on the market either.
      s.progression.taken = s.progression.taken.filter((n) => n !== 'kitchenGarden');
      expect(trade(s, 0, 'bread', -1)).toMatch(/cannot be traded/);
    } finally {
      delete (balance.market.prices as Record<string, unknown>).bread;
    }
  });
});

describe('saves', () => {
  it('a save from before products loads with no product stocks', async () => {
    const { serialize, deserialize } = await import('./save');
    const s = createFullVillage();
    const data = JSON.parse(serialize(s));
    delete data.state.products;
    expect(deserialize(JSON.stringify(data)).products).toEqual({});
  });
});
