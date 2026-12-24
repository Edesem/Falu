import balance from './balance.json';
import { addBuilding } from './building';
import { addHouseOnNewPlot } from './testing/testPose';
import { applyCommand } from './commands';
import { FESTIVALS, festivalProblems, festivalScore, festivalTier, generateCandidate, holdFestival, setFestivalCalendar } from './festival';
import { createFullVillage, type GameState } from './state';
import { startSeason } from './seasons';
import { advanceDay } from './tick';
import { familyMood } from './winter';

const D = balance.daysPerSeason;
/** The harvest festival alone: these tests were written before the calendar grew. */
const HARVEST_ONLY = FESTIVALS.filter((d) => d.id === 'harvest');
beforeEach(() => setFestivalCalendar(HARVEST_ONLY));
afterEach(() => setFestivalCalendar(FESTIVALS));

const W = balance.newcomerWaitDays;
const END_OF_SUMMER = 2 * D - 1;

function withGreen(s: GameState): GameState {
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  return s;
}

function runTo(s: GameState, day: number) {
  while (s.day < day) {
    advanceDay(s);
    s.summary = undefined;
  }
}

describe('festival needs', () => {
  it('a village green, a musician and feast food', () => {
    const s = createFullVillage();
    for (const v of s.villagers) if (v.job === 'musician') v.job = 'idle';
    expect(festivalProblems(s)).toEqual(['Build a village green', 'Assign at least one musician', 'Set food aside for the feast']);
    withGreen(s);
    applyCommand(s, { type: 'changeJobCount', job: 'musician', delta: 1 });
    applyCommand(s, { type: 'setFeast', amount: 50 });
    expect(festivalProblems(s)).toEqual([]);
  });

  it('the feast cannot be more than the food in store', () => {
    const s = createFullVillage();
    applyCommand(s, { type: 'setFeast', amount: 9999 });
    expect(s.festival.feast).toBe(300);
  });
});

describe('festival score', () => {
  it('is feast food (a quarter more with a Roma musician) + 20 per musician (35 for Roma) + 5 per lived-in house', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 40;
    // Rozália Lakatos (Roma) is the only musician; 4 lived-in houses.
    expect(festivalScore(s).total).toBe(50 + 35 + 20);
    s.villagers.find((v) => v.name === 'Maria')!.job = 'musician';
    expect(festivalScore(s).total).toBe(50 + 35 + 20 + 20);
  });
});

describe('festival Renown', () => {
  it('tiers the score', () => {
    const F = balance.festival;
    expect([0, F.poorBelow - 1, F.poorBelow, F.oneFamily, F.twoFamilies].map(festivalTier)).toEqual([0, 0, 1, 2, 3]);
  });

  it('pays Renown by score tier when held', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    holdFestival(s);
    expect(s.festival.result).toMatchObject({ held: true });
    expect(s.renown).toBe(balance.renown.festival * festivalTier(s.festival.result!.score));
    expect(s.renown).toBeGreaterThan(0);
  });

  it('a cancelled festival pays nothing', () => {
    const s = createFullVillage();
    holdFestival(s);
    expect(s.renown).toBe(0);
  });
});

describe('holding the festival at the end of summer', () => {
  it('is held when autumn begins, uses the feast and shows a result', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, END_OF_SUMMER);
    const before = s.resources.food;
    runTo(s, 2 * D);
    expect(s.festival.result).toMatchObject({ held: true, score: 130 }); // 60 food counts as 75 with the Roma musician
    expect(s.resources.food).toBeLessThan(before - 50);
    expect(s.festival.feast).toBe(0);
  });

  it('is not held without its needs, and the result says why', () => {
    const s = createFullVillage();
    runTo(s, 2 * D);
    expect(s.festival.result).toMatchObject({ held: false });
    expect(s.festival.result!.problems).toContain('Build a village green');
  });

  it('100+ brings an offer of 2 families to choose 1 from; 180+ offers 3 to choose 2', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    expect(s.festival.offer).toMatchObject({ picks: 1 });
    expect(s.festival.offer!.candidates).toHaveLength(2);

    const t = withGreen(createFullVillage());
    t.resources.food = 500;
    t.festival.feast = 140;
    runTo(t, 2 * D);
    expect(t.festival.offer).toMatchObject({ picks: 2 });
    expect(t.festival.offer!.candidates).toHaveLength(3);
  });

  it('a poor festival brings no newcomers', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 10;
    runTo(s, 2 * D);
    expect(s.festival.result!.held).toBe(true);
    expect(s.festival.offer).toBeUndefined();
  });

  it('a good festival makes families happy through autumn', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    const f = s.families[0];
    expect(familyMood(s, f).mood).toBe('content');
    expect(familyMood(s, f).joys).toContain('enjoyed the festival');
    f.grievanceUntilDay = s.day + 10; // a refused wish outlasts the festival's cheer (#41)
    expect(familyMood(s, f).mood).toBe('worried');
  });
});

