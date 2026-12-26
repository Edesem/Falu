import festivals from './festivals.json';
import { applyCommand } from './commands';
import { welcomeFamily } from './festival';
import balance from './balance.json';
import { storageCap } from './building';
import { marketPrice, neighbourToday, tradeLeft, tradeValue } from './market';
import { createFullVillage, type Culture, type GameState } from './state';
import { advanceDay } from './tick';
import { knownNeighbours } from './testing/knownNeighbours';

const village = () => knownNeighbours(createFullVillage());
const KNOWN = village().neighbours.map((n) => ({ ...n, fair: n.culture === 'saxon' }));

/** The day the market opens (calendar days count from 1). */
const MARKET = balance.market.daysOfSeason[0] - 1;
const LIMIT = balance.market.limitPerGood;
const BUY_LIMIT = LIMIT * balance.market.buyLimitFactor;
const D = balance.daysPerSeason;

function runTo(s: GameState, day: number) {
  while (s.day < day) {
    advanceDay(s);
    s.summary = undefined;
  }
}

function addFamily(s: GameState, culture: Culture, surname: string, size: number) {
  welcomeFamily(s, {
    surname,
    culture,
    trade: ['farmer'],
    tradeSkill: 0.1,
    color: '#000',
    members: Array.from({ length: size }, (_, i) => ({ name: `M${i}`, age: 30 })),
  });
}

describe('market day', () => {
  it('opens twice a season, never on a festival', () => {
    const s = village();
    const open: number[] = [];
    for (let i = 1; i < D * 4; i++) {
      runTo(s, i);
      if (s.market?.open) open.push(s.day);
    }
    expect(balance.market.daysOfSeason).toHaveLength(2);
    expect(open).toEqual([0, 1, 2, 3].flatMap((n) => balance.market.daysOfSeason.map((d) => n * D + d - 1)));
    for (const f of festivals.festivals) expect(balance.market.daysOfSeason, f.id).not.toContain(f.day);
  });

  it('the second market of a season trades afresh', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.wood = 200;
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'wood', amount: -LIMIT })).toBeNull();
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'wood', amount: -1 })).toMatch(/no more/);
    runTo(s, balance.market.daysOfSeason[1] - 1);
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'wood', amount: -1 })).toBeNull();
  });

  it('opens first in the first half of the season', () => {
    const s = village();
    runTo(s, MARKET - 1);
    expect(s.market).toBeUndefined();
    runTo(s, MARKET);
    expect(s.market?.open).toBe(true);
  });

  it('closes when you are done', () => {
    const s = village();
    runTo(s, MARKET);
    applyCommand(s, { type: 'closeMarket' });
    expect(s.market?.open).toBe(false);
  });

  it('closes by itself when the day is over', () => {
    const s = village();
    runTo(s, MARKET + 1);
    expect(s.market?.open).toBe(false);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'wood', amount: -1 })).toMatch(/market/i);
  });
});

describe('prices', () => {
  const plain = { surplus: 'clay', wants: 'reed' } as const;

  it('start from the design table when trade is fair', () => {
    const s = village();
    const saxon = { ...KNOWN[2], ...plain };
    expect(marketPrice(s, saxon, 'food', 'buy')).toBeCloseTo(1);
    expect(marketPrice(s, saxon, 'food', 'sell')).toBeCloseTo(0.6);
    expect(marketPrice(s, saxon, 'wood', 'sell')).toBeCloseTo(0.8);
  });

  it('the Saxon market town pays 20% more for cloth', () => {
    const s = village();
    expect(marketPrice(s, { ...KNOWN[2], ...plain }, 'cloth', 'sell')).toBeCloseTo(7.2);
  });

  it('what a neighbour has too much of is cheaper; what it wants pays more', () => {
    const s = village();
    const n = { ...KNOWN[2], surplus: 'food', wants: 'wood' } as const;
    expect(marketPrice(s, n, 'food', 'buy')).toBeLessThan(1);
    expect(marketPrice(s, n, 'wood', 'sell')).toBeGreaterThan(0.8);
  });

  it('welcoming Romanian families improves prices with the Romanian neighbour', () => {
    const s = village();
    const romanian = { ...KNOWN[1], ...plain };
    const before = marketPrice(s, romanian, 'food', 'sell');
    const food = s.resources.food;
    addFamily(s, 'romanian', 'Pescaru', 5);
    addFamily(s, 'romanian', 'Olaru', 5);
    s.resources.food = food; // the food they bring would otherwise glut the store and lower the price
    expect(marketPrice(s, romanian, 'food', 'sell')).toBeGreaterThan(before);
  });

  it('a claimed identity gives ±15%: better with your own culture, worse with others', () => {
    const s = village();
    s.identity = 'hungarian';
    expect(marketPrice(s, { ...KNOWN[0], ...plain }, 'food', 'sell')).toBeCloseTo(0.6 * 1.15);
    expect(marketPrice(s, { ...KNOWN[1], ...plain }, 'food', 'sell')).toBeCloseTo(0.6 * 0.85);
    expect(marketPrice(s, { ...KNOWN[2], ...plain }, 'food', 'sell')).toBeCloseTo(0.6); // Saxon towns are fair
  });

  it('a Roma identity keeps trade fair with everyone', () => {
    const s = village();
    s.identity = 'roma';
    expect(marketPrice(s, { ...KNOWN[0], ...plain }, 'food', 'sell')).toBeCloseTo(0.6);
  });

  it('a good festival brings better prices at the next market day', () => {
    const s = village();
    const n = { ...KNOWN[2], ...plain };
    const before = marketPrice(s, n, 'food', 'sell');
    s.festival.last = { day: 2 * D, score: 150 };
    s.day = 2 * D + MARKET;
    expect(marketPrice(s, n, 'food', 'sell')).toBeGreaterThan(before);
  });
});

