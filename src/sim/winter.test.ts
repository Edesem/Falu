import balance from './balance.json';
import { applyCommand } from './commands';
import { dailyHeatingNeed, familyMood, leave } from './winter';
import { workerOutputMultiplier } from './jobs';
import { createFullVillage, type GameState } from './state';
import { advanceDay, dailyDelta } from './tick';
import { startSeason } from './seasons';

const D = balance.daysPerSeason;
const WINTER = 3 * D;
const YEAR = 4 * D;

function inWinter(): GameState {
  const s = createFullVillage();
  s.day = WINTER;
  return s;
}

const fam = (s: GameState, surname: string) => s.families.find((f) => f.surname === surname)!;
const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;

describe('heating', () => {
  it('every lived-in house burns 5 wood a day in winter, 1 in other seasons', () => {
    const s = createFullVillage();
    expect(dailyHeatingNeed(s)).toBeCloseTo(4);
    s.day = WINTER;
    expect(dailyHeatingNeed(s)).toBeCloseTo(20);
  });

  it('is part of the daily wood change in the top bar', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    expect(dailyDelta(s).wood).toBeCloseTo(-20);
  });

  it('the daily food change in the top bar matches what a day really does', () => {
    const s = inWinter();
    const forecast = dailyDelta(s).food;
    const before = s.resources.food;
    advanceDay(s);
    expect(s.resources.food - before).toBeCloseTo(forecast, 6);
  });

  it('burns wood from the stores each day', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    advanceDay(s);
    expect(s.resources.wood).toBeCloseTo(100);
  });
});

describe('cold and hunger', () => {
  it('when wood runs out, some houses go cold', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.wood = 11;
    advanceDay(s);
    expect(s.families.filter((f) => f.cold)).toHaveLength(2);
    expect(s.resources.wood).toBeCloseTo(1);
  });

  it('when food runs out, families go hungry', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 0;
    advanceDay(s);
    expect(s.families.every((f) => f.hungry)).toBe(true);
  });

  it('cold or hungry villagers work at half speed', () => {
    const s = inWinter();
    const maria = person(s, 'Maria');
    const before = workerOutputMultiplier(s, maria);
    fam(s, 'Pădurariu').cold = true;
    expect(workerOutputMultiplier(s, maria)).toBeCloseTo(before / 2);
  });

  it('shortages are shared out: the family that has suffered longest is helped first', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    fam(s, 'Lakatos').hardshipDays = 3;
    s.resources.wood = 5; // enough for one house
    advanceDay(s);
    expect(fam(s, 'Lakatos').cold).toBe(false);
  });
});

describe('families thinking of leaving', () => {
  function freezeFor(s: GameState, days: number) {
    for (const v of s.villagers) v.job = 'idle';
    for (let i = 0; i < days; i++) {
      s.resources.wood = 0;
      advanceDay(s);
    }
  }

  it('after 5 cold days a family is thinking of leaving, and you are warned why', () => {
    const s = inWinter();
    freezeFor(s, 5);
    const f = fam(s, 'Szántó');
    expect(familyMood(s, f).mood).toBe('leaving');
    expect(familyMood(s, f).reasons).toContain('cold');
    expect(s.log.some((e) => e.text.includes('Szántó') && e.text.includes('thinking of leaving'))).toBe(true);
  });

  it('after 10 days the family leaves with all its members, and the house stands empty', () => {
    const s = inWinter();
    freezeFor(s, 10);
    const f = fam(s, 'Szántó');
    expect(f.leftOnDay).toBeDefined();
    expect(s.villagers.some((v) => v.familyId === f.id)).toBe(false);
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === f.id);
    expect(house).toBeUndefined();
    expect(s.log.some((e) => e.chronicle && e.text.includes('Szántó') && e.text.includes('left'))).toBe(true);
  });

  it('a family recovers when warm and fed again', () => {
    const s = inWinter();
    freezeFor(s, 6);
    s.resources.wood = 400;
    s.resources.food = 400;
    advanceDay(s);
    expect(fam(s, 'Szántó').hardshipDays).toBe(0);
    expect(familyMood(s, fam(s, 'Szántó')).mood).not.toBe('leaving');
  });

  it('in the cozy setting nobody leaves, shortages only slow things down', () => {
    const s = inWinter();
    s.settings.cozy = true;
    freezeFor(s, 15);
    expect(s.families.every((f) => f.leftOnDay === undefined)).toBe(true);
    expect(s.log.some((l) => /moved on|left the village/.test(l.text))).toBe(false);
    expect(s.families.every((f) => s.villagers.some((v) => v.familyId === f.id))).toBe(true);
  });

  it('in the cozy setting a family in hardship is worried, never leaving', () => {
    const s = inWinter();
    s.settings.cozy = true;
    freezeFor(s, 15);
    const moods = s.families.map((f) => familyMood(s, f).mood);
    expect(moods).not.toContain('leaving');
    expect(moods).toContain('worried');
  });

  it('turning cozy off mid-hardship still warns before anyone leaves', () => {
    const s = inWinter();
    s.settings.cozy = true;
    freezeFor(s, 15);
    s.settings.cozy = false;
    freezeFor(s, 1);
    expect(s.families.every((f) => f.leftOnDay === undefined)).toBe(true);
    expect(s.log.some((l) => /thinking of leaving/.test(l.text))).toBe(true);
  });
});

