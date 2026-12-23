import balance from './balance.json';
import { addBuilding } from './building';
import { festivalExpectation, festivalNext, festivalReadiness, updateNextFestival, holdFestival, setFestivalCalendar, upcomingFestivals, FESTIVALS, type FestivalDef } from './festival';
import { advanceDay } from './tick';
import { checkGoals, eligibleTemplates, fillGoals, goalProgress, startGoal } from './goals';
import { createFullVillage, type GameState } from './state';

const D = balance.daysPerSeason;
const carol: FestivalDef = { id: 'carol', season: 'winter', day: 3, minFamilies: 1, requirements: [], score: { houses: 1 }, newcomers: [0, 0, 0, 0], names: { default: 'carolling' }, checked: false };

/** The harvest festival alone: these tests count on a calendar of one. */
const BASE = FESTIVALS.filter((d) => d.id === 'harvest');
beforeEach(() => setFestivalCalendar(BASE));
afterEach(() => setFestivalCalendar(FESTIVALS));

function village(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  return s;
}

describe('upcomingFestivals', () => {
  it('lists the festivals ahead, soonest first, with days left and names', () => {
    setFestivalCalendar([...BASE, carol]);
    const s = village();
    s.day = 2 * D; // start of autumn: harvest is day 1 of autumn
    const list = upcomingFestivals(s, 2);
    expect(list.map((f) => f.id)).toEqual(['carol', 'harvest']);
    expect(list[0].daysLeft).toBe(3 * D + 2 - s.day);
    expect(list[0].name).toBe('carolling');
    expect(list.every((f, i) => i === 0 || f.daysLeft >= list[i - 1].daysLeft)).toBe(true);
  });
});

describe('festivalReadiness', () => {
  it('marks each requirement as met or missing', () => {
    const s = village();
    s.villagers.forEach((v) => v.job === 'musician' && (v.job = 'idle'));
    s.festival.feast = 0;
    let r = festivalReadiness(s, 'harvest');
    expect(r.find((x) => /green/i.test(x.label))!.met).toBe(true);
    expect(r.find((x) => /musician/i.test(x.label))!.met).toBe(false);
    expect(r.find((x) => /feast/i.test(x.label))!.met).toBe(false);
    s.festival.feast = 30;
    s.villagers[0].job = 'musician';
    r = festivalReadiness(s, 'harvest');
    expect(r.every((x) => x.met)).toBe(true);
  });

  it('is empty for a festival with no requirements', () => {
    setFestivalCalendar([...BASE, carol]);
    expect(festivalReadiness(village(), 'carol')).toEqual([]);
  });
});

describe('festivalExpectation', () => {
  it('names the tier of the expected score and how far the next one is', () => {
    const s = village();
    s.festival.feast = 0;
    s.buildings.forEach((b) => (b.familyId = undefined));
    s.villagers.forEach((v) => v.job === 'musician' && (v.job = 'idle'));
    const low = festivalExpectation(s, 'harvest');
    expect(low.tierName).toBe('poor');
    expect(low.next!.name).toBe('good');
    expect(low.next!.at).toBe(balance.festival.poorBelow);
    expect(low.next!.missing).toBe(balance.festival.poorBelow - low.score.total);
    s.resources.food = 1000;
    s.festival.feast = 1000;
    const high = festivalExpectation(s, 'harvest');
    expect(high.tierName).toBe('legendary');
    expect(high.next).toBeUndefined();
  });
});

describe('result carries what was earned', () => {
  it('records the festival, the Renown and the days of joy', () => {
    const s = village();
    s.villagers[0].job = 'musician';
    s.festival.feast = 200;
    s.resources.food = 500;
    s.day = 2 * D;
    holdFestival(s, 'harvest');
    const r = s.festival.result!;
    expect(r.id).toBe('harvest');
    expect(r.renown).toBe(balance.renown.festival * r.tier!);
    expect(r.joyDays).toBeGreaterThanOrEqual(0);
  });
});

describe('festival goal a few days before', () => {
  function soon(): GameState {
    setFestivalCalendar([...BASE, carol]);
    const s = village();
    s.day = 3 * D + 2 - 4; // four days before carolling
    s.festival.next = { id: 'carol', day: 3 * D + 2 };
    s.goals.active = [];
    return s;
  }

  it('is offered only in the last days before a festival', () => {
    const s = soon();
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('festivalSoon');
    s.day -= 6;
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalSoon');
  });

  it('asks for a good score at that festival and completes when it is held', () => {
    const s = soon();
    const g = startGoal(s, 'festivalSoon');
    expect(g.festival).toBe('carol');
    expect(g.text).toMatch(/carolling/);
    expect(g.endsOn).toBe(3 * D + 3);
    s.day = 3 * D + 2;
    s.festival.history!.push({ id: 'harvest', day: s.day, held: true, score: 999 }); // another festival does not count
    checkGoals(s);
    expect(s.goals.completed).not.toContain('festivalSoon');
    s.festival.history!.push({ id: 'carol', day: s.day, held: true, score: g.target + 5 });
    checkGoals(s);
    expect(s.goals.completed).toContain('festivalSoon');
  });

  it('can be offered again for the next festival after it was completed', () => {
    const s = soon();
    s.goals.completed.push('festivalSoon');
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('festivalSoon');
  });

  it('after the festival is really held, is not offered again for that same festival', () => {
    const s = soon();
    setFestivalCalendar([...BASE, { ...carol, score: { houses: 100 } }]); // sure to be a good one
    startGoal(s, 'festivalSoon');
    const day = s.festival.next!.day;
    while (s.day <= day + 1) {
      advanceDay(s);
      if (!s.goals.completed.includes('festivalSoon')) continue;
      // Eligibility, not the strip: the random draw could pass the goal over and hide a repeat.
      if (eligibleTemplates(s).some((t) => t.id === 'festivalSoon')) expect(upcomingFestivals(s, 1)[0].day).not.toBe(day);
    }
    expect(s.goals.completed).toContain('festivalSoon');
  });

  it('is not offered when the village cannot hold that festival', () => {
    const s = soon();
    setFestivalCalendar([...BASE, { ...carol, minFamilies: 99 }]);
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalSoon');
    expect(goalProgress(s, { ...startGoal(s, 'festivalSoon') }).need).toBeGreaterThan(0);
    fillGoals(s);
  });
});

describe('festivals the village cannot hold', () => {
  const gated: FestivalDef = { ...carol, id: 'gated', season: 'winter', day: 1, cultures: ['saxon'] };

  it('are skipped by the next festival and the upcoming list', () => {
    setFestivalCalendar([...BASE, gated, carol]);
    const s = village();
    s.families.forEach((f) => (f.culture = 'hungarian'));
    s.day = 3 * D - 1;
    expect(upcomingFestivals(s, 1)[0].id).toBe('carol');
    expect(festivalNext(s)!.id).toBe('carol');
  });

  it('leave no next festival, rather than a crash, when the village can hold none', () => {
    const s = village();
    s.families.splice(1);
    s.day = 5;
    expect(festivalNext(s)).toBeUndefined();
    updateNextFestival(s);
    expect(s.festival.next).toBeUndefined();
  });
});