describe('trading', () => {
  it('selling gives coins and buying costs them', () => {
    const s = village();
    runTo(s, MARKET);
    const coins = s.resources.coins;
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'wood', amount: -10 })).toBeNull();
    expect(s.resources.wood).toBe(wood - 10);
    expect(s.resources.coins).toBeGreaterThan(coins);
    const c2 = s.resources.coins;
    expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'reed', amount: 10 })).toBeNull();
    expect(s.resources.coins).toBeLessThan(c2);
  });

  it('refuses without enough coins or goods, or when the market is closed', () => {
    const s = village();
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toMatch(/market/i);
    runTo(s, MARKET);
    s.resources.coins = 0;
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toMatch(/coins/);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'cloth', amount: -10 })).toMatch(/enough/);
  });

  it('refuses unknown neighbours and amounts that are not whole numbers', () => {
    const s = village();
    runTo(s, MARKET);
    const before = { ...s.resources };
    for (const neighbour of [-1, 3, 0.5]) {
      expect(applyCommand(s, { type: 'trade', neighbour, resource: 'wood', amount: -1 })).toMatch(/neighbour/i);
    }
    for (const amount of [NaN, 0, 1.5, Infinity]) {
      expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'wood', amount })).toMatch(/amount/i);
    }
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'coins' as never, amount: 1 })).toMatch(/cannot be traded/);
    expect(s.resources).toEqual(before);
  });
});

describe('trade limits', () => {
  it('each neighbour trades a limited amount of each good per market day, so prices cannot be farmed', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.coins = 1000;
    for (let i = 0; i < BUY_LIMIT / 10; i++) expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'reed', amount: 10 })).toBeNull();
    expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'reed', amount: 10 })).toMatch(/no more/);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'reed', amount: 10 })).toBeNull();
  });

  it('lets you buy more of a good than you can sell, each counted on its own', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.coins = 2000;
    s.resources.stone = 100;
    expect(balance.market.buyLimitFactor).toBeGreaterThan(1);
    expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'stone', amount: -LIMIT })).toBeNull();
    expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'stone', amount: BUY_LIMIT })).toBeNull();
    expect(tradeLeft(s, 1, 'stone', 'sell')).toBe(0);
    expect(tradeLeft(s, 1, 'stone', 'buy')).toBe(0);
    expect(tradeLeft(s, 0, 'stone', 'sell')).toBeGreaterThan(0);
  });
});

