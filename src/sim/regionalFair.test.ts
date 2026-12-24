import balance from './balance.json';
import { calendarOf, YEAR_DAYS } from './calendar';
import { applyCommand, type Command } from './commands';
import { busyToday, isLent, lendVillager } from './events';
import festivals from './festivals.json';
import { friendshipOf } from './friendship';
import { availableAmbitions, checkGoals } from './goals';
import { contestScore, DANCE, fairInfo, judgeFair, rivalScore } from './regionalFair';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { GameStore } from './store';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const F = balance.regional.fair;
const DAYS = balance.daysPerSeason;
const SUMMER_2 = YEAR_DAYS + DAYS;
const FAIR_2 = SUMMER_2 + F.day - 1;

/** A village in the summer of its second year, stocked, with a musician, young adults and a neighbour known. */
function village(day = SUMMER_2): GameState {
  const s = knownNeighbours(createFullVillage());
  s.day = day;
  s.resources = { ...s.resources, food: 2000, wood: 2000 };
  s.products = { ...s.products, cheese: 20 };
  const adults = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
  adults.forEach((v, i) => (v.age = i < 8 ? 25 : 45));
  adults[0].job = 'musician';
  s.events.days = [];
  return s;
}
const cmd = (s: GameState, c: Command) => applyCommand(s, c);
const enter = (s: GameState, contest: string) => cmd(s, { type: 'enterFair', contest });
const run = (s: GameState, days: number) => {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
    s.festival.result = undefined;
  }
};
const toFair = (s: GameState) => run(s, FAIR_2 - s.day);
const famous = (s: GameState) => (s.fame = { cheese: { points: 150, peak: 5, sold: 0, lastMade: s.day } });

describe('the fair day', () => {
  it('is no market day and no festival day', () => {
    const day = F.day;
    expect(balance.market.daysOfSeason).not.toContain(day);
    const all = (Array.isArray(festivals) ? festivals : Object.values(festivals).flat()) as { when?: unknown }[];
    const dates = JSON.stringify(all).match(/"season":"summer","day":\d+/g) ?? [];
    expect(dates.length).toBeGreaterThan(0);
    expect(dates).not.toContain(`"season":"summer","day":${day}`);
    expect(calendarOf(FAIR_2)).toMatchObject({ season: 'summer', year: 2, dayOfSeason: day });
  });

  it('comes once a year from year 2, with a neighbour known and competition on', () => {
    expect(fairInfo(village())).toMatchObject({ day: FAIR_2, year: 2 });
    expect(fairInfo(village(DAYS))).toBeUndefined();
    const off = village();
    off.settings.competition = 'off';
    expect(fairInfo(off)).toBeUndefined();
    const alone = village();
    alone.neighbours.forEach((n) => delete n.foundOn);
    expect(fairInfo(alone)).toBeUndefined();
  });

  it('is hosted by the neighbours in turn', () => {
    const hosts = [2, 3, 4, 5].map((year) => fairInfo(village((year - 1) * YEAR_DAYS + DAYS))!.host);
    expect(hosts).toEqual([0, 1, 2, 0]);
  });

  it('keeps the year’s host when another village is found', () => {
    for (const year of [2, 3, 4]) {
      const s = village((year - 1) * YEAR_DAYS + DAYS);
      delete s.neighbours[0].foundOn;
      delete s.neighbours[2].foundOn;
      const host = fairInfo(s)!.host;
      s.neighbours[0].foundOn = s.day;
      s.neighbours[2].foundOn = s.day;
      expect(fairInfo(s)!.host).toBe(host);
    }
  });
});

describe('entering', () => {
  it('takes entries in summer only, three at most, each once', () => {
    expect(enter(village(SUMMER_2 - 1), 'cheese')).toBe('Entries open in summer');
    expect(enter(village(FAIR_2), 'cheese')).toBe('The fair has begun');
    const s = village();
    s.products = { cheese: 5, wine: 5, bread: 5, salt: 5 };
    expect(enter(s, 'cheese')).toBeNull();
    expect(enter(s, 'cheese')).toBe('Already entered');
    expect(enter(s, 'wine')).toBeNull();
    expect(enter(s, DANCE)).toBeNull();
    expect(enter(s, 'bread')).toBe('Three contests at most');
    expect(cmd(s, { type: 'withdrawFair', contest: 'wine' })).toBeNull();
    expect(enter(s, 'bread')).toBeNull();
  });

  it('needs the stock, or the musician and dancers', () => {
    const s = village();
    s.products.cheese = F.sample - 1;
    expect(enter(s, 'cheese')).toMatch(/Needs 5/);
    expect(enter(s, 'grain')).toBe('There is no such contest');
    for (const v of s.villagers) v.age = 50;
    expect(enter(s, DANCE)).toMatch(/adults of 40 or under/);
    for (const v of s.villagers) if (v.job === 'musician') v.job = 'idle';
    expect(enter(s, DANCE)).toBe('Needs a musician');
  });

  it('takes a musician who gets home that morning', () => {
    const s = village();
    enter(s, DANCE);
    for (const v of s.villagers.filter((v) => v.job === 'musician')) lendVillager(s, v, FAIR_2 - s.day, true);
    toFair(s);
    expect(s.regional?.fair?.results.map((r) => r.contest)).toEqual([DANCE]);
  });

  it('drops an entry that can no longer be shown, and says so', () => {
    const s = village();
    enter(s, 'cheese');
    s.products.cheese = 0;
    toFair(s);
    expect(s.regional?.fair).toBeUndefined();
    expect(s.news.join(' ') + s.log.map((e) => e.text).join(' ')).toMatch(/cheese was not shown/i);
  });

  it('shows the product without using it up', () => {
    const s = village();
    enter(s, 'cheese');
    toFair(s);
    const twin = structuredClone(s);
    delete twin.regional!.fair;
    run(s, 1);
    run(twin, 1);
    expect(s.products.cheese).toBe(twin.products.cheese);
  });
});

