import balance from './balance.json';
import { addBuilding } from './building';
import { YEAR_DAYS } from './calendar';
import { blendCraft, craftToday, craftWord, storedCraft } from './craft';
import { famePoints } from './fame';
import { festivalChoices, festivalNext, prepareFestival, unprepareFestival } from './festival';
import { marketPrice, neighbourToday, openMarket, trade, tradeLeft } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const C = balance.craft;

/** A village whose adults are idle but for `n` bakers of `skill`, with bakeries built `age` days ago. */
function bakers(n: number, { skill = 0, age = 0 } = {}): GameState {
  const s = knownNeighbours(createFullVillage());
  s.day = C.ageYears * YEAR_DAYS + 1;
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, n).forEach((v) => {
    v.job = 'baker';
    v.skills = { baker: skill };
  });
  for (let i = 0; i * 2 < n; i++) addBuilding(s, 'bakery', { x: 14 + i * 4, y: 10, rot: 0 }, { done: true }).built = { day: s.day - age };
  s.progression.taken.push('bakery');
  s.resources.food = 200;
  s.resources.wood = 200;
  s.products.flour = 100;
  return s;
}
const masters = () => bakers(4, { skill: balance.work.maxSkill, age: C.ageYears * YEAR_DAYS });

describe('the quality of a batch', () => {
  it('is 0 from one unskilled worker in a new workshop, and 1 from four masters in an old one', () => {
    expect(craftToday(bakers(1), 'baker').quality).toBe(0);
    expect(craftToday(masters(), 'baker').quality).toBeCloseTo(1);
  });

  it('counts skill for half, an old workshop for a fifth and workmates for the rest', () => {
    expect(craftToday(bakers(1, { skill: balance.work.maxSkill }), 'baker').quality).toBeCloseTo(C.skill);
    expect(craftToday(bakers(1, { age: C.ageYears * YEAR_DAYS }), 'baker').quality).toBeCloseTo(C.workshopAge);
    expect(craftToday(bakers(4), 'baker').quality).toBeCloseTo(C.mates);
  });

  it('counts a workshop with no build day as old', () => {
    const s = bakers(1);
    delete s.buildings.find((b) => b.kind === 'bakery')!.built;
    expect(craftToday(s, 'baker').quality).toBeCloseTo(C.workshopAge);
  });

  it('has a word', () => {
    expect([0, 0.24, 0.25, 0.5, 0.75, 1].map(craftWord)).toEqual(['ordinary', 'ordinary', 'good', 'fine', 'masterly', 'masterly']);
  });
});

describe('the quality of what is in store', () => {
  it('blends by amount, and a new batch sets it when less than 1 is left', () => {
    const s = bakers(1);
    s.products.bread = 3;
    s.craft = { bread: 0.2 };
    blendCraft(s, 'bread', 1, 1);
    expect(storedCraft(s, 'bread')).toBeCloseTo(0.4);
    s.products.bread = 0.5;
    blendCraft(s, 'bread', 1, 1);
    expect(storedCraft(s, 'bread')).toBe(1);
  });

  it('is set by the day’s work, stays when the workers leave, and survives saving', () => {
    const s = masters();
    s.products.bread = 0;
    advanceDay(s);
    expect(storedCraft(s, 'bread')).toBeCloseTo(1, 1);
    const stored = storedCraft(s, 'bread');
    for (const v of s.villagers) v.job = 'idle';
    advanceDay(s);
    expect(storedCraft(s, 'bread')).toBe(stored);
    expect(storedCraft(deserialize(serialize(s))!, 'bread')).toBe(stored);
  });

  it('is ordinary in a save from before quality', () => {
    const s = bakers(1);
    delete s.craft;
    expect(storedCraft(deserialize(serialize(s))!, 'bread')).toBe(0);
  });

  it('earns up to twice the fame for a full batch', () => {
    const s = masters();
    advanceDay(s);
    expect(famePoints(s, 'bread')).toBeCloseTo(2 * balance.fame.batchPoints, 2);
  });
});

describe('quality at market', () => {
  const sellPrice = (s: GameState) => marketPrice(s, neighbourToday(s, 0), 'bread', 'sell');

  it('raises the selling price by up to 30%', () => {
    const s = bakers(1);
    s.products.bread = 10;
    openMarket(s);
    const ordinary = sellPrice(s);
    s.craft = { bread: 1 };
    expect(sellPrice(s)).toBeCloseTo(ordinary * (1 + C.priceBonus), 1);
  });

  it('never makes buying and selling back pay', () => {
    const s = bakers(1);
    s.products.bread = 0;
    s.craft = { bread: 1 };
    s.resources.coins = 1000;
    openMarket(s);
    const n = Math.min(10, tradeLeft(s, 0, 'bread', 'sell'));
    expect(trade(s, 0, 'bread', n)).toBeNull();
    expect(storedCraft(s, 'bread')).toBe(0); // bought into an empty store: ordinary
    s.craft = { bread: 1 }; // even if it were masterly
    s.market!.neighbours[0].traded = {};
    expect(trade(s, 0, 'bread', -n)).toBeNull();
    expect(s.resources.coins).toBeLessThanOrEqual(1000);
  });
});

describe('goods set aside for a festival', () => {
  it('come back with the quality they had', () => {
    const s = bakers(0);
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.progression.taken.push('dairy');
    s.day = 2 * balance.daysPerSeason + 5; // after harvest: St Martin's Day is next
    s.festival.next = festivalNext(s);
    s.products.cheese = 4;
    s.craft = { cheese: 1 };
    const id = s.festival.next!.id;
    const choice = festivalChoices(id).find((c) => 'cheese' in c.cost)!;
    expect(prepareFestival(s, id, choice.id)).toBeNull();
    delete s.craft.cheese; // as when ordinary cheese is bought meanwhile
    expect(unprepareFestival(s, id, choice.id)).toBeNull();
    expect(storedCraft(s, 'cheese')).toBeCloseTo(1);
  });
});

describe('working together', () => {
  it('gets four skilled bakers a better price per loaf than one as skilled alone', () => {
    const price = (n: number) => {
      const s = bakers(n, { skill: balance.work.maxSkill });
      blendCraft(s, 'bread', 1, craftToday(s, 'baker').quality);
      s.products.bread = 10;
      openMarket(s);
      return marketPrice(s, neighbourToday(s, 0), 'bread', 'sell');
    };
    expect(price(4)).toBeGreaterThan(price(1));
  });
});