describe('selling lowers the price', () => {
  it('a neighbour pays less for a good the more of it you have already sold them today', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.food = 100;
    const before = marketPrice(s, neighbourToday(s, 0), 'food', 'sell');
    applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: -LIMIT });
    expect(marketPrice(s, neighbourToday(s, 0), 'food', 'sell')).toBeLessThan(before);
  });

  it('buying from a neighbour does not lower what they pay when you sell', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.coins = 500;
    s.resources.wood = 100; // well short of the full stores that lower a price by themselves
    const before = marketPrice(s, neighbourToday(s, 0), 'wood', 'sell');
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'wood', amount: LIMIT })).toBeNull();
    expect(marketPrice(s, neighbourToday(s, 0), 'wood', 'sell')).toBe(before);
  });

  it('other goods and other neighbours are unaffected', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.food = 100;
    const woodBefore = marketPrice(s, neighbourToday(s, 0), 'wood', 'sell');
    const otherBefore = marketPrice(s, neighbourToday(s, 1), 'food', 'sell');
    applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: -LIMIT });
    expect(marketPrice(s, neighbourToday(s, 0), 'wood', 'sell')).toBe(woodBefore);
    expect(marketPrice(s, neighbourToday(s, 1), 'food', 'sell')).toBe(otherBefore);
  });

  it('one big sale pays no less than the same goods sold in lots, and a big sale earns less than the opening price', () => {
    const s = village();
    runTo(s, MARKET);
    const n = neighbourToday(s, 0);
    const lots = [0, 1].reduce((sum, k) => sum + tradeValue(s, { ...n, sold: { clay: 10 * k } }, 'clay', 'sell', 10), 0);
    expect(lots).toBeLessThanOrEqual(tradeValue(s, n, 'clay', 'sell', LIMIT));
    expect(tradeValue(s, n, 'clay', 'sell', LIMIT)).toBeLessThan(Math.floor(LIMIT * marketPrice(s, n, 'clay', 'sell')));
  });
});

describe('trade totals', () => {
  it('settle in whole coins, matching what the market shows', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.coins = 500;
    for (let i = 0; i < KNOWN.length; i++) {
      const n = neighbourToday(s, i);
      expect(Number.isInteger(tradeValue(s, n, 'wood', 'buy', 10))).toBe(true);
      expect(Number.isInteger(tradeValue(s, n, 'wood', 'sell', 10))).toBe(true);
    }
    const n = neighbourToday(s, 0);
    const cost = tradeValue(s, n, 'clay', 'buy', 10);
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'clay', amount: 10 })).toBeNull();
    expect(s.resources.coins).toBe(coins - cost);
    const gain = tradeValue(s, n, 'clay', 'sell', 10);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'clay', amount: -10 })).toBeNull();
    expect(s.resources.coins).toBe(coins - cost + gain);
  });

  it('never pays more for splitting a trade into single units', () => {
    const s = village();
    runTo(s, MARKET);
    for (let i = 0; i < KNOWN.length; i++) {
      const n = neighbourToday(s, i);
      for (const g of ['food', 'wood', 'reed', 'clay', 'cloth'] as const) {
        // Sold one at a time, each unit is priced after the ones already sold.
        const singles = Array.from({ length: 10 }, (_, k) => tradeValue(s, { ...n, sold: { [g]: k } }, g, 'sell', 1)).reduce((a, b) => a + b, 0);
        expect(singles).toBeLessThanOrEqual(tradeValue(s, n, g, 'sell', 10));
        expect(10 * tradeValue(s, n, g, 'buy', 1)).toBeGreaterThanOrEqual(tradeValue(s, n, g, 'buy', 10));
      }
    }
  });

  it('tracks how much more of a good a neighbour will trade today', () => {
    const s = village();
    runTo(s, MARKET);
    s.resources.coins = 500;
    expect(tradeLeft(s, 1, 'food', 'sell')).toBe(LIMIT);
    expect(tradeLeft(s, 1, 'food', 'buy')).toBe(BUY_LIMIT);
    applyCommand(s, { type: 'trade', neighbour: 1, resource: 'food', amount: -10 });
    expect(tradeLeft(s, 1, 'food', 'sell')).toBe(LIMIT - 10);
    expect(tradeLeft(s, 1, 'food', 'buy')).toBe(BUY_LIMIT);
    applyCommand(s, { type: 'trade', neighbour: 1, resource: 'food', amount: 10 });
    expect(tradeLeft(s, 1, 'food', 'buy')).toBe(BUY_LIMIT - 10);
    expect(tradeLeft(s, 0, 'food', 'sell')).toBe(LIMIT);
  });
});