describe('the scores', () => {
  it('rise with fame and skill', () => {
    const s = village();
    s.fame = {};
    const plain = contestScore(s, 'cheese');
    famous(s);
    expect(contestScore(s, 'cheese') - plain).toBe(5 * F.product.perFame);
  });

  it('never read a neighbour’s culture', () => {
    const s = village();
    const before = [DANCE, 'cheese'].map((c) => rivalScore(s, 0, c, 2));
    s.neighbours[0].culture = 'saxon';
    expect([DANCE, 'cheese'].map((c) => rivalScore(s, 0, c, 2))).toEqual(before);
  });
});

describe('the result', () => {
  it('waits as a card the next morning, and pays a win once', () => {
    const s = village();
    famous(s);
    s.neighbours.forEach((n) => Object.assign(n, { size: 'small', personality: 'quiet' }));
    enter(s, 'cheese');
    toFair(s);
    expect(s.regional?.card).toBeUndefined();
    const [renown, points, friendship] = [s.renown, s.fame!.cheese.points, friendshipOf(s.neighbours[1])];
    run(s, 1);
    expect(s.regional!.card!.results[0]).toMatchObject({ contest: 'cheese', place: 1, of: 4 });
    expect(s.renown - renown).toBeGreaterThanOrEqual(F.renown.win);
    expect(s.fame!.cheese.points).toBe(points + balance.fame.prizePoints);
    expect(friendshipOf(s.neighbours[1])).toBeGreaterThanOrEqual(friendship + F.friendship);
    expect(cmd(s, { type: 'dismissFair' })).toBeNull();
    const after = s.fame!.cheese.points;
    run(s, 2);
    expect(s.regional?.card).toBeUndefined();
    expect(s.fame!.cheese.points).toBe(after);
  });

  it('pays second place a little and last place nothing, taking nothing away', () => {
    for (const [place, renown] of [[2, F.renown.second], [4, 0]]) {
      const s = village(FAIR_2 + 1);
      famous(s);
      const before = { renown: s.renown, fame: s.fame!.cheese.points, products: { ...s.products }, resources: { ...s.resources } };
      s.regional = { fair: { day: FAIR_2, year: 2, host: 0, results: [{ contest: 'cheese', score: 50, place, of: 4, winner: 0, winnerScore: 60 }] } };
      judgeFair(s);
      expect(s.renown - before.renown).toBe(renown);
      expect(s.fame!.cheese.points).toBe(before.fame);
      expect(s.products).toEqual(before.products);
      expect(s.resources).toEqual(before.resources);
    }
  });

  it('brings joy and the ambition for a won dance', () => {
    const s = village(FAIR_2 + 1);
    s.regional = { fair: { day: FAIR_2, year: 2, host: 0, results: [{ contest: DANCE, score: 90, place: 1, of: 4, winner: -1, winnerScore: 90 }] } };
    judgeFair(s);
    expect(s.festival.joyUntilDay).toBe(s.day + F.danceJoyDays);
    checkGoals(s);
    expect(s.goals.ambitions.completed).toContain('danceWinner');
  });

  it('is not the dance ambition with competition off', () => {
    const s = village();
    const offered = () => availableAmbitions(s).some((a) => a.id === 'danceWinner');
    expect(offered()).toBe(true);
    s.settings.competition = 'off';
    expect(offered()).toBe(false);
  });

  it('sends the dancers away for the day, the musician still counting', () => {
    const s = village();
    const score = contestScore(s, DANCE);
    enter(s, DANCE);
    toFair(s);
    const away = s.villagers.filter((v) => isLent(s, v.id));
    expect(away).toHaveLength(F.dancers + 1);
    const luck = s.regional!.fair!.results[0].score - score;
    expect(Math.abs(luck)).toBeLessThanOrEqual(F.luck + 4); // a day's ageing and festivals may move it a little
    run(s, 1);
    expect(s.villagers.filter((v) => isLent(s, v.id))).toHaveLength(0);
    expect(away.find((v) => v.job === 'musician')).toBeDefined();
  });

  it('keeps events off the fair day and the card, and holds the clock', () => {
    const s = village();
    enter(s, 'cheese');
    toFair(s);
    expect(busyToday(s)).toBe(true);
    run(s, 2);
    expect(busyToday(s)).toBe(true);
    const store = new GameStore(s);
    expect(store.awaitingPlayer()).toBe(true);
    store.dispatch({ type: 'dismissFair' });
    expect(store.awaitingPlayer()).toBe(false);
  });

  it('does not hold up the days a dev skip runs through', () => {
    const s = village();
    enter(s, 'cheese');
    s.events.days = [FAIR_2 + 3]; // an event due after the card has come
    const store = new GameStore(s);
    store.skipDays(FAIR_2 - s.day + 5);
    expect(store.state.events.days).not.toContain(FAIR_2 + 3);
    expect(store.state.regional?.card).toBeDefined(); // still there to read
  });

  it('is forgotten when competition goes off', () => {
    const s = village();
    enter(s, 'cheese');
    toFair(s);
    cmd(s, { type: 'setCompetition', competition: 'off' });
    run(s, 1);
    expect(s.regional?.card).toBeUndefined();
    expect(s.regional?.entries).toBeUndefined();
  });

  it('survives a save on the fair day', () => {
    const s = village();
    enter(s, 'cheese');
    toFair(s);
    const loaded = deserialize(serialize(s));
    expect(loaded.regional).toEqual(s.regional);
    run(loaded, 1);
    expect(loaded.regional!.card).toBeDefined();
  });
});
