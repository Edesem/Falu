import balance from './balance.json';
import families from './families.json';
import { addBuilding } from './building';
import { festivalScore, generateCandidate, holdFestival } from './festival';
import { addFame, decayFame, fameLevel, famePoints, fameProgress, fameProducts, fameSellFactor, recordSale } from './fame';
import { ambitionProgress, availableAmbitions } from './goals';
import { marketPrice, neighbourToday, openMarket, trade } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState, type WorkJob } from './state';
import { advanceDay } from './tick';
import { knownNeighbours } from './testing/knownNeighbours';

const village = () => knownNeighbours(createFullVillage());
const KNOWN = village().neighbours.map((n) => ({ ...n, fair: n.culture === 'saxon' }));

const D = balance.daysPerSeason;
const YEAR = 4 * D;

/** A village with a done bakery (learned), a baker, and flour in the store. */
function bakery(bakers = 1): GameState {
  const s = village();
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, bakers).forEach((v) => {
    v.job = 'baker' as WorkJob;
    v.skills = {};
  });
  addBuilding(s, 'bakery', { x: 14, y: 10, rot: 0 }, { done: true });
  s.progression.taken.push('bakery');
  s.resources.food = 200;
  s.resources.wood = 200;
  s.products.flour = 100;
  return s;
}

/** A village that can hold a great harvest festival with bread on the table. */
function greatFestival(): GameState {
  const s = bakery();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge && v.job === 'idle');
  adults[0].job = 'musician' as WorkJob;
  adults[1].job = 'musician' as WorkJob;
  s.day = 3 * D;
  s.resources.food = 2000;
  s.festival.feast = 2000;
  s.products.bread = 20;
  return s;
}

describe('fame levels', () => {
  it('rise at 10, 25, 50, 90 and 150 points, to a top of 5', () => {
    const s = bakery();
    expect(fameLevel(s, 'bread')).toBe(0);
    for (const [pts, level] of [[9, 0], [1, 1], [14, 1], [1, 2], [24, 2], [1, 3], [39, 3], [1, 4], [59, 4], [1, 5], [500, 5]] as const) {
      addFame(s, 'bread', pts);
      expect(fameLevel(s, 'bread')).toBe(level);
    }
  });

  it('shows progress towards the next level', () => {
    const s = bakery();
    addFame(s, 'bread', 15);
    expect(fameProgress(s, 'bread')).toMatchObject({ level: 1, points: 15, from: 10, next: 25 });
    addFame(s, 'bread', 200);
    expect(fameProgress(s, 'bread')).toMatchObject({ level: 5, next: undefined });
  });

  it('only the finished goods can be famous, not intermediates', () => {
    const s = bakery();
    expect(fameProducts()).toEqual(expect.arrayContaining(['bread', 'embroidery', 'cheese']));
    expect(fameProducts()).not.toContain('flour');
    addFame(s, 'flour', 50);
    expect(famePoints(s, 'flour')).toBe(0);
  });

  it('writes a chronicle line each time a level rises', () => {
    const s = bakery();
    const before = s.log.length;
    addFame(s, 'bread', 10);
    expect(s.log.length).toBe(before + 1);
    expect(s.log[s.log.length - 1].text).toMatch(/bread/i);
    addFame(s, 'bread', 1); // no new level, no new line
    expect(s.log.length).toBe(before + 1);
    addFame(s, 'bread', 15); // two levels at once still tell one line
    expect(s.log.length).toBe(before + 2);
  });
});

