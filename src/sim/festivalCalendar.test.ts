import balance from './balance.json';
import { festivalById, festivalNext, festivalProblems, festivalScore, festivalTiers, festivalTier, holdFestival, setFestivalCalendar, FESTIVALS, type FestivalDef } from './festival';
import { deserialize, serialize } from './save';
import { addBuilding } from './building';
import { createFullVillage, type GameState } from './state';
import { GameStore } from './store';
import { advanceDay } from './tick';

const D = balance.daysPerSeason;

/** A made-up festival, defined only in data: proves a second festival needs no code. */
const FIXTURE: FestivalDef = {
  id: 'fixture',
  season: 'summer',
  day: 5,
  minFamilies: 1,
  requirements: ['feast'],
  score: { feast: 1 },
  tiers: { poorBelow: 10, oneFamily: 50, twoFamilies: 90 },
  renown: 2,
  newcomers: [0, 0, 2, 2],
  names: { default: 'fixture fair', romanian: 'balul de probă' },
  checked: false,
};

function runTo(s: GameState, day: number) {
  while (s.day < day) {
    advanceDay(s);
    s.summary = undefined;
  }
}

/** The harvest festival alone: these tests count on a calendar of one. */
const BASE = FESTIVALS.filter((d) => d.id === 'harvest');
beforeEach(() => setFestivalCalendar(BASE));
afterEach(() => setFestivalCalendar(FESTIVALS));

describe('the festival calendar is data', () => {
  it('holds the harvest festival at the start of autumn, with the old scoring numbers', () => {
    const h = festivalById('harvest');
    expect(h).toMatchObject({ season: 'autumn', day: 1, minFamilies: balance.festival.minFamilies });
    expect(festivalTiers(h)).toEqual({ poorBelow: balance.festival.poorBelow, oneFamily: balance.festival.oneFamily, twoFamilies: balance.festival.twoFamilies });
    expect(festivalTier(100)).toBe(2);
  });

  it('runs a festival defined only in data, on its own day', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.festival.feast = 60;
    runTo(s, D + 3);
    s.goals.active = []; // no goal pays out on the same day
    s.renown = 0; // what goals earned on the way does not count
    expect(s.festival.history ?? []).toHaveLength(0);
    runTo(s, D + 4); // day 5 of summer, counting from 1
    expect(s.festival.history).toEqual([{ id: 'fixture', day: D + 4, held: true, score: 75 }]); // 60 food, a quarter more with the Roma musician
    expect(s.renown).toBe(2 * 2); // tier 2 at 75 points
    expect(s.festival.offer?.candidates).toHaveLength(2);
  });

  it('names a festival after the village culture, falling back to the default', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.festival.feast = 60;
    runTo(s, D + 4);
    expect(s.log.some((l) => l.text.includes('fixture fair'))).toBe(true);
  });

  it('checks only the requirements the festival lists', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    for (const v of s.villagers) if (v.job === 'musician') v.job = 'idle';
    s.festival.feast = 0;
    expect(festivalProblems(s, 'fixture')).toEqual(['Set food aside for the feast']);
    expect(festivalProblems(s)).toContain('Assign at least one musician');
  });

  it('a village of one family holds a small festival: no newcomers, tier capped at good', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.families = s.families.slice(0, 1);
    s.villagers = s.villagers.filter((v) => v.familyId === s.families[0].id);
    s.festival.feast = 200;
    s.resources.food = 500;
    holdFestival(s, 'fixture');
    expect(s.festival.offer).toBeUndefined();
    expect(s.festival.history?.at(-1)?.held).toBe(true);
  });

  it('skips a festival while the village has too few families, without a trace', () => {
    setFestivalCalendar([...BASE, { ...FIXTURE, minFamilies: 99 }]);
    const s = createFullVillage();
    s.festival.feast = 60;
    runTo(s, D + 6);
    expect(s.festival.history ?? []).toHaveLength(0);
    expect(s.festival.result).toBeUndefined();
  });
});