describe('newcomer families', () => {
  it('have 4–5 people, Saxon families 2–3, and a surname not already in the village', () => {
    const s = createFullVillage();
    for (let i = 0; i < 30; i++) {
      const c = generateCandidate(s)!;
      const n = c.members.length;
      const [lo, hi] = c.culture === 'saxon' ? [2, 3] : [4, 5];
      expect(n).toBeGreaterThanOrEqual(lo);
      expect(n).toBeLessThanOrEqual(hi);
      expect(s.families.map((f) => f.surname)).not.toContain(c.surname);
    }
  });

  it('a good festival brings a family you choose, into an empty house', () => {
    const s = withGreen(createFullVillage());
    addHouseOnNewPlot(s);
    s.festival.feast = 60;
    runTo(s, 2 * D);
    const pick = s.festival.offer!.candidates[1];
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [1] })).toBeNull();
    const fam = s.families.find((f) => f.surname === pick.surname)!;
    expect(fam).toBeDefined();
    expect(s.villagers.filter((v) => v.familyId === fam.id)).toHaveLength(pick.members.length);
    expect(s.buildings.find((b) => b.kind === 'house' && b.familyId === fam.id)).toBeDefined();
    expect(s.festival.offer).toBeUndefined();
  });

  it('choosing none is allowed', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    const n = s.families.length;
    applyCommand(s, { type: 'chooseNewcomers', picks: [] });
    expect(s.families).toHaveLength(n);
  });

  it('cannot choose more families than the festival allows', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [0, 1] })).toMatch(/only/);
  });

  it('the same family cannot be welcomed twice', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    s.festival.offer!.picks = 2;
    const n = s.families.length;
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [0, 0] })).toMatch(/twice/);
    expect(s.families).toHaveLength(n);
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [7] })).toMatch(/no such/i);
  });

  it('each family offered has its own colour, unlike any family already here', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 80;
    runTo(s, 2 * D);
    const offered = s.festival.offer!.candidates.map((c) => c.color);
    expect(offered.length).toBeGreaterThan(1);
    const all = [...s.families.map((f) => f.color), ...offered];
    expect(new Set(all).size).toBe(all.length);
  });

  it('in the cozy setting a family waiting for a house never gives up', () => {
    const s = withGreen(createFullVillage());
    s.settings.cozy = true;
    s.festival.feast = 60;
    runTo(s, 2 * D);
    applyCommand(s, { type: 'chooseNewcomers', picks: [0] });
    const fam = s.families[s.families.length - 1];
    runTo(s, 4 * D);
    expect(fam.leftOnDay).toBeUndefined();
  });

  it('without a house they wait, move in when one is finished, or leave after a season', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    applyCommand(s, { type: 'chooseNewcomers', picks: [0] });
    const fam = s.families[s.families.length - 1];
    expect(fam.waitingSinceDay).toBe(2 * D);
    runTo(s, 2 * D + W - 1);
    expect(fam.leftOnDay).toBeUndefined();
    addHouseOnNewPlot(s);
    runTo(s, 2 * D + W);
    expect(fam.waitingSinceDay).toBeUndefined();
    expect(s.buildings.find((b) => b.familyId === fam.id)).toBeDefined();

    const t = withGreen(createFullVillage());
    t.festival.feast = 60;
    runTo(t, 2 * D);
    applyCommand(t, { type: 'chooseNewcomers', picks: [0] });
    const waiting = t.families[t.families.length - 1];
    runTo(t, 2 * D + W + 1);
    expect(waiting.leftOnDay).toBeDefined();
  });

  it('a newcomer family that gave up waiting is not said to leave an empty house', () => {
    const s = withGreen(createFullVillage());
    s.festival.feast = 60;
    runTo(s, 2 * D);
    applyCommand(s, { type: 'chooseNewcomers', picks: [0] });
    const waiting = s.families[s.families.length - 1];
    runTo(s, 2 * D + W + 1);
    expect(waiting.leftOnDay).toBeDefined();
    s.day = 4 * D;
    startSeason(s);
    expect(s.summary!.story).not.toMatch(/house stands empty/);
    expect(s.summary!.story).toMatch(/moved on/);
  });
});