describe('stock-aware selling', () => {
  const saxon = () => ({ ...KNOWN[2], surplus: 'clay', wants: 'reed' }) as const;

  it('pays full price while the stores are below the threshold', () => {
    const s = village();
    s.resources.food = 0;
    expect(marketPrice(s, saxon(), 'food', 'sell')).toBeCloseTo(0.6);
  });

  it('pays less the closer the stock is to the storage cap, and never touches buying', () => {
    const s = village();
    const cap = storageCap(s);
    s.resources.food = cap * 0.9;
    const high = marketPrice(s, saxon(), 'food', 'sell');
    s.resources.food = cap;
    const full = marketPrice(s, saxon(), 'food', 'sell');
    expect(high).toBeLessThan(0.6);
    expect(full).toBeLessThan(high);
    expect(marketPrice(s, saxon(), 'food', 'buy')).toBeCloseTo(1);
  });

  it('prices each unit by the stock left, so splitting a sale never pays more', () => {
    const sell = (amounts: number[], food: number) => {
      const s = village();
      runTo(s, MARKET);
      s.resources.food = food;
      s.resources.coins = 0;
      for (const amount of amounts) expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'food', amount })).toBeNull();
      return s.resources.coins;
    };
    const cap = storageCap(village());
    const whole = sell([-20], cap);
    const split = sell(new Array(20).fill(-1), cap);
    expect(whole).toBeGreaterThan(0);
    expect(split).toBeLessThanOrEqual(whole);
    // Prices follow the stock: the same sale pays strictly less at full stores than at low stock.
    expect(sell([-20], cap)).toBeLessThan(sell([-20], cap * 0.3));
  });

  it('keeps sell prices finite when a balance edit sets glutStart to 1 or more', () => {
    const s = village();
    s.resources.food = storageCap(s);
    const saved = balance.market.glutStart;
    try {
      for (const glutStart of [1, 1.5]) {
        balance.market.glutStart = glutStart;
        expect(Number.isFinite(marketPrice(s, saxon(), 'food', 'sell'))).toBe(true);
      }
    } finally {
      balance.market.glutStart = saved;
    }
  });

  it('keeps its balance numbers in a range that gives a sane price', () => {
    expect(balance.market.glutStart).toBeGreaterThanOrEqual(0);
    expect(balance.market.glutStart).toBeLessThan(1);
    expect(balance.market.glutDrop).toBeGreaterThanOrEqual(0);
    expect(balance.market.glutDrop).toBeLessThanOrEqual(1);
  });
});

describe('selling back what you bought (#968)', () => {
  /** A Saxon village after a good festival, at market with the Saxon town (which likes embroidery): both bonuses at once. */
  function fair() {
    const s = village();
    runTo(s, MARKET);
    s.identity = 'saxon';
    s.progression.taken.push('embroidery');
    s.products = { embroidery: 0 };
    s.festival.last = { day: s.day, score: 150 };
    s.resources.coins = 1000;
    return s;
  }
  const deal = (s: GameState, amount: number) => expect(applyCommand(s, { type: 'trade', neighbour: 2, resource: 'embroidery', amount })).toBeNull();
  const sellPrice = (s: GameState) => marketPrice(s, neighbourToday(s, 2), 'embroidery', 'sell');
  const buyPrice = (s: GameState) => marketPrice(s, neighbourToday(s, 2), 'embroidery', 'buy');

  it('never pays more for it than the neighbour asks', () => {
    const s = fair();
    expect(sellPrice(s)).toBeGreaterThan(buyPrice(s)); // the village's own work keeps its full price
    deal(s, 10);
    expect(sellPrice(s)).toBeLessThanOrEqual(buyPrice(s));
    deal(s, -10);
    expect(s.resources.coins).toBeLessThanOrEqual(1000);
  });

  it('pays the full price for the village’s own goods first, and the capped one for the rest', () => {
    const s = fair();
    s.products.embroidery = 5;
    const full = sellPrice(s);
    deal(s, 10);
    expect(sellPrice(s)).toBe(full);
    deal(s, -5);
    expect(sellPrice(s)).toBeLessThanOrEqual(buyPrice(s));
  });

  it('still counts as bought at the next market day', () => {
    const s = fair();
    deal(s, 10);
    runTo(s, balance.market.daysOfSeason[1] - 1);
    s.festival.last = { day: s.day, score: 150 };
    expect(sellPrice(s)).toBeLessThanOrEqual(buyPrice(s));
  });

  it('forgets what was bought once it is gone from the stores, so what is made after counts as the village’s own', () => {
    const s = fair();
    deal(s, 10);
    s.products.embroidery = 0; // used up between the markets
    advanceDay(s);
    s.products.embroidery = 10; // and made again
    runTo(s, balance.market.daysOfSeason[1] - 1);
    expect(s.market!.bought?.embroidery ?? 0).toBe(0);
  });
});
