import balance from './balance.json';
import { calendarOf } from './calendar';
import { addBuilding } from './building';
import { eventById } from './events';
import { exploredFraction } from './fog';
import { villagerPosition } from './positions';
import { RESOURCES, createFullVillage } from './state';
import { dayFractionAt, GameStore, msAtDayFraction } from './store';
import { clockHour, fractionAt } from '../view/daylight';

const DAYS = balance.daysPerSeason;

describe('dev tools on the store', () => {
  it('skipDays pauses on a market day, like the clock does', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    for (let i = 0; i < 80 && g.state.market?.day !== g.state.day; i++) g.skipDays(1);
    expect(g.state.market?.day).toBe(g.state.day);
    expect(g.speed).toBe('paused');
  });

  it('skipDays writes in the chronicle that a card was left unanswered', () => {
    const g = new GameStore(createFullVillage());
    g.state.events.pending = { id: 'pedlar-seed', day: g.state.day };
    g.skipDays(1);
    expect(g.state.events.pending).toBeUndefined();
    const lines = g.state.log.filter((l) => l.chronicle && l.text.includes('left unanswered'));
    expect(lines.map((l) => l.text)).toEqual([`${eventById('pedlar-seed')!.title}: left unanswered.`]);
  });

  /** A paused or running game skipped onto a market day. */
  function atMarket(speed: 'paused' | 'normal') {
    const g = new GameStore(createFullVillage());
    g.setSpeed(speed);
    for (let i = 0; i < 80 && g.state.market?.day !== g.state.day; i++) g.skipDays(1);
    expect(g.state.market?.day).toBe(g.state.day);
    return g;
  }

  it('closing a market reached by skipping does not start a game that was paused', () => {
    const g = atMarket('paused');
    g.resume();
    expect(g.speed).toBe('paused');
  });

  it('closing a market reached by skipping carries on a game that was running', () => {
    const g = atMarket('normal');
    g.resume();
    expect(g.speed).toBe('normal');
  });

  it('once the player presses play, a skipped pause is forgotten', () => {
    const g = atMarket('paused');
    g.setSpeed('normal');
    g.setSpeed('paused');
    g.resume();
    expect(g.speed).toBe('normal');
  });

  it('a skip from an open window does not count as the player pausing', () => {
    const g = atMarket('normal');
    g.skipDays(1);
    g.resume();
    expect(g.speed).toBe('normal');
  });

  it('setDayFraction does not make the next frame reveal fog along the skipped stretch', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.setDayFraction(0.5);
    const before = exploredFraction(g.state); // whoever is at work where the jump lands is seen there
    g.elapse(1);
    expect(exploredFraction(g.state)).toBe(before);
  });

  it('finishBuilding completes a construction site at once and counts it as built', () => {
    const g = new GameStore(createFullVillage());
    const site = addBuilding(g.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    const built = g.state.built.storehouse ?? 0;
    const v = g.version;
    g.finishBuilding(site.id);
    expect(site.done).toBe(true);
    expect(site.progress).toBe(site.required);
    expect(site.cleared).toBeUndefined();
    expect(g.state.built.storehouse).toBe(built + 1);
    expect(g.version).toBeGreaterThan(v);
  });

  it('finishBuilding releases the villagers sent to build there', () => {
    const g = new GameStore(createFullVillage());
    const site = addBuilding(g.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    const who = g.state.villagers.find((x) => x.job !== 'idle')!;
    who.task = { type: 'build', buildingId: site.id, previousJob: who.job };
    g.finishBuilding(site.id);
    expect(who.task).toBeUndefined();
  });

  it('finishBuilding does not jump a builder who is still walking onto the site', () => {
    const g = new GameStore(createFullVillage());
    g.setDayFraction(0.3);
    const site = addBuilding(g.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    const who = g.state.villagers.find((x) => x.job !== 'idle')!;
    who.task = { type: 'build', buildingId: site.id, previousJob: who.job, lead: { x: 10, y: 10, day: g.state.day, at: g.state.dayClock } };
    const [x, y] = villagerPosition(g.state, who, g.state.dayClock);
    g.finishBuilding(site.id);
    expect(who.lead!.x).toBeCloseTo(x);
    expect(who.lead!.y).toBeCloseTo(y);
  });

  it('finishBuilding does not shift a builder who has not set out from the yard', () => {
    const g = new GameStore(createFullVillage());
    const site = addBuilding(g.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    const who = g.state.villagers.find((x) => x.job !== 'idle')!;
    who.task = { type: 'build', buildingId: site.id, previousJob: who.job };
    const [x, y] = villagerPosition(g.state, who, g.state.dayClock, true); // what the view draws
    g.finishBuilding(site.id);
    expect(who.lead!.x).toBeCloseTo(x);
    expect(who.lead!.y).toBeCloseTo(y);
  });

  it('finishBuilding leaves a finished building and an unknown id alone', () => {
    const g = new GameStore(createFullVillage());
    const done = addBuilding(g.state, 'storehouse', { x: 40, y: 40, rot: 0 }, { done: true });
    const built = g.state.built.storehouse ?? 0;
    const v = g.version;
    g.finishBuilding(done.id);
    g.finishBuilding(-1);
    expect(g.state.built.storehouse ?? 0).toBe(built);
    expect(g.version).toBe(v);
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

  it('grantProducts adds to each learned product, and to no other', () => {
    const g = new GameStore(createFullVillage());
    g.state.progression.taken.push('bakery', 'saltWorks');
    const v = g.version;
    g.grantProducts(20);
    expect(g.state.products.bread).toBe(20);
    expect(g.state.products.salt).toBe(20);
    expect(g.state.products.cheese).toBeUndefined();
    expect(g.version).toBeGreaterThan(v);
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
