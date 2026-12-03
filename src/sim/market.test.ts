import { applyCommand } from './commands';
import { welcomeFamily } from './festival';
import { marketPrice, NEIGHBOURS, neighbourToday, tradeLeft, tradeValue } from './market';
import { createInitialState, type Culture, type GameState } from './state';
import { advanceDay } from './tick';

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

describe('neighbours', () => {
  it('are a Hungarian village, a Romanian village and a Saxon market town', () => {
    expect(NEIGHBOURS.map((n) => n.culture)).toEqual(['hungarian', 'romanian', 'saxon']);
  });
});

describe('market day', () => {
  it('opens once a season, in the middle of it', () => {
    const s = createInitialState();
    runTo(s, 14);
    expect(s.market).toBeUndefined();
    runTo(s, 15);
    expect(s.market?.open).toBe(true);
  });

  it('closes when you are done', () => {
    const s = createInitialState();
    runTo(s, 15);
    applyCommand(s, { type: 'closeMarket' });
    expect(s.market?.open).toBe(false);
  });

  it('closes by itself when the day is over', () => {
    const s = createInitialState();
    runTo(s, 16);
    expect(s.market?.open).toBe(false);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'wood', amount: -1 })).toMatch(/market/i);
  });
});

describe('prices', () => {
  const plain = { surplus: 'clay', wants: 'reed' } as const;

  it('start from the design table when trade is fair', () => {
    const s = createInitialState();
    const saxon = { ...NEIGHBOURS[2], ...plain };
    expect(marketPrice(s, saxon, 'food', 'buy')).toBeCloseTo(1);
    expect(marketPrice(s, saxon, 'food', 'sell')).toBeCloseTo(0.6);
    expect(marketPrice(s, saxon, 'wood', 'sell')).toBeCloseTo(0.8);
  });

  it('the Saxon market town pays 20% more for cloth', () => {
    const s = createInitialState();
    expect(marketPrice(s, { ...NEIGHBOURS[2], ...plain }, 'cloth', 'sell')).toBeCloseTo(7.2);
  });

  it('what a neighbour has too much of is cheaper; what it wants pays more', () => {
    const s = createInitialState();
    const n = { ...NEIGHBOURS[2], surplus: 'food', wants: 'wood' } as const;
    expect(marketPrice(s, n, 'food', 'buy')).toBeLessThan(1);
    expect(marketPrice(s, n, 'wood', 'sell')).toBeGreaterThan(0.8);
  });

  it('welcoming Romanian families improves prices with the Romanian neighbour', () => {
    const s = createInitialState();
    const romanian = { ...NEIGHBOURS[1], ...plain };
    const before = marketPrice(s, romanian, 'food', 'sell');
    addFamily(s, 'romanian', 'Pescaru', 5);
    addFamily(s, 'romanian', 'Olaru', 5);
    expect(marketPrice(s, romanian, 'food', 'sell')).toBeGreaterThan(before);
  });

  it('a claimed identity gives ±15%: better with your own culture, worse with others', () => {
    const s = createInitialState();
    s.identity = 'hungarian';
    expect(marketPrice(s, { ...NEIGHBOURS[0], ...plain }, 'food', 'sell')).toBeCloseTo(0.6 * 1.15);
    expect(marketPrice(s, { ...NEIGHBOURS[1], ...plain }, 'food', 'sell')).toBeCloseTo(0.6 * 0.85);
    expect(marketPrice(s, { ...NEIGHBOURS[2], ...plain }, 'food', 'sell')).toBeCloseTo(0.6); // Saxon towns are fair
  });

  it('a Roma identity keeps trade fair with everyone', () => {
    const s = createInitialState();
    s.identity = 'roma';
    expect(marketPrice(s, { ...NEIGHBOURS[0], ...plain }, 'food', 'sell')).toBeCloseTo(0.6);
  });

  it('a good festival brings better prices at the next market day', () => {
    const s = createInitialState();
    const n = { ...NEIGHBOURS[2], ...plain };
    const before = marketPrice(s, n, 'food', 'sell');
    s.festival.last = { day: 60, score: 150 };
    s.day = 75;
    expect(marketPrice(s, n, 'food', 'sell')).toBeGreaterThan(before);
  });
});

describe('trading', () => {
  it('selling gives coins and buying costs them', () => {
    const s = createInitialState();
    runTo(s, 15);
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
    const s = createInitialState();
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toMatch(/market/i);
    runTo(s, 15);
    s.resources.coins = 0;
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toMatch(/coins/);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'cloth', amount: -10 })).toMatch(/enough/);
  });

  it('refuses unknown neighbours and amounts that are not whole numbers', () => {
    const s = createInitialState();
    runTo(s, 15);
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
  it('each neighbour trades at most 40 of each good per market day, so prices cannot be farmed', () => {
    const s = createInitialState();
    runTo(s, 15);
    s.resources.coins = 1000;
    for (let i = 0; i < 4; i++) expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'reed', amount: 10 })).toBeNull();
    expect(applyCommand(s, { type: 'trade', neighbour: 1, resource: 'reed', amount: 10 })).toMatch(/no more/);
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'reed', amount: 10 })).toBeNull();
  });
});

describe('trade totals', () => {
  it('settle in whole coins, matching what the market shows', () => {
    const s = createInitialState();
    runTo(s, 15);
    s.resources.coins = 500;
    for (let i = 0; i < NEIGHBOURS.length; i++) {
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
    const s = createInitialState();
    runTo(s, 15);
    for (let i = 0; i < NEIGHBOURS.length; i++) {
      const n = neighbourToday(s, i);
      for (const g of ['food', 'wood', 'reed', 'clay', 'cloth'] as const) {
        expect(10 * tradeValue(s, n, g, 'sell', 1)).toBeLessThanOrEqual(tradeValue(s, n, g, 'sell', 10));
        expect(10 * tradeValue(s, n, g, 'buy', 1)).toBeGreaterThanOrEqual(tradeValue(s, n, g, 'buy', 10));
      }
    }
  });

  it('tracks how much more of a good a neighbour will trade today', () => {
    const s = createInitialState();
    runTo(s, 15);
    s.resources.coins = 500;
    expect(tradeLeft(s, 1, 'food')).toBe(40);
    applyCommand(s, { type: 'trade', neighbour: 1, resource: 'food', amount: -10 });
    expect(tradeLeft(s, 1, 'food')).toBe(30);
    expect(tradeLeft(s, 0, 'food')).toBe(40);
  });
});
