import { addBuilding } from './building';
import balance from './balance.json';
import { fonoWellAttended } from './fono';
import { createFullVillage, type GameState } from './state';
import { dailyHeatingNeed, familyMood, heatAndFeed, updateHardship } from './winter';

const WINTER = 3 * balance.daysPerSeason;
const JOY = 'warm evenings at the fonó';

function winterVillage(attendance: { evenings: number; attendance: number }, warm = true): GameState {
  const s = createFullVillage();
  s.day = WINTER + 10;
  addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  for (const v of s.villagers) v.job = 'idle';
  s.fono = { warm, evenings: attendance.evenings, attendance: attendance.attendance, youngAttendance: 0, metThere: [] };
  return s;
}

const GOOD = { evenings: 10, attendance: 10 * balance.fono.wellAttendedFrom };
const POOR = { evenings: 10, attendance: 10 };
const family = (s: GameState) => s.families[0];

describe('a well attended fonó', () => {
  it('is one that has had evenings this winter and drawn enough people on average', () => {
    expect(fonoWellAttended(winterVillage(GOOD))).toBe(true);
    expect(fonoWellAttended(winterVillage(POOR))).toBe(false);
    expect(fonoWellAttended(winterVillage({ evenings: 1, attendance: 20 }))).toBe(false); // too early to tell
    expect(fonoWellAttended(winterVillage(GOOD, false))).toBe(true); // the winter's record, even if cold today
    const summer = winterVillage(GOOD);
    summer.day = 40;
    expect(fonoWellAttended(summer)).toBe(false);
  });
});

describe('winter mood at the fonó', () => {
  it('a family with someone at a well attended, warm fonó enjoys the evenings', () => {
    const s = winterVillage(GOOD);
    expect(familyMood(s, family(s)).joys).toContain(JOY);
  });

  it('no joy when attendance is poor, the fonó is cold, or nobody from the family goes', () => {
    expect(familyMood(winterVillage(POOR), family(winterVillage(POOR))).joys).not.toContain(JOY);
    const cold = winterVillage(GOOD, false);
    expect(familyMood(cold, family(cold)).joys).not.toContain(JOY);
    const busy = winterVillage(GOOD);
    for (const v of busy.villagers.filter((x) => x.familyId === family(busy).id)) v.job = 'woodcutter';
    for (const v of busy.villagers.filter((x) => x.familyId === family(busy).id)) v.age = 5;
    expect(familyMood(busy, family(busy)).joys).not.toContain(JOY);
  });

  it('is a poorer fonó if the evenings it spent cold are counted', () => {
    const s = winterVillage({ evenings: 30, attendance: 3 * 10 }); // warm only 10 of 30 evenings
    expect(fonoWellAttended(s)).toBe(false);
  });

  it('does not change how much wood the houses and the fonó burn', () => {
    const good = winterVillage(GOOD);
    const poor = winterVillage(POOR);
    expect(dailyHeatingNeed(good)).toBeCloseTo(dailyHeatingNeed(poor));
  });
});

describe('cold worry with a well attended fonó', () => {
  const coldDays = (s: GameState, days: number, hungry = false) => {
    const f = family(s);
    f.cold = true;
    f.hungry = hungry;
    f.hardshipDays = 0;
    for (let i = 0; i < days; i++) {
      s.day = WINTER + 10 + i;
      f.cold = true;
      f.hungry = hungry;
      updateHardship(s);
    }
    return f.hardshipDays;
  };

  it('a cold family grows worried more slowly, but is still cold', () => {
    const lifted = coldDays(winterVillage(GOOD), 8);
    const plain = coldDays(winterVillage(POOR), 8);
    expect(plain).toBe(8);
    expect(lifted).toBeLessThan(plain);
    expect(lifted).toBeGreaterThan(0);
    const s = winterVillage(GOOD);
    coldDays(s, 3);
    expect(family(s).cold).toBe(true);
  });

  it('a family with nobody at the fonó, or outside winter, gets no relief', () => {
    const away = winterVillage(GOOD);
    for (const v of away.villagers.filter((x) => x.familyId === family(away).id)) Object.assign(v, { age: 5 });
    expect(coldDays(away, 8)).toBe(8);
    const spring = winterVillage(GOOD);
    const f = family(spring);
    f.hardshipDays = 0;
    for (let i = 0; i < 8; i++) {
      spring.day = 4 * balance.daysPerSeason + 10 + i;
      f.cold = true;
      updateHardship(spring);
    }
    expect(f.hardshipDays).toBe(8);
  });

  it('no relief while the fonó is cold today', () => {
    expect(coldDays(winterVillage(GOOD, false), 8)).toBe(8);
  });

  it('really happens in a day: one house goes cold on short wood while the fonó stays warm', () => {
    const s = winterVillage(GOOD, false);
    s.resources.wood = 3.5 * balance.heating.winter; // three houses heated, the fourth short, some wood left for the fonó
    heatAndFeed(s);
    expect(s.fono.warm).toBe(true);
    expect(s.families.filter((f) => f.cold)).toHaveLength(1);
    const cold = s.families.find((f) => f.cold)!;
    expect(familyMood(s, cold).joys).toContain(JOY);
  });

  it('a hungry family gets no relief', () => {
    expect(coldDays(winterVillage(GOOD), 8, true)).toBe(8);
  });
});
