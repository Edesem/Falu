import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { answerEvent, triggerEvent } from './events';
import { fortuneOf, harvestNews, harvestOf, type Fortune } from './fortune';
import { marketPrice, neighbourToday, openMarket } from './market';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const D = balance.daysPerSeason;
const F = balance.regional.fortune;
const FIRST_AUTUMN = 2 * D;
const village = () => knownNeighbours(createFullVillage());

/** A day on which neighbour `i` has had that harvest. */
function dayOf(s: GameState, i: number, fortune: Fortune): number {
  for (let year = 0; year < 200; year++) {
    const day = FIRST_AUTUMN + year * YEAR_DAYS;
    if (fortuneOf(s, i, day) === fortune) return day;
  }
  throw new Error(`never ${fortune}`);
}

describe('harvests', () => {
  it('count from the first autumn, one a year', () => {
    expect([0, FIRST_AUTUMN - 1, FIRST_AUTUMN, FIRST_AUTUMN + YEAR_DAYS - 1, FIRST_AUTUMN + YEAR_DAYS].map(harvestOf)).toEqual([0, 0, 1, 1, 2]);
  });

  it('are plain before the first autumn, and hold from one autumn to the next', () => {
    const s = village();
    for (let i = 0; i < s.neighbours.length; i++) {
      for (let day = 0; day < FIRST_AUTUMN; day++) expect(fortuneOf(s, i, day)).toBe('plain');
      for (let year = 0; year < 5; year++) {
        const from = FIRST_AUTUMN + year * YEAR_DAYS;
        const first = fortuneOf(s, i, from);
        expect(fortuneOf(s, i, from + YEAR_DAYS - 1)).toBe(first);
      }
    }
  });

  it('are the same for the same seed, good and bad about a quarter of the time each', () => {
    const s = village();
    // A village of its own with the same seed: copying one each time is too slow for a busy machine.
    const twin = structuredClone(s);
    const count = { good: 0, bad: 0, plain: 0 };
    for (let n = 0; n < 200; n++) {
      s.neighbours[0].name = twin.neighbours[0].name = `Village ${n}`;
      for (let year = 0; year < 20; year++) {
        const day = FIRST_AUTUMN + year * YEAR_DAYS;
        const f = fortuneOf(s, 0, day);
        expect(fortuneOf(twin, 0, day)).toBe(f);
        count[f]++;
      }
    }
    expect(count.good / 4000).toBeCloseTo(F.good, 1);
    expect(count.bad / 4000).toBeCloseTo(F.bad, 1);
  });
});

describe('harvests at market', () => {
  it('make a hard year’s neighbour want food, and never have it to spare', () => {
    const s = village();
    for (let i = 0; i < s.neighbours.length; i++) {
      s.day = dayOf(s, i, 'bad');
      for (const specialty of ['food', 'wood'] as const) {
        s.neighbours[i].specialty = specialty;
        for (let k = 0; k < 40; k++) {
          openMarket(s);
          const today = s.market!.neighbours[i];
          expect(today.wants).toBe('food');
          expect(today.surplus).not.toBe('food');
        }
      }
    }
  });

  it('give a good year’s neighbour its own goods nearly always', () => {
    const s = village();
    s.day = dayOf(s, 0, 'good');
    let own = 0;
    for (let k = 0; k < 400; k++) {
      openMarket(s);
      const today = s.market!.neighbours[0];
      if (today.surplus === s.neighbours[0].specialty) own++;
      expect(today.wants).not.toBe(today.surplus);
    }
    expect(own / 400).toBeCloseTo(F.goodSpecialtyChance, 1);
  });

  it('cheapen a good year’s surplus, and pay more for food in a hard one', () => {
    const price = (fortune: Fortune, side: 'buy' | 'sell') => {
      const s = village();
      s.day = dayOf(s, 0, fortune);
      s.resources.food = 0;
      openMarket(s);
      const n = { ...neighbourToday(s, 0), surplus: side === 'buy' ? 'food' : '', wants: side === 'sell' ? 'food' : '' };
      return marketPrice(s, n, 'food', side);
    };
    expect(price('good', 'buy') / price('plain', 'buy')).toBeCloseTo(F.goodSurplusFactor / balance.market.surplusFactor, 1);
    expect(price('bad', 'sell') / price('plain', 'sell')).toBeCloseTo(F.badWantsFactor / balance.market.wantsFactor, 1);
  });

  it('draw from the village’s stream the same whatever the harvest', () => {
    const seedAfter = (day: number) => {
      const s = village();
      s.day = day;
      openMarket(s);
      return s.rngSeed;
    };
    const s = village();
    const days = (['good', 'bad', 'plain'] as const).map((f) => dayOf(s, 0, f));
    expect(new Set([...days, 0].map(seedAfter)).size).toBe(1);
  });
});

describe('harvests and the rest of the village', () => {
  it('leaves a market opened before harvests were recorded a plain one', () => {
    const s = village();
    s.day = dayOf(s, 0, 'bad');
    openMarket(s);
    delete s.market!.neighbours[0].fortune;
    expect(neighbourToday(s, 0).fortune).toBe('plain');
  });

  it('sends help with a poor harvest to one who had a bad year, never to one who had a good one', () => {
    for (let year = 0; year < 30; year++) {
      const s = village();
      s.day = FIRST_AUTUMN + year * YEAR_DAYS;
      const fortunes = s.neighbours.map((_, i) => fortuneOf(s, i));
      if (fortunes.every((f) => f === 'good')) continue;
      s.resources.food = 100;
      triggerEvent(s, 'poor-harvest');
      expect(answerEvent(s, 0)).toBeNull();
      const helped = fortunes[s.neighbours.findIndex((n) => n.name === s.helped![0].name)];
      expect(helped).toBe(fortunes.includes('bad') ? 'bad' : 'plain');
    }
  });
});

describe('harvest news', () => {
  it('names only the neighbours found, with the harvest each had', () => {
    const s = village();
    s.day = dayOf(s, 0, 'good');
    expect(harvestNews(s)).toContain(s.neighbours[0].name.replace(/^The /, 'the '));
    delete s.neighbours[0].foundOn;
    expect(harvestNews(s) ?? '').not.toContain(s.neighbours[0].name.replace(/^The /, 'the '));
  });

  it('reads as a sentence with only one kind of harvest, and keeps “the” small', () => {
    for (const [fortune, text] of [['good', 'a good harvest at the Saxon market town.'], ['bad', 'a bad harvest at the Saxon market town.']] as const) {
      const s = village();
      s.neighbours = [s.neighbours[2]];
      s.day = dayOf(s, 0, fortune);
      expect(harvestNews(s)).toBe(`Word from the neighbours: ${text}`);
    }
  });

  it('is nothing before the first autumn', () => {
    expect(harvestNews(village())).toBeUndefined();
  });

  it('is on the autumn season card', () => {
    const s = village();
    s.day = FIRST_AUTUMN - 1;
    s.neighbours.forEach((n, i) => (n.name = `Village ${i}`));
    for (let k = 0; fortuneOf(s, 0, FIRST_AUTUMN) === 'plain'; k++) s.neighbours[0].name = `Other ${k}`;
    const expected = harvestNews({ ...s, day: FIRST_AUTUMN });
    advanceDay(s);
    expect(expected).toBeDefined();
    expect(s.summary!.neighbours).toBe(expected);
  });
});