describe('next festival and history', () => {
  it('knows the next festival day, and moves on after holding it', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.day = 0;
    expect(festivalNext(s)).toEqual({ id: 'fixture', day: D + 4 });
    s.day = D + 4;
    expect(festivalNext(s)).toEqual({ id: 'harvest', day: 2 * D });
    s.day = 3 * D; // after the last festival of the year: the fixture of the next year
    expect(festivalNext(s)).toEqual({ id: 'fixture', day: 5 * D + 4 });
  });

  it('keeps the state in step as days pass', () => {
    const s = createFullVillage();
    runTo(s, 5);
    expect(s.festival.next).toEqual({ id: 'harvest', day: 2 * D });
  });

  it('records the harvest festival in the history, held or not', () => {
    const s = createFullVillage();
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.festival.feast = 80;
    s.day = 2 * D - 1;
    advanceDay(s);
    expect(s.festival.history).toHaveLength(1);
    expect(s.festival.history![0]).toMatchObject({ id: 'harvest', day: 2 * D, held: true });
    const t = createFullVillage();
    for (const v of t.villagers) if (v.job === 'musician') v.job = 'idle';
    holdFestival(t);
    expect(t.festival.history!.at(-1)).toMatchObject({ id: 'harvest', held: false, score: 0 });
  });

  it('migrates a save with a festival and no history', () => {
    const s = createFullVillage();
    s.festival.last = { day: 2 * D, score: 120 };
    s.day = 3 * D;
    const old = JSON.parse(serialize(s));
    delete old.state.festival.history;
    delete old.state.festival.next;
    const back = deserialize(JSON.stringify(old));
    expect(back.festival.history).toEqual([{ id: 'harvest', day: 2 * D, held: true, score: 120 }]);
    advanceDay(back);
    expect(back.festival.next).toEqual({ id: 'harvest', day: 6 * D });
  });
});

describe('the store pauses on a festival day', () => {
  it('stops the clock like a market day', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const store = new GameStore(createFullVillage());
    store.state.festival.feast = 60;
    store.state.day = D + 3;
    store.setSpeed('normal');
    store.elapse(1e9);
    expect(store.state.day).toBe(D + 4);
    expect(store.speed).toBe('paused');
  });
});

describe('review fixes', () => {
  it('a feast weighted above 1 still spends only the food set aside', () => {
    setFestivalCalendar([...BASE, { ...FIXTURE, score: { feast: 2 } }]);
    const s = createFullVillage();
    s.festival.feast = 50;
    const before = s.resources.food;
    holdFestival(s, 'fixture');
    expect(before - s.resources.food).toBe(50);
    expect(festivalScore({ ...s, festival: { ...s.festival, feast: 50 } }, 'fixture').total).toBe(125); // 50 food at weight 2, a quarter more with the Roma musician
  });

  it('a feast the score does not count is still spent', () => {
    setFestivalCalendar([...BASE, { ...FIXTURE, score: { houses: 1 }, requirements: [] }]);
    const s = createFullVillage();
    s.festival.feast = 50;
    const before = s.resources.food;
    holdFestival(s, 'fixture');
    expect(before - s.resources.food).toBe(50);
  });

  it('a non-harvest festival does not overwrite the harvest score used by goals and market', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.festival.last = { day: 5, score: 120 };
    s.festival.feast = 60;
    holdFestival(s, 'fixture');
    expect(s.festival.last).toEqual({ day: 5, score: 120 });
  });
});

describe('review round 2', () => {
  it('refuses a calendar with two festivals on the same date', () => {
    expect(() => setFestivalCalendar([...BASE, FIXTURE, { ...FIXTURE, id: 'twin' }])).toThrow(/same day/);
  });

  it('a failed festival does not wipe a result the player has not read', () => {
    setFestivalCalendar([...BASE, FIXTURE]);
    const s = createFullVillage();
    s.festival.result = { held: true, score: 120, problems: [], parts: { feast: 1, music: 1, houses: 1 } };
    s.festival.feast = 0;
    holdFestival(s, 'fixture');
    expect(s.festival.result.score).toBe(120);
    expect(s.festival.history!.at(-1)).toMatchObject({ id: 'fixture', held: false });
  });
});
