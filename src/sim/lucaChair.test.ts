import balance from './balance.json';
import { applyCommand } from './commands';
import { calendarOf, YEAR_DAYS } from './calendar';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay, dailyDelta, lucaChairStall } from './tick';
import { canBeginLucaChair, lucaChairOpen } from './lucaChair';
import { deserialize, serialize } from './save';

const D = balance.daysPerSeason;
const WINTER = 3 * D;
const L = balance.lucaChair;

/** A Hungarian village on St Lucy's day (the first day of winter), with wood and food to spare. */
function village(): GameState {
  const s = createFullVillage();
  s.families.forEach((f) => (f.culture = 'hungarian'));
  s.day = WINTER;
  s.resources.wood = 500;
  s.resources.food = 500;
  return s;
}

const grown = (s: GameState): Villager => s.villagers.find((v) => v.age >= balance.comingOfAgeYears)!;
const appoint = (s: GameState, v = grown(s)) => applyCommand(s, { type: 'setLucaChairWorker', villagerId: v.id });
const days = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) advanceDay(s);
};
const chairLines = (s: GameState) => s.log.filter((l) => l.text.includes("Luca's chair")).map((l) => l.text);

describe("Luca's chair", () => {
  it('has one piece for each day from St Lucy to the day before Christmas Eve', () => {
    expect(L.pieces).toBe(9);
    expect(L.needed).toBeLessThanOrEqual(L.pieces);
    expect(lucaChairOpen(village())).toBe(true);
    const s = village();
    s.day = WINTER + L.pieces;
    expect(calendarOf(s.day).dayOfSeason).toBe(10);
    expect(lucaChairOpen(s)).toBe(false);
  });

  it('takes one piece a day from the appointed villager, using wood, and they keep their job', () => {
    const s = village();
    const v = grown(s);
    v.job = 'woodcutter';
    const twin = structuredClone(s);
    expect(appoint(s, v)).toBeNull();
    advanceDay(s);
    advanceDay(twin);
    expect(s.lucaChair?.pieces).toBe(1);
    expect(s.villagers.find((x) => x.id === v.id)!.job).toBe('woodcutter');
    expect(twin.resources.wood - s.resources.wood).toBeCloseTo(L.woodPerDay);
    expect(twin.lucaChair).toBeUndefined();
  });

  it('counts the wood in the daily forecast', () => {
    const s = village();
    const before = dailyDelta(s).wood;
    appoint(s);
    expect(dailyDelta(s).wood).toBeCloseTo(before - L.woodPerDay);
    expect(s.lucaChair?.pieces).toBe(0);
  });

  it('adds no piece without wood, or while the villager is away', () => {
    const s = village();
    const v = grown(s);
    appoint(s, v);
    s.events.away.push({ villagerId: v.id, until: s.day + 5, job: v.job } as GameState['events']['away'][number]);
    advanceDay(s);
    expect(s.lucaChair?.pieces).toBe(0);
    s.events.away = [];
    s.resources.wood = 0;
    for (const x of s.villagers) x.job = 'idle';
    s.nodes = [];
    advanceDay(s);
    expect(s.lucaChair?.pieces).toBe(0);
  });

  it('is finished on Christmas Eve with enough pieces: renown and joy', () => {
    const s = village();
    appoint(s);
    const renown = s.renown;
    days(s, L.pieces);
    expect(s.lucaChair).toBeUndefined();
    expect(s.renown - renown).toBeGreaterThanOrEqual(L.renown);
    expect(s.festival.joyUntilDay).toBeGreaterThanOrEqual(s.day + L.joyDays);
    expect(chairLines(s).some((t) => t.includes('finished'))).toBe(true);
  });

  it('forgives a late start, but not too late', () => {
    for (const [late, done] of [[L.pieces - L.needed, true], [L.pieces - L.needed + 1, false]] as const) {
      const s = village();
      days(s, late);
      expect(appoint(s)).toBeNull();
      days(s, L.pieces - late);
      expect(s.lucaChair).toBeUndefined();
      expect(chairLines(s).some((t) => t.includes('was not finished'))).toBe(!done);
    }
  });

  it('can be handed to someone else, or put down, keeping its pieces', () => {
    const s = village();
    const [a, b] = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
    appoint(s, a);
    advanceDay(s);
    expect(applyCommand(s, { type: 'setLucaChairWorker', villagerId: null })).toBeNull();
    advanceDay(s);
    expect(s.lucaChair?.pieces).toBe(1);
    appoint(s, b);
    advanceDay(s);
    expect(s.lucaChair?.pieces).toBe(2);
  });

  it('is refused out of season, to a child, and in a village with no Hungarian family', () => {
    const s = village();
    const child = s.villagers[0];
    child.age = 8;
    expect(appoint(s, child)).toMatch(/child/i);
    s.day = 0;
    expect(appoint(s, grown(s))).toMatch(/first day of winter/);
    s.day = WINTER;
    s.families.forEach((f) => (f.culture = 'roma'));
    expect(canBeginLucaChair(s)).toBe(false);
    expect(appoint(s, grown(s))).toMatch(/Hungarian/);
  });

  it('stops, unrewarded, when the last Hungarian family has gone', () => {
    const s = village();
    appoint(s);
    days(s, L.needed);
    s.families.forEach((f) => (f.culture = 'roma'));
    const before = s.lucaChair!.pieces;
    const renown = s.renown;
    days(s, L.pieces - L.needed);
    expect(before).toBe(L.needed);
    expect(s.lucaChair).toBeUndefined();
    expect(s.renown).toBe(renown);
  });

  it('says so once when its maker has left the village', () => {
    const s = village();
    const v = grown(s);
    appoint(s, v);
    s.villagers = s.villagers.filter((x) => x.id !== v.id);
    days(s, 2);
    expect(s.lucaChair?.workerId).toBeUndefined();
    expect(chairLines(s).filter((t) => t.includes('no one'))).toHaveLength(1);
  });

  it('adds no piece while its maker camps away, and says why it stalls', () => {
    const s = village();
    const v = grown(s);
    appoint(s, v);
    expect(lucaChairStall(s)).toBeUndefined();
    v.task = { type: 'go' } as Villager['task'];
    expect(lucaChairStall(s)).toBe('sent');
    v.task = undefined;
    s.resources.wood = 0;
    for (const x of s.villagers) x.job = 'idle';
    s.nodes = [];
    expect(lucaChairStall(s)).toBe('wood');
  });

  it('judges a wood stall on the day as it will be played, not on the stock now', () => {
    const s = village();
    appoint(s);
    s.resources.wood = L.woodPerDay - 1;
    s.villagers.filter((v) => v.age >= balance.comingOfAgeYears).slice(1).forEach((v) => (v.job = 'woodcutter'));
    expect(dailyDelta(s).wood).toBeGreaterThan(0);
    expect(lucaChairStall(s)).toBeUndefined();
    advanceDay(s);
    expect(s.lucaChair?.pieces).toBe(1);
  });

  it('goes by tonight’s camps in the forecast, not by last night’s', () => {
    const s = village();
    const v = grown(s);
    appoint(s, v);
    v.camp = { x: 21, y: 16 };
    expect(lucaChairStall(s)).toBeUndefined();
    s.campsOn = s.day;
    v.tent = { x: 0, y: 0 };
    expect(lucaChairStall(s)).toBe('away');
  });

  it('says so once when the last Hungarian family leaves a begun chair', () => {
    const s = village();
    appoint(s);
    advanceDay(s);
    s.families.forEach((f) => (f.culture = 'roma'));
    days(s, 2);
    expect(s.lucaChair).toBeUndefined();
    expect(chairLines(s).filter((t) => t.includes('set aside'))).toHaveLength(1);
  });

  it('says it was not finished when its maker never added a piece (#940)', () => {
    const s = village();
    appoint(s);
    s.resources.wood = 0;
    for (const x of s.villagers) x.job = 'idle';
    s.nodes = [];
    days(s, L.pieces);
    expect(chairLines(s).filter((t) => t.includes('was not finished'))).toHaveLength(1);
  });

  it('says nothing of a chair put down before any piece', () => {
    const s = village();
    appoint(s);
    applyCommand(s, { type: 'setLucaChairWorker', villagerId: null });
    days(s, L.pieces);
    expect(chairLines(s).some((t) => t.includes('was not finished'))).toBe(false);
  });

  it('is told of on St Lucy’s day', () => {
    const s = village();
    s.day = WINTER - 1;
    advanceDay(s);
    expect(chairLines(s).some((t) => t.includes('St Lucy'))).toBe(true);
  });

  it('starts afresh the next winter, and survives a save', () => {
    const s = village();
    appoint(s);
    advanceDay(s);
    const loaded = deserialize(serialize(s));
    expect(loaded.lucaChair?.pieces).toBe(1);
    s.day = WINTER + YEAR_DAYS;
    appoint(s);
    expect(s.lucaChair?.pieces).toBe(0);
  });
});
