import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { YEAR_DAYS } from './calendar';
import { fameLevel, famePoints } from './fame';
import { holdFestival, prepareFestival, unprepareFestival } from './festival';
import { marketGoods, marketPrice, neighbourToday, openMarket, trade, tradeValue } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import * as vintage from './vintage';
import { isMature, wineQuality } from './vintage';
import { sharedPlace } from './workShare';
import { addStock, stockOf, visibleProducts, workshopStatus } from './workshops';

const MATURE = balance.vineyard.matureYears * YEAR_DAYS;

/** A village with a press house and a vineyard built `ageDays` ago, whose adults are idle but for `vintners`. */
function wineVillage(vintners: number, ageDays = MATURE, { press = true } = {}): GameState {
  const s = createFullVillage();
  s.day = MATURE + 1;
  const vineyard = addBuilding(s, 'vineyard', { x: 14, y: 14, rot: 0 }, { done: true });
  vineyard.built = { day: s.day - ageDays };
  if (press) addBuilding(s, 'pressHouse', { x: 20, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('vineyard', 'pressHouse');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, vintners).forEach((v) => (v.job = 'vintner'));
  for (const v of adults) v.skills = {};
  s.resources.food = 200;
  s.resources.wood = 200;
  return s;
}

describe('vineyard to wine', () => {
  it('a village in Maros-Küküllő makes a quarter more wine from the same vintners', () => {
    const made = (location: string) => {
      const s = wineVillage(2);
      s.location = location;
      s.folkRegion = undefined;
      advanceDay(s);
      return stockOf(s, 'wine');
    };
    expect(made('Mezőség')).toBeGreaterThan(0);
    expect(made('Maros-Küküllő')).toBeCloseTo(made('Mezőség') * 1.25);
  });

  it('the vineyard offers the places, and the press house turns the vintage into wine', () => {
    const s = wineVillage(1);
    expect(jobCapacity(s, 'vintner')).toBe(2);
    advanceDay(s);
    expect(stockOf(s, 'wine')).toBeGreaterThan(0);
    expect(visibleProducts(s)).toContain('wine');
  });

  it('makes nothing without a press house, and says why', () => {
    const s = wineVillage(1, MATURE, { press: false });
    const st = workshopStatus(s, 'vintner');
    expect(st.batches).toBe(0);
    expect(st.reason).toMatch(/press house/);
  });

  it('a new vineyard gives poor wine until it matures', () => {
    expect(wineQuality(wineVillage(1, 0))).toBe(0);
    expect(wineQuality(wineVillage(1, MATURE - 1))).toBe(0);
    expect(wineQuality(wineVillage(1, MATURE))).toBe(1);
  });

  it('a vineyard the village started with is mature', () => {
    const s = wineVillage(1, 0);
    delete s.buildings.find((b) => b.kind === 'vineyard')!.built;
    expect(wineQuality(s)).toBe(1);
  });

  it('the oldest vines are worked first, so planting more does not spoil the wine', () => {
    const s = wineVillage(2);
    addBuilding(s, 'vineyard', { x: 26, y: 14, rot: 0 }, { done: true }).built = { day: s.day };
    expect(wineQuality(s)).toBe(1);
    s.villagers.filter((v) => v.job === 'idle' && v.age >= balance.work.minWorkingAge).slice(0, 2).forEach((v) => (v.job = 'vintner'));
    expect(wineQuality(s)).toBe(0.5);
  });

  it('the vintners stand in the vineyards the wine is judged by', () => {
    const s = wineVillage(3, 0);
    const old = addBuilding(s, 'vineyard', { x: 26, y: 14, rot: 0 }, { done: true });
    old.built = { day: 0 };
    const stand = s.villagers.filter((v) => v.job === 'vintner').map((v) => sharedPlace(s, v, 'vintner', 'vineyard')!.building.id);
    expect(stand.filter((id) => id === old.id)).toHaveLength(2);
    expect(wineQuality(s)).toBeCloseTo(2 / 3);
  });

  it('a vineyard still being planted has young vines', () => {
    const s = wineVillage(1);
    const site = addBuilding(s, 'vineyard', { x: 26, y: 14, rot: 0 }, { done: false });
    expect(isMature(s, site)).toBe(false);
  });

  it('poor wine sells for less than good wine', () => {
    const price = (ageDays: number) => {
      const s = wineVillage(1, ageDays);
      openMarket(s);
      addStock(s, 'wine', 1);
      expect(marketGoods(s)).toContain('wine');
      const n = neighbourToday(s, 0);
      return marketPrice(s, { ...n, surplus: '', wants: '' }, 'wine', 'sell');
    };
    expect(price(0)).toBeCloseTo(price(MATURE) * balance.vineyard.youngPrice, 1);
  });

  it('works out the quality of the wine once for a whole sale, not once a barrel', () => {
    const s = wineVillage(1);
    openMarket(s);
    addStock(s, 'wine', 20);
    const n = neighbourToday(s, 0);
    const factor = vi.spyOn(vintage, 'qualitySellFactor');
    tradeValue(s, n, 'wine', 'sell', 10);
    expect(factor).toHaveBeenCalledTimes(1);
    factor.mockRestore();
  });

  it('poor wine earns no fame, made or sold; good wine does', () => {
    const fameAfter = (ageDays: number) => {
      const s = wineVillage(2, ageDays);
      advanceDay(s);
      addStock(s, 'wine', 20);
      openMarket(s);
      expect(trade(s, 0, 'wine', -10)).toBeNull();
      return famePoints(s, 'wine');
    };
    expect(fameAfter(0)).toBe(0);
    expect(fameAfter(MATURE)).toBeGreaterThan(0);
  });

  describe('the cellar keeps one quality, set when the wine is made', () => {
    const sellPrice = (s: GameState) => {
      const n = neighbourToday(s, 0);
      return marketPrice(s, { ...n, surplus: '', wants: '' }, 'wine', 'sell');
    };

    /** One mature and two young vineyards, fully worked: a third of the vintners stand among mature vines. */
    const mixedVillage = () => {
      const s = wineVillage(6);
      for (const x of [26, 32]) addBuilding(s, 'vineyard', { x, y: 14, rot: 0 }, { done: true }).built = { day: s.day };
      return s;
    };
    const unassignYoung = (s: GameState) => {
      for (const v of s.villagers.filter((v) => v.job === 'vintner').slice(2)) v.job = 'idle';
    };

    it('taking the young-vine vintners off the job does not make stored wine good (#905)', () => {
      const s = mixedVillage();
      advanceDay(s);
      addStock(s, 'wine', 20 - stockOf(s, 'wine'));
      openMarket(s);
      const before = sellPrice(s);
      unassignYoung(s);
      expect(wineQuality(s)).toBeCloseTo(1 / 3);
      expect(sellPrice(s)).toBe(before);
      expect(trade(s, 0, 'wine', -10)).toBeNull();
      expect(famePoints(s, 'wine')).toBe(0);
    });

    it('new wine is averaged into the cellar by the amount', () => {
      const s = wineVillage(1);
      s.products.wine = 10;
      s.wineQuality = 0;
      const made = workshopStatus(s, 'vintner').batches;
      advanceDay(s);
      expect(wineQuality(s)).toBeCloseTo(made / (10 + made));
    });

    it('an empty cellar takes the quality of what is made next', () => {
      const s = wineVillage(1);
      s.wineQuality = 0;
      advanceDay(s);
      expect(wineQuality(s)).toBe(1);
    });

    it('bought wine leaves the cellar quality as it is', () => {
      const s = wineVillage(1);
      s.products.wine = 5;
      s.wineQuality = 0.25;
      s.resources.coins = 500;
      openMarket(s);
      expect(trade(s, 0, 'wine', 3)).toBeNull();
      expect(wineQuality(s)).toBe(0.25);
    });

    /** Wine bought into a cellar holding `stock` barrels, of the stored `quality` if any, then the young-vine vintners go. */
    const bought = (stock: number, quality?: number) => {
      const s = mixedVillage();
      s.products.wine = stock;
      s.wineQuality = quality;
      s.resources.coins = 500;
      openMarket(s);
      expect(trade(s, 0, 'wine', 10)).toBeNull();
      return s;
    };

    it('bought wine is judged when it is bought, if no quality was set (#927)', () => {
      const s = bought(0);
      const before = sellPrice(s);
      unassignYoung(s);
      expect(wineQuality(s)).toBeCloseTo(1 / 3);
      expect(sellPrice(s)).toBe(before);
    });

    it('wine bought into an empty cellar takes nothing from the wine that is gone (#928)', () => {
      expect(wineQuality(bought(0, 0))).toBeCloseTo(1 / 3);
      expect(wineQuality(bought(0.5, 1))).toBeCloseTo(1 / 3);
    });

    it('a cellar just short of enough for fame by rounding error still counts', () => {
      const s = wineVillage(1);
      s.wineQuality = balance.vineyard.fameQuality - 1e-12;
      expect(vintage.goodEnoughForFame(s, 'wine')).toBe(true);
    });

    it('an older save with wine in store takes its quality from the vines worked when it is loaded', () => {
      const s = mixedVillage();
      s.products.wine = 8;
      const loaded = deserialize(serialize(s));
      unassignYoung(loaded);
      expect(wineQuality(loaded)).toBeCloseTo(1 / 3);
    });
  });

  describe('wine set aside for a festival keeps its own quality', () => {
    /** All 5 barrels of a cellar of `quality` set aside for the new wine of St Martin's. */
    const prepared = (quality: number) => {
      const s = wineVillage(1);
      s.festival.next = { id: 'stMartin', day: s.day + 3 };
      s.products.wine = 5;
      s.wineQuality = quality;
      expect(prepareFestival(s, 'stMartin', 'wine')).toBeNull();
      return s;
    };

    it('comes back as it was, averaged with what was made meanwhile', () => {
      const s = prepared(0);
      advanceDay(s);
      expect(wineQuality(s)).toBe(1);
      const made = stockOf(s, 'wine');
      expect(unprepareFestival(s, 'stMartin', 'wine')).toBeNull();
      expect(wineQuality(s)).toBeCloseTo(made / (made + 5));
    });

    it('wins the prize by its own quality, not by the cellar', () => {
      const prize = (quality: number) => {
        const s = prepared(quality);
        s.wineQuality = 1 - quality;
        addBuilding(s, 'green', { x: 30, y: 30, rot: 0 }, { done: true });
        s.festival.feast = 500;
        s.resources.food = 500;
        holdFestival(s, 'stMartin');
        expect(s.festival.result?.problems).toEqual([]);
        expect(s.festival.result?.tier).toBeGreaterThanOrEqual(2);
        return famePoints(s, 'wine');
      };
      expect(prize(0)).toBe(0);
      expect(prize(1)).toBeGreaterThan(0);
    });

    it('an older save judges it once, by the vines worked when it is loaded', () => {
      const s = prepared(1);
      delete s.wineQuality;
      delete s.festival.paidWine;
      const loaded = deserialize(serialize(s));
      for (const b of loaded.buildings) if (b.kind === 'vineyard') b.built = { day: loaded.day };
      expect(unprepareFestival(loaded, 'stMartin', 'wine')).toBeNull();
      expect(wineQuality(loaded)).toBe(1);
    });
  });

  it('fame decays when the vintners stop', () => {
    const s = wineVillage(0);
    s.fame.wine = { points: 30, peak: 2, sold: 0, lastMade: s.day };
    for (let i = 0; i < 2 * YEAR_DAYS; i++) advanceDay(s);
    expect(famePoints(s, 'wine')).toBeLessThan(30);
    expect(fameLevel(s, 'wine')).toBeGreaterThanOrEqual(1);
  });
});
