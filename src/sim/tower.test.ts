import balance from './balance.json';
import { beautyScore } from './beauty';
import { addBuilding, storageCap } from './building';
import { applyCommand } from './commands';
import { deserialize, serialize } from './save';
import type { GameState } from './state';
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { advanceDay } from './tick';
import { towerHands, towerProblem, workOnTowers } from './tower';

const T = balance.tower;

function setup() {
  const s = createFullVillage(1, 'T');
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500 });
  s.families.push({ ...s.families[0], id: 999 });
  const church = addBuilding(s, 'reformedChurch', { x: 40, y: 40, rot: 0 }, { done: true });
  return { s, church };
}
const raise = (s: GameState, id: number) => applyCommand(s, { type: 'raiseTower', buildingId: id });

describe('a church tower', () => {
  it('is raised only on a finished church, one to a village, with families and materials enough', () => {
    const { s, church } = setup();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(raise(s, house.id)).toMatch(/church/i);
    church.done = false;
    expect(raise(s, church.id)).toMatch(/finished/i);
    church.done = true;
    const families = s.families;
    s.families = families.slice(0, T.minFamilies - 1);
    expect(raise(s, church.id)).toMatch(new RegExp(`${T.minFamilies} families`));
    s.families = families;
    const stone = s.resources.stone;
    s.resources.stone = 0;
    expect(raise(s, church.id)).toBe('Not enough materials');
    s.resources.stone = stone;
    expect(raise(s, church.id)).toBeNull();
    expect(s.resources.stone).toBe(stone - T.cost.stone);
    expect(church.tower).toEqual({ progress: 0 });
    const other = addBuilding(s, 'catholicChurch', { x: 60, y: 40, rot: 0 }, { done: true });
    expect(raise(s, other.id)).toMatch(/one tower/i);
  });

  it('is raised by everyone of working age, a little each day', () => {
    const { s, church } = setup();
    raise(s, church.id);
    const hands = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge).length;
    expect(towerHands(s)).toBe(hands);
    advanceDay(s);
    expect(church.tower!.progress).toBe(hands * T.pointsPerHand);
  });

  it('gets less from the cold and hungry, and nothing from those away', () => {
    const { s, church } = setup();
    raise(s, church.id);
    const hands = towerHands(s);
    const cold = s.villagers.filter((v) => v.familyId === s.families[0].id && v.age >= balance.work.minWorkingAge);
    s.families[0].cold = true;
    const gone = s.villagers.find((v) => v.familyId !== s.families[0].id && v.age >= balance.work.minWorkingAge)!;
    s.events.away.push({ villagerId: gone.id, job: gone.job, until: s.day + 9 });
    expect(towerHands(s)).toBe(hands - 1);
    workOnTowers(s);
    expect(church.tower!.progress).toBeCloseTo((hands - 1 - cold.length * (1 - balance.hardship.speed)) * T.pointsPerHand);
  });

  it('is not called off while the stores have no room for what comes back', () => {
    const { s, church } = setup();
    raise(s, church.id);
    s.resources.wood = storageCap(s) - T.cost.wood + 1;
    expect(applyCommand(s, { type: 'cancelTower', buildingId: church.id })).toMatch(/too full/);
    expect(church.tower).toBeDefined();
    s.resources.wood -= 1;
    expect(applyCommand(s, { type: 'cancelTower', buildingId: church.id })).toBeNull();
  });

  it('takes several seasons for a village of a dozen or two', () => {
    expect(T.points / (20 * T.pointsPerHand)).toBeGreaterThanOrEqual(2 * balance.daysPerSeason);
  });

  it('when done adds beauty and renown once, and the chronicle tells it', () => {
    const { s, church } = setup();
    raise(s, church.id);
    const before = beautyScore(s).total;
    const renown = s.renown;
    church.tower!.progress = T.points - 1;
    workOnTowers(s);
    workOnTowers(s);
    expect(church.tower!.builtOn).toBe(s.day);
    expect(beautyScore(s).total).toBe(before + T.beauty);
    expect(s.renown).toBe(renown + T.renown);
    expect(s.log.filter((e) => e.chronicle && /tower/.test(e.text) && /stands/.test(e.text))).toHaveLength(1);
    expect(towerProblem(s, church.id)).toMatch(/already/i);
  });

  it('can be called off before it is finished, for the materials back', () => {
    const { s, church } = setup();
    const before = { ...s.resources };
    raise(s, church.id);
    expect(applyCommand(s, { type: 'cancelTower', buildingId: church.id })).toBeNull();
    expect(church.tower).toBeUndefined();
    expect(s.resources).toEqual(before);
    expect(applyCommand(s, { type: 'cancelTower', buildingId: church.id })).toMatch(/nothing/i);
  });

  it('leaves a line in the chronicle when it is called off', () => {
    const { s, church } = setup();
    raise(s, church.id);
    applyCommand(s, { type: 'cancelTower', buildingId: church.id });
    expect(s.log.filter((e) => e.chronicle && /called off/.test(e.text) && /tower/.test(e.text))).toHaveLength(1);
  });

  it('is kept by a save, and an old village has none', () => {
    const { s, church } = setup();
    raise(s, church.id);
    const loaded = deserialize(serialize(s));
    expect(loaded.buildings.find((b) => b.id === church.id)!.tower).toEqual({ progress: 0 });
  });
});
