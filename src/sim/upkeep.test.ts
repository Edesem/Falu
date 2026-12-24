import balance from './balance.json';
import { applyCommand } from './commands';
import { applyBuilderWork } from './building';
import { beautyScore } from './beauty';
import { dailyHeatingNeed, houseOf } from './needs';
import { deserialize, serialize } from './save';
import { activeFamilies, type GameState } from './state';
import { startSeason } from './seasons';
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { advanceDay } from './tick';
import { isWorn, wornOn } from './upkeep';
import { heatAndFeed, winterWoodNeed } from './winter';

const U = balance.upkeep;
const WINTER = 3 * balance.daysPerSeason;

function setup(): GameState {
  const s = createFullVillage(1, 'T');
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500 });
  return s;
}
const houses = (s: GameState) => s.buildings.filter((b) => b.kind === 'house' && b.done);
const lived = (s: GameState) => houseOf(s, activeFamilies(s).find((f) => houseOf(s, f))!)!;

describe('house upkeep', () => {
  it('a house is sound at first and worn after a couple of years, not all on the same day', () => {
    const s = setup();
    const days = houses(s).map((h) => wornOn(h));
    for (const d of days) {
      expect(d).toBeGreaterThanOrEqual(U.wornAfterDays);
      expect(d).toBeLessThan(U.wornAfterDays + U.spreadDays);
    }
    expect(new Set(days).size).toBeGreaterThan(1);
    const h = houses(s)[0];
    s.day = wornOn(h) - 1;
    expect(isWorn(s, h)).toBe(false);
    s.day += 1;
    expect(isWorn(s, h)).toBe(true);
  });

  it('a site and other buildings never wear', () => {
    const s = setup();
    s.day = 10_000;
    for (const b of s.buildings) expect(isWorn(s, b)).toBe(b.kind === 'house' && b.done);
  });

  it('a worn house burns more wood in winter, and no more in other seasons', () => {
    const s = setup();
    s.day = WINTER;
    const h = lived(s);
    const sound = dailyHeatingNeed(s);
    const season = winterWoodNeed(s);
    h.repairedOn = s.day - 10_000;
    for (const o of houses(s)) if (o !== h) o.repairedOn = s.day;
    expect(dailyHeatingNeed(s)).toBeCloseTo(sound + balance.heating.winter * U.extraHeat);
    expect(winterWoodNeed(s)).toBeCloseTo(season + balance.heating.winter * U.extraHeat * balance.daysPerSeason);
    const wood = s.resources.wood;
    const { burned } = heatAndFeed(s);
    expect(burned).toBeCloseTo(dailyHeatingNeed(s));
    expect(s.resources.wood).toBeCloseTo(wood - burned);
    s.day = 0;
    h.repairedOn = -10_000;
    const summer = dailyHeatingNeed(s);
    h.repairedOn = 0;
    expect(summer).toBeCloseTo(dailyHeatingNeed(s));
  });

  it('a worn house lowers beauty', () => {
    const s = setup();
    const before = beautyScore(s);
    expect(before.parts.find((p) => p.id === 'repairs')).toBeUndefined();
    houses(s)[0].repairedOn = -10_000;
    const after = beautyScore(s);
    expect(after.parts.find((p) => p.id === 'repairs')!.points).toBe(-U.wornBeauty);
    expect(after.total).toBe(before.total - U.wornBeauty);
  });

  it('is repaired by the builders for materials, and is then sound again', () => {
    const s = setup();
    const h = houses(s)[0];
    s.day = wornOn(h);
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'repairHouse', buildingId: h.id })).toBeNull();
    expect(s.resources.wood).toBe(wood - U.repair.cost.wood);
    expect(isWorn(s, h)).toBe(true);
    applyBuilderWork(s, U.repair.points);
    expect(h.upgrade).toBeUndefined();
    expect(h.repairedOn).toBe(s.day);
    expect(isWorn(s, h)).toBe(false);
  });

  it('refuses to repair a sound house, and needs no Know-how', () => {
    const s = setup();
    const h = houses(s)[0];
    s.progression.taken = [];
    expect(applyCommand(s, { type: 'repairHouse', buildingId: h.id })).toMatch(/good repair/);
    s.day = wornOn(h);
    s.resources.wood = 0;
    expect(applyCommand(s, { type: 'repairHouse', buildingId: h.id })).toBe('Not enough materials');
  });

  it('a new roof leaves the house sound', () => {
    const s = setup();
    const h = houses(s)[0];
    s.day = wornOn(h);
    h.upgrade = { id: 'shingleRoof', progress: 0, required: 10 };
    applyBuilderWork(s, 10);
    expect(isWorn(s, h)).toBe(false);
  });

  it('tells the player on the day a house becomes worn', () => {
    const s = setup();
    const h = houses(s)[0];
    for (const o of houses(s)) o.repairedOn = 0;
    s.day = wornOn(h) - 1;
    advanceDay(s);
    expect(s.log.some((e) => /needs repair/.test(e.text))).toBe(true);
  });

  it('an old save loads with no house worn', () => {
    const s = setup();
    s.day = 2000;
    const data = JSON.parse(serialize(s));
    data.version = 14;
    for (const b of data.state.buildings) delete b.repairedOn;
    const loaded = deserialize(JSON.stringify(data));
    expect(houses(loaded).length).toBeGreaterThan(0);
    for (const h of houses(loaded)) expect(isWorn(loaded, h)).toBe(false);
  });

  it('keeps the condition of a house through a save', () => {
    const s = setup();
    s.day = 2000;
    const loaded = deserialize(serialize(s));
    expect(houses(loaded).every((h) => isWorn(loaded, h))).toBe(true);
  });
});

describe('what the player reads about wood', () => {
  it('counts the winter days a house will be worn, and in whole units of wood', () => {
    const s = setup();
    s.folkRegion = 'Székelyföld';
    for (const h of houses(s)) h.repairedOn = 0;
    const h = lived(s);
    s.day = 2 * balance.daysPerSeason; // autumn of the first year
    const sound = winterWoodNeed(s);
    // Worn from the sixth day of the coming winter.
    h.repairedOn = WINTER + 5 - (wornOn(h) - h.repairedOn!);
    expect(wornOn(h)).toBe(WINTER + 5);
    const extra = balance.heating.winter * 1.2 * U.extraHeat * (balance.daysPerSeason - 5);
    expect(winterWoodNeed(s)).toBe(Math.ceil(sound + extra - 1e-9));
  });

  it('says a whole or one-decimal figure of daily burn in winter', () => {
    const s = setup();
    s.folkRegion = 'Székelyföld';
    s.day = WINTER;
    lived(s).repairedOn = -10_000;
    expect((startSeason(s), s.summary!.next)).toMatch(/Fires burn \d+(\.\d)? wood a day/);
  });
});