describe('family mood', () => {
  it('a warm, fed family working its own trade is content', () => {
    const s = createFullVillage();
    expect(familyMood(s, fam(s, 'Szántó')).mood).toBe('content');
  });

  it('is worried when nobody works in the family trade', () => {
    const s = createFullVillage();
    for (const v of s.villagers) if (v.familyId === fam(s, 'Szántó').id) v.job = 'idle';
    const m = familyMood(s, fam(s, 'Szántó'));
    expect(m.mood).toBe('worried');
    expect(m.reasons).toContain('no work in their trade');
  });

  it('is worried when the house is too crowded', () => {
    const s = createFullVillage();
    const f = fam(s, 'Ács');
    for (let i = 0; i < 3; i++) s.villagers.push({ id: 900 + i, familyId: f.id, name: 'X', age: 30, job: 'idle', skills: {} });
    expect(familyMood(s, f).reasons).toContain('crowded house');
  });
});

describe('family mood after a good festival', () => {
  const afterFestival = () => {
    const s = createFullVillage();
    s.festival.last = { day: s.day, score: 150 };
    return s;
  };

  it('does not hide a lack of work in the family trade', () => {
    const s = afterFestival();
    for (const v of s.villagers) if (v.familyId === fam(s, 'Szántó').id) v.job = 'idle';
    const m = familyMood(s, fam(s, 'Szántó'));
    expect(m.joys).toContain('enjoyed the festival');
    expect(m.mood).toBe('worried');
  });

  it('does not hide a crowded house', () => {
    const s = afterFestival();
    const f = fam(s, 'Ács');
    for (let i = 0; i < 3; i++) s.villagers.push({ id: 900 + i, familyId: f.id, name: 'X', age: 30, job: 'idle', skills: {} });
    expect(familyMood(s, f).reasons).toContain('crowded house');
    expect(familyMood(s, f).mood).toBe('worried');
  });

  it('does not hide a child’s refused wish (#41)', () => {
    const s = afterFestival();
    const f = fam(s, 'Szántó');
    f.grievanceUntilDay = s.day + 10;
    const m = familyMood(s, f);
    expect(m.joys).toContain('enjoyed the festival');
    expect(m.reasons).toContain('a child’s wish refused');
    expect(m.mood).toBe('worried');
  });

  it('lifts the worry of settling in', () => {
    const s = afterFestival();
    s.identity = 'saxon';
    s.day += 1;
    const f = fam(s, 'Szántó');
    f.culture = 'hungarian';
    f.joinedOnDay = s.day;
    const m = familyMood(s, f);
    expect(m.reasons).toEqual(['still settling in']);
    expect(m.mood).toBe('content');
  });
});

describe('spoilage', () => {
  it('0.3% of stored food spoils each day', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 400;
    advanceDay(s);
    expect(s.resources.food).toBeCloseTo((400 - 12.5) * 0.997);
  });
});

describe('season summary', () => {
  it('is prepared at the start of each season with food, wood and people', () => {
    const s = createFullVillage();
    for (let i = 0; i < D; i++) advanceDay(s);
    expect(s.summary).toBeDefined();
    expect(s.summary!.season).toBe('summer');
    expect(s.summary!.food).toBeCloseTo(s.resources.food);
    expect(s.summary!.people).toBe(s.villagers.length);
    expect(s.summary!.story).toMatch(/family/);
  });
});

describe('season story about departures', () => {
  function leaveBeforeSummary(withHouse: boolean) {
    const s = createFullVillage();
    const f = fam(s, 'Szántó');
    if (!withHouse) for (const b of s.buildings) if (b.familyId === f.id) b.familyId = undefined;
    s.day = WINTER - 5;
    leave(s, f);
    s.day = WINTER;
    startSeason(s);
    return s.summary!.story;
  }

  it('says the house stands empty when a family with a house leaves', () => {
    expect(leaveBeforeSummary(true)).toMatch(/Szántó.*house stands empty/);
  });

  it('does not mention an empty house when a houseless family moves on', () => {
    const story = leaveBeforeSummary(false);
    expect(story).not.toMatch(/house stands empty/);
    expect(story).toMatch(/Szántó.*moved on/);
  });
});