describe('fame grows', () => {
  it('by a small share of a point for each day the workshop makes its full batch, so batches alone never make a village famous', () => {
    const s = bakery();
    s.buildings.find((b) => b.kind === 'bakery')!.built = { day: s.day }; // a new workshop, so ordinary work
    advanceDay(s);
    expect(famePoints(s, 'bread')).toBeCloseTo(balance.fame.batchPoints);
    advanceDay(s);
    expect(famePoints(s, 'bread')).toBeCloseTo(2 * balance.fame.batchPoints);
    expect(balance.fame.batchPoints * YEAR * 5).toBeLessThan(balance.fame.levels[4]);
  });

  it('not on a day the batch falls short', () => {
    const s = bakery();
    s.products.flour = 0;
    advanceDay(s);
    expect(famePoints(s, 'bread')).toBe(0);
  });

  it('not for units bought at the same market and sold on', () => {
    const s = bakery();
    s.resources.coins = 1000;
    s.products.bread = 0;
    openMarket(s);
    expect(trade(s, 0, 'bread', 8)).toBeNull(); // bought
    expect(trade(s, 1, 'bread', -8)).toBeNull(); // sold on
    expect(famePoints(s, 'bread')).toBe(0);
    s.products.bread = 5; // five made at home, sold on top
    expect(trade(s, 2, 'bread', -5)).toBeNull();
    expect(famePoints(s, 'bread')).toBe(1);
  });

  it('for units made at home sold after buying more, also when the sale is split across neighbours', () => {
    const s = bakery();
    s.resources.coins = 1000;
    s.products.bread = 5;
    openMarket(s);
    expect(trade(s, 0, 'bread', 5)).toBeNull(); // bought
    expect(trade(s, 1, 'bread', -3)).toBeNull();
    expect(trade(s, 2, 'bread', -2)).toBeNull(); // the five home-made loaves are gone
    expect(famePoints(s, 'bread')).toBe(1);
    expect(trade(s, 1, 'bread', -5)).toBeNull(); // only bought ones are left
    expect(famePoints(s, 'bread')).toBe(1);
  });

  it('a cheap good sold in bulk takes more units to the point', () => {
    const s = bakery();
    addFame(s, 'salt', 1);
    const before = famePoints(s, 'salt');
    recordSale(s, 'salt', 14);
    expect(famePoints(s, 'salt')).toBe(before);
    recordSale(s, 'salt', 1);
    expect(famePoints(s, 'salt')).toBe(before + 1);
    recordSale(s, 'bread', 5);
    expect(famePoints(s, 'bread')).toBe(1);
  });

  it('by a point for every 5 units sold at market, counting the rest towards the next', () => {
    const s = bakery();
    s.products.bread = 50;
    openMarket(s);
    expect(trade(s, 0, 'bread', -4)).toBeNull();
    expect(famePoints(s, 'bread')).toBe(0);
    expect(trade(s, 1, 'bread', -1)).toBeNull();
    expect(famePoints(s, 'bread')).toBe(1);
    expect(trade(s, 2, 'bread', -10)).toBeNull();
    expect(famePoints(s, 'bread')).toBe(3);
  });

  it('by 10 points when a great festival has the product on the table', () => {
    const s = greatFestival();
    holdFestival(s, 'harvest');
    expect(s.festival.result).toMatchObject({ held: true });
    expect(s.festival.result!.tier).toBeGreaterThanOrEqual(2);
    expect(famePoints(s, 'bread')).toBe(balance.fame.prizePoints);
  });

  it('not for a product that was not on the table', () => {
    const s = greatFestival();
    s.products.bread = 0;
    holdFestival(s, 'harvest');
    expect(famePoints(s, 'bread')).toBe(0);
  });
});

describe('fame decays', () => {
  it('not within the first year without output', () => {
    const s = bakery();
    s.products.flour = 0;
    addFame(s, 'bread', 60); // level 3
    for (let i = 0; i < YEAR - 1; i++) advanceDay(s);
    expect(famePoints(s, 'bread')).toBe(60);
  });

  it('by 5 points a season after a year with no output', () => {
    const s = bakery();
    s.products.flour = 0;
    addFame(s, 'bread', 150); // level 5
    s.day = 0;
    while (s.day < YEAR + D) advanceDay(s);
    expect(famePoints(s, 'bread')).toBe(145);
  });

  it('never below one level under the best the village reached', () => {
    const s = bakery();
    s.products.flour = 0;
    addFame(s, 'bread', 150); // peak 5: floor is level 4 (90)
    s.day = YEAR * 10;
    for (let i = 0; i < 20; i++) decayFame(s);
    expect(famePoints(s, 'bread')).toBe(90);
    expect(fameLevel(s, 'bread')).toBe(4);
  });

  it('fame won by a prize or a sale does not decay for a year after it was won', () => {
    const s = bakery();
    s.day = 100;
    addFame(s, 'bread', 30);
    s.day = 100 + YEAR;
    decayFame(s);
    expect(famePoints(s, 'bread')).toBe(30);
    s.day = 100 + YEAR + 1;
    decayFame(s);
    expect(famePoints(s, 'bread')).toBe(25);
  });

  it('fame won today restarts the year even if the product was last made long ago', () => {
    const s = bakery();
    s.day = 10;
    addFame(s, 'bread', 30);
    s.day = 10 + YEAR * 3;
    addFame(s, 'bread', 10); // a prize or a sale
    s.day += D;
    decayFame(s);
    expect(famePoints(s, 'bread')).toBe(40);
  });

  it('a product that is made again stops decaying', () => {
    const s = bakery();
    addFame(s, 'bread', 30);
    for (let i = 0; i < YEAR * 2; i++) {
      s.products.flour = 100;
      s.resources.wood = 200; // for the oven
      advanceDay(s);
      s.summary = undefined;
    }
    expect(famePoints(s, 'bread')).toBeGreaterThanOrEqual(30);
  });
});

