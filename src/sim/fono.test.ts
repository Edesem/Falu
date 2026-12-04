import { addBuilding, placementProblem } from './building';
import { applyCommand } from './commands';
import { dailyProduction } from './jobs';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { dailyHeatingNeed, fonoWarm } from './winter';
import balance from './balance.json';

const WINTER = 90;

function villageWithStreet(): GameState {
  const s = createFullVillage();
  applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] });
  return s;
}

function winterSpinner(withFono: boolean): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  s.day = WINTER;
  if (withFono) addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  const worker = s.villagers.find((v) => v.name === 'Ion')!;
  Object.assign(worker, { job: 'spinner', skills: {} });
  return s;
}

describe('the spinning house (fonó)', () => {
  it('must be built next to the street', () => {
    const s = villageWithStreet();
    expect(placementProblem(s, 'spinningHouse', { x: 21, y: 8, rot: 0 })).toMatch(/street/);
  });

  it('gives spinners four places each, and none without one', () => {
    const s = createFullVillage();
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    expect(applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'spinner' })).toMatch(/free places/);
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    expect(applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'spinner' })).toBeNull();
  });

  it('is needed for cloth: a spinner with no fonó makes none', () => {
    expect(dailyProduction(winterSpinner(false)).cloth ?? 0).toBe(0);
  });

  it('makes cloth in winter when the fonó is warm', () => {
    const s = winterSpinner(true);
    s.fono.warm = true;
    expect(dailyProduction(s).cloth).toBeCloseTo(1);
  });

  it('makes no cloth while the fonó is cold', () => {
    const s = winterSpinner(true);
    s.fono.warm = false;
    expect(dailyProduction(s).cloth ?? 0).toBe(0);
  });

  it('only as many spinners work as the fonó has places', () => {
    const s = winterSpinner(true);
    s.fono.warm = true;
    const others = s.villagers.filter((v) => v.name !== 'Ion' && v.age >= 15);
    for (const v of others.slice(0, 5)) v.job = 'spinner';
    const spinners = s.villagers.filter((v) => v.job === 'spinner').length;
    expect(spinners).toBeGreaterThan(4);
    const cloth = dailyProduction(s).cloth!;
    expect(cloth).toBeLessThan(spinners);
    expect(cloth).toBeGreaterThan(3);
  });

  it('burns wood in winter, after the houses, and only when finished', () => {
    const s = winterSpinner(true);
    const houses = dailyHeatingNeed(s);
    expect(houses).toBeGreaterThanOrEqual(balance.fono.heatPerDay);
    const plain = winterSpinner(false);
    expect(dailyHeatingNeed(s) - dailyHeatingNeed(plain)).toBeCloseTo(balance.fono.heatPerDay);
    const before = s.resources.wood;
    advanceDay(s);
    expect(s.fono.warm).toBe(true);
    expect(before - s.resources.wood).toBeGreaterThanOrEqual(dailyHeatingNeed(s) - 1e-6);
  });

  it('goes cold when the wood runs short, while the houses are heated first', () => {
    const s = winterSpinner(true);
    s.resources.wood = 8; // exactly the four houses
    advanceDay(s);
    expect(s.fono.warm).toBe(false);
    expect(s.families.some((f) => f.cold)).toBe(false);
  });

  it('burns nothing and is not warm outside winter', () => {
    const s = winterSpinner(true);
    s.day = 10;
    expect(fonoWarm(s)).toBe(false);
    advanceDay(s);
    expect(s.fono.warm).toBe(false);
  });

  it('is saved and loaded, and an older save gets an empty fonó record', () => {
    const s = winterSpinner(true);
    expect(deserialize(serialize(s))).toEqual(s);
    const old = JSON.parse(serialize(s));
    old.version = 6;
    delete old.state.fono;
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.fono).toEqual({ warm: false, evenings: 0, attendance: 0, youngAttendance: 0, metThere: [] });
  });
});
