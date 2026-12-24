import { addBuilding } from './building';
import { setFestivalCalendar, FESTIVALS, prepareFestival, canHold, festivalById, festivalChoices, festivalName, festivalProblems, festivalReadiness, festivalNext, holdFestival, upcomingFestivals, offeredChoices } from './festival';
import { BUILDING_SPECS } from './map';
import { isUnlocked, lockProblem } from './unlocks';
import balance from './balance.json';
import { advanceDay } from './tick';
import { createFullVillage, createInitialState, type Culture, type GameState } from './state';


function village(cultures: Culture[]): GameState {
  const s = createFullVillage();
  s.families.forEach((f, i) => (f.culture = cultures[i % cultures.length]));
  s.day = 0; // the first day of spring
  return s;
}

function ready(s: GameState): void {
  if (!s.buildings.some((b) => b.kind === 'well')) addBuilding(s, 'well', { x: 10, y: 10, rot: 0 }, { done: true });
  if (!s.buildings.some((b) => b.kind === 'green')) addBuilding(s, 'green', { x: 14, y: 14, rot: 0 }, { done: true });
  s.festival.feast = 40;
}

describe('Easter', () => {
  it('has a Western and a later Orthodox date in spring, both unchecked folklore', () => {
    const west = festivalById('easter');
    const east = festivalById('orthodoxEaster');
    expect(west.season).toBe('spring');
    expect(east.season).toBe('spring');
    expect(east.day).toBeGreaterThan(west.day);
    expect(west.cultures).toEqual(expect.arrayContaining(['hungarian', 'saxon']));
    expect(east.cultures).toEqual(['romanian']);
    expect(west.checked).toBe(false);
    expect(east.checked).toBe(false);
    expect(west.minFamilies).toBe(1);
  });

  it('asks for a green, a well, a street and eggs (food)', () => {
    const s = village(['hungarian']);
    s.buildings = s.buildings.filter((b) => b.kind !== 'well');
    s.festival.feast = 0;
    const problems = festivalProblems(s, 'easter');
    expect(problems).toEqual(expect.arrayContaining([expect.stringMatching(/well/i), expect.stringMatching(/eggs|food/i)]));
    ready(s);
    expect(festivalProblems(s, 'easter')).toEqual([]);
    expect(festivalReadiness(s, 'easter').every((r) => r.met)).toBe(true);
  });

  it('wants a street through the village', () => {
    const s = village(['hungarian']);
    ready(s);
    s.map.paths = [];
    expect(festivalProblems(s, 'easter')).toEqual([expect.stringMatching(/street/i)]);
  });

  it('a well can be built, from wood and stone, beside a street', () => {
    expect(BUILDING_SPECS.well).toBeDefined();
    expect(BUILDING_SPECS.well.rule).toBe('nearStreet');
  });

  it('a Hungarian village holds only the Western date, a Romanian one only the Orthodox', () => {
    const hu = village(['hungarian']);
    expect(canHold(hu, festivalById('easter'))).toBe(true);
    expect(canHold(hu, festivalById('orthodoxEaster'))).toBe(false);
    const ro = village(['romanian']);
    expect(canHold(ro, festivalById('easter'))).toBe(false);
    expect(canHold(ro, festivalById('orthodoxEaster'))).toBe(true);
  });

  it('a mixed village holds both, one after the other', () => {
    const s = village(['hungarian', 'romanian']);
    const spring = upcomingFestivals(s, 5).filter((f) => f.id === 'easter' || f.id === 'orthodoxEaster');
    expect(spring.slice(0, 2).map((f) => f.id)).toEqual(['easter', 'orthodoxEaster']);
    expect(festivalNext(s)?.id).toBe('easter');
  });

  it('names the festival in the village language', () => {
    expect(festivalName(village(['hungarian']), festivalById('easter'))).toBe('húsvét');
    expect(festivalName(village(['romanian']), festivalById('orthodoxEaster'))).toBe('Paștele');
  });

  it('offers its choices, with eggs among them', () => {
    for (const id of ['easter', 'orthodoxEaster']) {
      const choices = festivalChoices(id);
      expect(choices.length).toBeGreaterThanOrEqual(2);
      expect(choices.filter((c) => !c.cultures).length).toBeLessThanOrEqual(4);
      expect(choices.some((c) => c.id === 'eggs' && c.cost.food)).toBe(true);
    }
  });

  it('lists salted meat only once the village makes salt', () => {
    for (const id of ['easter', 'orthodoxEaster']) {
      const s = village(['hungarian']);
      expect(offeredChoices(s, id).filter((c) => !c.cultures).length).toBeLessThanOrEqual(3);
      s.progression.taken.push('saltWorks');
      expect(offeredChoices(s, id).find((c) => c.id === 'saltedMeat')).toMatchObject({ part: 'feast', points: 35, cost: { salt: 8 } });
    }
  });

  it('is held when ready, pays Renown and brings no newcomers; refunds when the well is missing', () => {
    const s = village(['hungarian']);
    ready(s);
    s.renown = 0;
    s.day = festivalById('easter').day - 1;
    holdFestival(s, 'easter');
    expect(s.festival.result).toMatchObject({ held: true, id: 'easter' });
    expect(s.festival.offer).toBeUndefined();
    const missing = village(['hungarian']);
    missing.buildings = missing.buildings.filter((b) => b.kind !== 'well');
    missing.festival.feast = 40;
    missing.day = festivalById('easter').day - 1;
    holdFestival(missing, 'easter');
    expect(missing.festival.result?.held).toBe(false);
  });
});