describe('a first winter', () => {
  function runYear(s: GameState) {
    for (let d = 0; d < YEAR; d++) {
      advanceDay(s);
      s.summary = undefined;
    }
  }

  it('careless (no woodcutting, wood spent) is hard: a family ends up cold and thinking of leaving', () => {
    const s = createFullVillage();
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: -1 });
    let worstHardship = 0;
    for (let d = 0; d < YEAR; d++) {
      advanceDay(s);
      s.summary = undefined;
      for (const f of s.families) worstHardship = Math.max(worstHardship, f.hardshipDays);
    }
    expect(worstHardship).toBeGreaterThanOrEqual(5);
  });

  it('planned (an extra woodcutter before winter) is comfortable: nobody goes cold or hungry', () => {
    const s = createFullVillage();
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    let anyHardship = false;
    for (let d = 0; d < YEAR; d++) {
      advanceDay(s);
      s.summary = undefined;
      if (s.families.some((f) => f.cold || f.hungry)) anyHardship = true;
    }
    expect(anyHardship).toBe(false);
    void runYear;
  });
});

describe('coming of age', () => {
  it('a child turning 15 usually takes up the family trade, or asks to do something else', () => {
    const s = createFullVillage(3);
    const know = new Map(s.families.map((f) => [f.id, f.tradeSkill])); // what they inherit: a family goes on learning after that
    for (let d = 0; d < D; d++) advanceDay(s); // both turn 15 with the first season
    for (const name of ['Márton', 'Sándor']) {
      const v = person(s, name);
      expect(v.age).toBeGreaterThanOrEqual(15);
      const wish = s.decisions.find((d) => d.type === 'comingOfAge' && d.villagerId === v.id);
      const f = s.families.find((x) => x.id === v.familyId)!;
      // Either they ask for something else, or they take up the trade and inherit the family know-how.
      if (!wish) expect(v.skills[f.trade[0]]).toBeGreaterThanOrEqual(know.get(f.id)! - 1e-9);
    }
  });

  it('letting them follow their wish changes their job; asking them to stay costs a little mood', () => {
    const s = createFullVillage();
    const marton = person(s, 'Márton');
    marton.age = 15;
    s.decisions.push({ id: 1, type: 'comingOfAge', villagerId: marton.id, wish: 'fisher' });
    applyCommand(s, { type: 'resolveDecision', decisionId: 1, accept: true });
    expect(marton.job).toBe('fisher');
    expect(s.decisions).toHaveLength(0);

    const sandor = person(s, 'Sándor');
    sandor.age = 15;
    s.decisions.push({ id: 2, type: 'comingOfAge', villagerId: sandor.id, wish: 'farmer' });
    applyCommand(s, { type: 'resolveDecision', decisionId: 2, accept: false });
    expect(['smith', 'musician']).toContain(sandor.job);
    expect(familyMood(s, fam(s, 'Lakatos')).reasons).toContain('a child’s wish refused');
  });
});

describe('a family leaving', () => {
  it('drops pending decisions for its members and keeps the others', () => {
    const s = createFullVillage();
    const leaver = s.villagers.find((v) => v.familyId === s.families[0].id)!;
    const stayer = s.villagers.find((v) => v.familyId !== s.families[0].id)!;
    s.decisions.push({ id: 1, type: 'comingOfAge', villagerId: leaver.id, wish: 'fisher' });
    s.decisions.push({ id: 2, type: 'comingOfAge', villagerId: stayer.id, wish: 'farmer' });
    leave(s, s.families[0]);
    expect(s.decisions.map((d) => d.id)).toEqual([2]);
  });
});

describe('the message when a family leaves', () => {
  it('names their trades in words', () => {
    const s = createFullVillage();
    s.families[0].trade = ['fisher', 'pondKeeper'];
    leave(s, s.families[0]);
    expect(s.log.at(-1)!.text).toContain('Their fisher and pond keeper know-how went with them.');
  });
});

describe('crowding counts every house', () => {
  it('a family with two houses is not crowded until both are full', () => {
    const s = createFullVillage();
    const f = fam(s, 'Szántó');
    s.buildings.push({ id: 998, kind: 'house', x: 0.5, y: 0.5, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true, familyId: f.id, house: { size: 'small', roof: 'thatch', porch: false, shutters: '#000' } });
    for (let i = 0; i < 3; i++) s.villagers.push({ id: 900 + i, familyId: f.id, name: 'Anna', age: 5, job: 'idle', skills: {} });
    expect(familyMood(s, f).reasons).not.toContain('crowded house');
  });
});