describe('fame pays', () => {
  it('raises the sell price by 4% a level, and only for that product', () => {
    const s = bakery();
    openMarket(s);
    const n = neighbourToday(s, 0);
    const plain = marketPrice(s, n, 'bread', 'sell');
    const wood = marketPrice(s, n, 'wood', 'sell');
    addFame(s, 'bread', 25); // level 2
    expect(fameSellFactor(s, 'bread')).toBeCloseTo(1.08);
    expect(marketPrice(s, n, 'bread', 'sell')).toBeCloseTo(plain * 1.08, 1);
    expect(marketPrice(s, n, 'wood', 'sell')).toBe(wood);
    expect(marketPrice(s, n, 'bread', 'buy')).toBeGreaterThan(0);
    expect(KNOWN.length).toBeGreaterThan(0);
  });

  it('adds a festival point for each level when the product is on the table', () => {
    const s = bakery();
    s.products.bread = 20;
    s.festival.feast = 100;
    s.resources.food = 500;
    const base = festivalScore(s, 'harvest');
    addFame(s, 'bread', 50); // level 3
    const famous = festivalScore(s, 'harvest');
    expect(famous.fame).toBe(3);
    expect(famous.total).toBe(base.total + 3);
    s.festival.feast = 0; // bread is no longer on the table
    expect(festivalScore(s, 'harvest').fame).toBe(0);
  });

  it('draws one more newcomer family of that trade from level 2, and lets the village welcome one more', () => {
    const plain = greatFestival();
    holdFestival(plain, 'harvest');
    const famous = greatFestival();
    addFame(famous, 'bread', 25);
    holdFestival(famous, 'harvest');
    expect(plain.festival.offer).toBeDefined();
    expect(famous.festival.offer!.candidates.length).toBe(plain.festival.offer!.candidates.length + 1);
    expect(famous.festival.offer!.picks).toBe(plain.festival.offer!.picks + 1);
    expect(famous.festival.offer!.candidates.some((c) => c.trade.includes('baker' as WorkJob))).toBe(true);
  });

  it('tells the fame points in the festival result, so the breakdown adds up', () => {
    const s = greatFestival();
    addFame(s, 'bread', 50);
    holdFestival(s, 'harvest');
    expect(s.festival.result!.parts.fame).toBe(3);
  });

  it('draws no extra family at level 1', () => {
    const plain = greatFestival();
    holdFestival(plain, 'harvest');
    const s = greatFestival();
    addFame(s, 'bread', 10);
    holdFestival(s, 'harvest');
    expect(s.festival.offer!.candidates.length).toBe(plain.festival.offer!.candidates.length);
  });

  it('draws no extra family, and spends no randomness, when no family of that trade is left to draw', () => {
    const bakers = Object.values(families.surnames).flat().filter((x) => x.trade.includes('baker'));
    const held = (fame: number) => {
      const s = greatFestival();
      addFame(s, 'bread', fame);
      for (const { surname } of bakers) s.families.push({ ...s.families[0], id: 900 + s.families.length, surname });
      holdFestival(s, 'harvest');
      return s;
    };
    const plain = held(0);
    const famous = held(25);
    expect(famous.festival.offer!.candidates.length).toBe(plain.festival.offer!.candidates.length);
    expect(famous.festival.offer!.candidates.some((c) => c.trade.includes('baker' as WorkJob))).toBe(false);
    expect(famous.rngSeed).toBe(plain.rngSeed);
  });

  it('draws the extra family only for a level reached before the festival, not one its own prize wins', () => {
    const plain = greatFestival();
    holdFestival(plain, 'harvest');
    const s = greatFestival();
    addFame(s, 'bread', 20); // level 1; the prize lifts it to 2
    holdFestival(s, 'harvest');
    expect(fameLevel(s, 'bread')).toBe(2);
    expect(s.festival.offer!.candidates.length).toBe(plain.festival.offer!.candidates.length);
  });

  it('ordinary newcomers never come with a trade the village has no workshop for', () => {
    const s = village();
    for (let i = 0; i < 300; i++) {
      const c = generateCandidate(s, [])!;
      expect(c.trade.some((j) => ['baker', 'cheesemaker', 'embroiderer'].includes(j))).toBe(false);
    }
  });

  it('a generated candidate can be asked to have a famous trade', () => {
    const s = bakery();
    const c = generateCandidate(s, [], 'baker')!;
    expect(c.trade).toContain('baker');
  });
});

describe('the most famous product ambition', () => {
  it('is now offered, and is achieved at the top level', () => {
    const s = bakery();
    expect(availableAmbitions(s).some((a) => a.id === 'famousProduct')).toBe(true);
    expect(ambitionProgress(s, 'famousProduct').have).toBe(0);
    addFame(s, 'bread', 150);
    const p = ambitionProgress(s, 'famousProduct');
    expect(p.have).toBe(p.need);
    advanceDay(s);
    expect(s.goals.ambitions.completed).toContain('famousProduct');
  });
});

describe('saving', () => {
  it('keeps fame through a save, and an older save starts with none', () => {
    const s = bakery();
    addFame(s, 'bread', 30);
    expect(famePoints(deserialize(serialize(s)), 'bread')).toBe(30);
    const old = JSON.parse(serialize(s));
    delete old.state.fame;
    expect(fameLevel(deserialize(JSON.stringify(old)), 'bread')).toBe(0);
  });
});
