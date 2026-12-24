import balance from './balance.json';
import { applyCommand } from './commands';
import type { Building, BuildingKind } from './map';
import { createFullVillage, type GameState, type Villager } from './state';

/** A finished (or, with `done: false`, unfinished) building far from everything. */
function add(s: GameState, kind: BuildingKind, extra: Partial<Building> = {}): Building {
  const b: Building = { id: s.nextId++, kind, x: 5, y: 5, rot: 0, w: 2, h: 2, progress: 10, required: 10, done: true, ...extra };
  s.buildings.push(b);
  return b;
}

function setUp() {
  const s = createFullVillage();
  s.buildings = s.buildings.filter((b) => b.kind === 'house' || b.kind === 'villageHall');
  for (const v of s.villagers) v.job = 'idle';
  const grown = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge && v.age < 60);
  return { s, grown, v: grown[0] };
}

const assign = (s: GameState, v: Villager, b: { id: number }) => applyCommand(s, { type: 'assignVillager', villagerId: v.id, buildingId: b.id });

describe('assigning a villager to a building', () => {
  it('gives them the job worked there', () => {
    const { s, v } = setUp();
    expect(assign(s, v, add(s, 'field'))).toBeNull();
    expect(v.job).toBe('farmer');
  });

  it('sends them to build an unfinished site', () => {
    const { s, v } = setUp();
    const site = add(s, 'field', { done: false, progress: 0 });
    expect(assign(s, v, site)).toBeNull();
    expect(v.task).toMatchObject({ type: 'build', buildingId: site.id });
  });

  it('makes them a builder when the builders have work at a finished house', () => {
    const { s, v } = setUp();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    house.upgrade = { id: 'repair', progress: 0, required: 10 };
    expect(assign(s, v, house)).toBeNull();
    expect(v.job).toBe('builder');
  });

  it('picks, of the jobs there, the one they are best at', () => {
    const { s, v } = setUp();
    v.skills = { woolSpinner: balance.work.maxSkill };
    expect(assign(s, v, add(s, 'spinningHouse'))).toBeNull();
    expect(v.job).toBe('woolSpinner');
  });

  it('takes another job there when the best one is full', () => {
    const { s, grown, v } = setUp();
    const house = add(s, 'spinningHouse');
    for (const other of grown.slice(1, 3)) other.job = 'woolSpinner'; // the two wool places
    v.skills = { woolSpinner: balance.work.maxSkill };
    expect(assign(s, v, house)).toBeNull();
    expect(v.job).toBe('spinner');
  });

  it('refuses a workplace with no free places', () => {
    const { s, grown, v } = setUp();
    const field = add(s, 'field');
    for (const other of grown.slice(1, 3)) other.job = 'farmer';
    expect(assign(s, v, field)).toBe('No free places for this job — build more');
    expect(v.job).toBe('idle');
  });

  it('leaves a worker of that job as they are', () => {
    const { s, v } = setUp();
    const field = add(s, 'field');
    v.job = 'farmer';
    expect(assign(s, v, field)).toBeNull();
    expect(v.job).toBe('farmer');
  });

  it('refuses a building nobody works in', () => {
    const { s, v } = setUp();
    expect(assign(s, v, add(s, 'storehouse'))).toBe('Nobody works there');
  });

  it('refuses a child, and a building that is not there', () => {
    const { s, v } = setUp();
    const field = add(s, 'field');
    v.age = 4;
    expect(assign(s, v, field)).toBe('Too young to work');
    v.age = 30;
    expect(assign(s, v, { id: -1 })).toBe('Nothing like that to work');
  });
});
