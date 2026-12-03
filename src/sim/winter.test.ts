import { applyCommand } from './commands';
import { dailyHeatingNeed, familyMood } from './winter';
import { workerOutputMultiplier } from './jobs';
import { createInitialState, type GameState } from './state';
import { advanceDay, dailyDelta } from './tick';

const WINTER = 90;

function inWinter(): GameState {
  const s = createInitialState();
  s.day = WINTER;
  return s;
}

const fam = (s: GameState, surname: string) => s.families.find((f) => f.surname === surname)!;
const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;

describe('heating', () => {
  it('every lived-in house burns 2 wood a day in winter, 0.5 in other seasons', () => {
    const s = createInitialState();
    expect(dailyHeatingNeed(s)).toBeCloseTo(2);
    s.day = WINTER;
    expect(dailyHeatingNeed(s)).toBeCloseTo(8);
  });

  it('is part of the daily wood change in the top bar', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    expect(dailyDelta(s).wood).toBeCloseTo(-8);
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
    expect(s.resources.wood).toBeCloseTo(112);
  });
});

describe('cold and hunger', () => {
  it('when wood runs out, some houses go cold', () => {
    const s = inWinter();
    for (const v of s.villagers) v.job = 'idle';
    s.resources.wood = 5;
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
    s.resources.wood = 2;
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
    expect(s.villagers).toHaveLength(14);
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
    const s = createInitialState();
    expect(familyMood(s, fam(s, 'Szántó')).mood).toBe('content');
  });

  it('is worried when nobody works in the family trade', () => {
    const s = createInitialState();
    for (const v of s.villagers) if (v.familyId === fam(s, 'Szántó').id) v.job = 'idle';
    const m = familyMood(s, fam(s, 'Szántó'));
    expect(m.mood).toBe('worried');
    expect(m.reasons).toContain('no work in their trade');
  });

  it('is worried when the house is too crowded', () => {
    const s = createInitialState();
    const f = fam(s, 'Ács');
    for (let i = 0; i < 3; i++) s.villagers.push({ id: 900 + i, familyId: f.id, name: 'X', age: 30, job: 'idle', skills: {} });
    expect(familyMood(s, f).reasons).toContain('crowded house');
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

describe('a first winter', () => {
  it('careless (no woodcutting, wood spent) is hard: a family ends up cold and thinking of leaving', () => {
    const s = createInitialState();
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: -1 });
    let worstHardship = 0;
    for (let d = 0; d < 120; d++) {
      advanceDay(s);
      for (const f of s.families) worstHardship = Math.max(worstHardship, f.hardshipDays);
    }
    expect(worstHardship).toBeGreaterThanOrEqual(5);
  });

  it('planned (an extra woodcutter before winter) is comfortable: nobody goes cold or hungry', () => {
    const s = createInitialState();
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    let anyHardship = false;
    for (let d = 0; d < 120; d++) {
      advanceDay(s);
      if (s.families.some((f) => f.cold || f.hungry)) anyHardship = true;
    }
    expect(anyHardship).toBe(false);
  });
});
