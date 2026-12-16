import balance from './balance.json';
import { calendarOf } from './calendar';
import { exploredFraction } from './fog';
import { RESOURCES, createFullVillage } from './state';
import { dayFractionAt, GameStore, msAtDayFraction } from './store';
import { clockHour, fractionAt } from '../view/daylight';

const DAYS = balance.daysPerSeason;

describe('dev tools on the store', () => {
  it('skipDays pauses on a market day, like the clock does', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('fast');
    for (let i = 0; i < 80 && g.state.market?.day !== g.state.day; i++) g.skipDays(1);
    expect(g.state.market?.day).toBe(g.state.day);
    expect(g.speed).toBe('paused');
    expect(g.resumeSpeed).toBe('fast');
  });

  it('setDayFraction does not make the next frame reveal fog along the skipped stretch', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    const before = exploredFraction(g.state);
    g.setDayFraction(0.5);
    g.elapse(1);
    expect(exploredFraction(g.state)).toBe(before);
  });

  it('msAtDayFraction undoes dayFractionAt', () => {
    for (const f of [0, 0.3, 0.6, 0.85, 0.92, 0.99]) expect(dayFractionAt(msAtDayFraction(f))).toBeCloseTo(f);
  });

  it('setDayFraction puts the clock at that point of the day without advancing the day', () => {
    const g = new GameStore(createFullVillage());
    g.setDayFraction(0.5);
    expect(g.dayFraction).toBeCloseTo(0.5);
    expect(g.state.day).toBe(0);
    g.setDayFraction(0.1);
    expect(g.dayFraction).toBeCloseTo(0.1);
  });

  it('setDayFraction tells the screen', () => {
    const g = new GameStore(createFullVillage());
    const v = g.version;
    g.setDayFraction(0.4);
    expect(g.version).toBeGreaterThan(v);
  });

  it('skipDays runs whole days and restarts the day clock', () => {
    const g = new GameStore(createFullVillage());
    g.setDayFraction(0.5);
    g.skipDays(3);
    expect(g.state.day).toBe(3);
    expect(g.dayFraction).toBe(0);
  });

  it('skipDays leaves no season summary waiting', () => {
    const g = new GameStore(createFullVillage());
    g.skipDays(DAYS + 1);
    expect(g.state.summary).toBeUndefined();
  });

  it('skipToSeason runs to the first day of the next such season', () => {
    const g = new GameStore(createFullVillage());
    g.skipToSeason('autumn');
    expect(calendarOf(g.state.day)).toMatchObject({ season: 'autumn', dayOfSeason: 1 });
  });

  it('skipToSeason does nothing when it is already that season', () => {
    const g = new GameStore(createFullVillage());
    const season = calendarOf(g.state.day).season;
    g.skipToSeason(season);
    expect(g.state.day).toBe(0);
  });

  it('skipToSeason goes round to next year for an earlier season', () => {
    const g = new GameStore(createFullVillage());
    g.skipToSeason('autumn');
    g.skipToSeason('spring');
    expect(calendarOf(g.state.day)).toMatchObject({ season: 'spring', dayOfSeason: 1, year: 2 });
  });

  it('grantResources adds to every stock', () => {
    const g = new GameStore(createFullVillage());
    const before = { ...g.state.resources };
    g.grantResources(100);
    for (const r of RESOURCES) expect(g.state.resources[r]).toBe(before[r] + 100);
  });

  it('grantRenown adds Renown, logs it and notifies', () => {
    const g = new GameStore(createFullVillage());
    const v = g.version;
    g.grantRenown(25);
    expect(g.state.renown).toBe(25);
    expect(g.version).toBeGreaterThan(v);
  });

  it('revealMap lifts all the fog', () => {
    const g = new GameStore(createFullVillage());
    g.revealMap();
    expect(exploredFraction(g.state)).toBe(1);
  });
});

describe('fractionAt as the dev menu uses it', () => {
  it('inverts clockHour', () => {
    for (const h of [8, 12, 18.5, 22]) expect(clockHour(fractionAt(h, 'summer'), 'summer')).toBeCloseTo(h);
  });
});