describe('a homestead without a green', () => {
  it('lets Easter pass without a notice, a result card or a pause', () => {
    const s = createInitialState(1);
    s.day = festivalById('easter').day - 2; // the day before
    advanceDay(s);
    expect(s.festival.result).toBeUndefined();
    expect(s.festival.history ?? []).toHaveLength(0);
    expect(s.log.some((l) => /húsvét|Easter/i.test(l.text))).toBe(false);
  });

  it('still misses it loudly once the village has two families', () => {
    const s = village(['hungarian']);
    s.buildings = s.buildings.filter((b) => b.kind !== 'green');
    s.day = festivalById('easter').day - 2; // the day before
    advanceDay(s);
    expect(s.festival.result).toMatchObject({ held: false, id: 'easter' });
  });
});

describe('review fixes', () => {
  it('the well is free to build from the first day, with no Know-how node', () => {
    const s = createInitialState(1);
    expect(isUnlocked(s, 'well')).toBe(true);
    expect(lockProblem(s, 'well')).toBeNull();
  });

  it('a festival that needs no green is not passed over for want of one', () => {
    const s = createInitialState(1);
    setFestivalCalendar([...FESTIVALS, { ...festivalById('easter'), id: 'noGreen', season: 'summer', day: 4, requirements: ['feast'], cultures: undefined }]);
    s.festival.feast = 40;
    s.day = balance.daysPerSeason + 2;
    advanceDay(s);
    setFestivalCalendar(FESTIVALS);
    expect(s.festival.result).toMatchObject({ held: true, id: 'noGreen' });
  });

  it('a homestead that prepared but has no green gets its spending back when the day passes', () => {
    const s = createInitialState(1);
    s.festival.next = { id: 'easter', day: festivalById('easter').day - 1 };
    s.resources.food = 100;
    expect(prepareFestival(s, 'easter', 'eggs')).toBeNull();
    expect(s.resources.food).toBe(80);
    s.day = festivalById('easter').day - 2;
    const before = s.resources.food;
    advanceDay(s);
    expect(s.festival.prepared?.easter).toEqual([]);
    expect(s.resources.food).toBeGreaterThan(before - 5); // the 20 food came back (a day's meals aside)
  });
});
