import { addBuilding, placementProblem } from './building';
import { unlockAll, unlockBuilding } from './unlocks';
import { applyCommand } from './commands';
import { dailyProduction, gainSkill, placedSpinners } from './jobs';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { hints } from './hints';
import { dailyHeatingNeed, fonoWarm, winterWoodNeed } from './winter';
import balance from './balance.json';

const WINTER = 3 * balance.daysPerSeason;

function villageWithStreet(): GameState {
  const s = createFullVillage();
  unlockAll(s);
  applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] });
  return s;
}

function winterSpinner(withFono: boolean): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  s.day = WINTER;
  if (withFono) {
    unlockBuilding(s, 'spinningHouse'); // a village cannot have what it never learned
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  }
  const worker = s.villagers.find((v) => v.name === 'Ion')!;
  Object.assign(worker, { job: 'spinner', skills: {} });
  return s;
}

describe('the spinning house (fonó)', () => {
  it('must be built next to the street', () => {
    const s = villageWithStreet();
    expect(placementProblem(s, 'spinningHouse', { x: 21, y: 19, rot: 0 })).toMatch(/street/);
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

  it('makes cloth on the first winter day, when the wood can heat the fonó', () => {
    const s = winterSpinner(true);
    expect(s.fono.warm).toBe(false); // the record is still from autumn
    expect(dailyProduction(s).cloth).toBeCloseTo(1 + balance.fono.craftBoost);
  });

  it('counts wood brought in today towards heating the fonó', () => {
    const s = winterSpinner(true);
    s.resources.wood = 8 + balance.fono.heatPerDay - 0.5; // a little short of houses plus fonó...
    const ion = s.villagers.find((v) => v.name === 'Ion')!;
    const cutter = s.villagers.find((v) => v !== ion && v.age >= 15)!;
    Object.assign(cutter, { job: 'farmer' }); // ...and a farmer's food does not help
    expect(dailyProduction(s).cloth ?? 0).toBe(0);
    s.buildings.push({ id: 990, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    cutter.job = 'woodcutter';
    expect(dailyProduction(s).wood ?? 0).toBeGreaterThan(0);
    expect(dailyProduction(s).cloth).toBeCloseTo(1 + balance.fono.craftBoost);
  });

  it('makes no cloth when there is not enough wood to heat the fonó after the houses', () => {
    const s = winterSpinner(true);
    s.resources.wood = 8 + balance.fono.heatPerDay - 0.5; // 8 for the houses, a little short for the fonó
    expect(dailyProduction(s).cloth ?? 0).toBe(0);
  });

  it('gives the places to the most skilled working spinners, not to children or array order', () => {
    const s = winterSpinner(true);
    const people = s.villagers.filter((v) => v.age >= 15);
    for (const v of s.villagers) v.job = 'idle';
    people.slice(0, 5).forEach((v, i) => Object.assign(v, { job: 'spinner', skills: { spinner: i === 4 ? 0.5 : 0 } }));
    const child = s.villagers.find((v) => v.age < 15)!;
    child.job = 'spinner';
    const placed = placedSpinners(s);
    expect(placed.size).toBe(4);
    expect(placed.has(people[4])).toBe(true);
    expect(placed.has(child)).toBe(false);
  });

  it('a spinner without a place learns nothing', () => {
    const s = winterSpinner(false);
    const ion = s.villagers.find((v) => v.name === 'Ion')!;
    gainSkill(s);
    expect(ion.skills.spinner ?? 0).toBe(0);
  });

  it('a placed spinner keeps learning in other seasons, but not in a cold winter fonó', () => {
    const s = winterSpinner(true);
    const ion = s.villagers.find((v) => v.name === 'Ion')!;
    s.day = 10;
    gainSkill(s);
    expect(ion.skills.spinner).toBeGreaterThan(0);
    const cold = winterSpinner(true);
    cold.resources.wood = 0;
    const ion2 = cold.villagers.find((v) => v.name === 'Ion')!;
    gainSkill(cold);
    expect(ion2.skills.spinner ?? 0).toBe(0);
  });

  it('an older save with an unfinished fonó keeps its spinners', () => {
    const s = createFullVillage();
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: false });
    s.villagers.find((v) => v.name === 'Ion')!.job = 'spinner';
    const old = JSON.parse(serialize(s));
    old.version = 6;
    delete old.state.fono;
    expect(deserialize(JSON.stringify(old)).villagers.find((v) => v.name === 'Ion')!.job).toBe('spinner');
  });

  it('only as many spinners work as the fonó has places', () => {
    const s = winterSpinner(true);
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

  it('is counted in the wood a whole winter needs, for the autumn summary and the hints', () => {
    const plain = winterSpinner(false);
    const s = winterSpinner(true);
    expect(winterWoodNeed(s) - winterWoodNeed(plain)).toBeCloseTo(balance.fono.heatPerDay * balance.daysPerSeason);
    s.day = 2 * balance.daysPerSeason + 5;
    expect(hints(s).join(' ')).toContain(`about ${winterWoodNeed(s)} wood`);
  });

  it('goes cold when the wood runs short, while the houses are heated first', () => {
    const s = winterSpinner(true);
    s.resources.wood = 4 * balance.heating.winter; // exactly the four houses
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

  it('an older save with spinners and no fonó sends them to idle and tells the chronicle', () => {
    const s = createFullVillage();
    const ion = s.villagers.find((v) => v.name === 'Ion')!;
    ion.job = 'spinner';
    const old = JSON.parse(serialize(s));
    old.version = 6;
    delete old.state.fono;
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.villagers.find((v) => v.name === 'Ion')!.job).toBe('idle');
    expect(loaded.log.some((e) => e.text.includes('spinning house'))).toBe(true);
  });

  it('an older save with a finished fonó keeps its spinners', () => {
    const s = createFullVillage();
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    s.villagers.find((v) => v.name === 'Ion')!.job = 'spinner';
    const old = JSON.parse(serialize(s));
    old.version = 6;
    delete old.state.fono;
    expect(deserialize(JSON.stringify(old)).villagers.find((v) => v.name === 'Ion')!.job).toBe('spinner');
  });
});
