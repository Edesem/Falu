import balance from './balance.json';
import { addBuilding, applyBuilderWork, buildingObb, markPlot, moveProblem, placementProblem, plotBuilt, plotHousePose, storageCap } from './building';
import { applyCommand } from './commands';
import { houseGrowthFactor } from './cultures';
import { BUILDING_SPECS, type Building, type BuildingKind } from './map';
import { openSites } from './sites';
import { takePresent } from './progression';
import { deserialize, serialize } from './save';
import { villagerPosition } from './positions';
import { towers } from './tower';
import { wornOn } from './upkeep';
import { createFullVillage, type GameState } from './state';

const M = balance.placement.move;

function village() {
  const s = createFullVillage();
  const field = find(s, 'field');
  addBuilding(s, 'storehouse', freeSpot(s, field), { done: true });
  takePresent(s);
  for (const r of ['wood', 'reed', 'clay', 'stone'] as const) s.resources[r] = 1000;
  return s;
}

const find = (s: GameState, kind: BuildingKind) => s.buildings.find((b) => b.kind === kind)!;

/** An open spot, away from `b`'s own, where it could be set down. */
function freeSpot(s: GameState, b: Building) {
  const others = { ...s, buildings: s.buildings.filter((o) => o !== b) };
  for (let d = 4; d < 40; d += 0.5)
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d]]) {
      const pose = { x: Math.round(b.x + dx), y: Math.round(b.y + dy), rot: b.rot };
      if (placementProblem(others, b.kind, pose) === null) return pose;
    }
  throw new Error(`no free spot for a ${b.kind}`);
}

/** Where a house could go: the front of an empty plot, marking one out if there is none. */
function plotFor(s: GameState) {
  let plot = s.plots.find((p) => !plotBuilt(s, p));
  for (let x = 0; !plot && x < s.map.width; x += 0.5)
    for (let y = 0; !plot && y < s.map.height; y += 0.5) if (markPlot(s, x, y) === null) plot = s.plots.at(-1);
  return plotHousePose(plot!, 'house');
}

const move = (s: GameState, b: Building, to = freeSpot(s, b)) => applyCommand(s, { type: 'moveBuilding', buildingId: b.id, ...to });
const takenDown = (s: GameState) => s.buildings.find((b) => b.takeDown)!;
const goingUp = (s: GameState) => s.buildings.find((b) => b.moveFrom !== undefined)!;

describe('moving a building', () => {
  it('leaves the old one to be taken down and marks out the new spot', () => {
    const s = village();
    const store = find(s, 'storehouse');
    const from = { x: store.x, y: store.y };
    const to = freeSpot(s, store);
    expect(move(s, store, to)).toBeNull();
    expect(takenDown(s)).toMatchObject({ kind: 'storehouse', done: false, progress: 0, ...from });
    expect(goingUp(s)).toMatchObject({ kind: 'storehouse', done: false, progress: 0, x: to.x, y: to.y });
    expect(takenDown(s).required).toBeCloseTo(BUILDING_SPECS.storehouse.buildPoints * M.takeDownShare);
    expect(goingUp(s).required).toBeCloseTo(BUILDING_SPECS.storehouse.buildPoints * M.rebuildShare);
  });

  it('costs a tenth of what the building cost, rounded up', () => {
    const s = village();
    const store = find(s, 'storehouse');
    store.paid = { wood: 150, clay: 41 };
    expect(move(s, store)).toBeNull();
    expect(s.resources.wood).toBe(1000 - 15);
    expect(s.resources.clay).toBe(1000 - 5);
  });

  it('charges from the plain price for a building the village started with', () => {
    const s = village();
    const store = find(s, 'storehouse');
    delete store.paid;
    expect(move(s, store)).toBeNull();
    expect(s.resources.wood).toBe(1000 - 15);
    expect(s.resources.clay).toBe(1000 - 4);
  });

  it('is refused without the materials, and nothing changes', () => {
    const s = village();
    const store = find(s, 'storehouse');
    const to = freeSpot(s, store);
    s.resources.wood = 0;
    expect(move(s, store, to)).toBe('Not enough materials');
    expect(s.buildings).toContain(store);
    expect(store.done).toBe(true);
  });

  it('has the builders take it down before they raise it, and it comes back finished', () => {
    const s = village();
    const church = find(s, 'storehouse');
    church.built = { day: 3 };
    const built = s.built[church.kind];
    move(s, church);
    const down = takenDown(s);
    applyBuilderWork(s, down.required - 1);
    expect(goingUp(s).progress).toBe(0);
    applyBuilderWork(s, 1 + 10);
    expect(s.buildings).not.toContain(down);
    expect(s.map.pads.some((p) => p.ownerId === down.id)).toBe(false);
    const up = goingUp(s);
    expect(up.progress).toBeCloseTo(10);
    applyBuilderWork(s, up.required);
    expect(up).toMatchObject({ done: true, built: { day: 3 } });
    expect(up.moveFrom).toBeUndefined();
    expect(s.built[church.kind]).toBe(built);
  });

  it('keeps the old spot taken until it is down', () => {
    const s = village();
    const store = find(s, 'storehouse');
    const from = { x: store.x, y: store.y, rot: store.rot };
    move(s, store);
    expect(placementProblem(s, 'well', from)).not.toBeNull();
    applyBuilderWork(s, takenDown(s).required);
    expect(s.buildings.filter((b) => b.kind === 'storehouse')).toHaveLength(1);
  });

  it('keeps the storehouse holding its goods on the way', () => {
    const s = village();
    const cap = storageCap(s);
    move(s, find(s, 'storehouse'));
    expect(storageCap(s)).toBe(cap);
    applyBuilderWork(s, takenDown(s).required);
    expect(storageCap(s)).toBe(cap);
  });

  it('carries a house and its family to another plot', () => {
    const s = village();
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId !== undefined)!;
    const family = house.familyId;
    expect(move(s, house, plotFor(s))).toBeNull();
    expect(takenDown(s).familyId).toBeUndefined();
    expect(goingUp(s).familyId).toBe(family);
    expect(s.buildings.filter((b) => b.kind === 'house' && b.familyId === family)).toHaveLength(1);
  });

  it('can be called off while the old one still stands, giving the materials back', () => {
    const s = village();
    const store = find(s, 'storehouse');
    const from = { x: store.x, y: store.y };
    move(s, store);
    applyBuilderWork(s, 1);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: goingUp(s).id })).toBeNull();
    const back = s.buildings.filter((b) => b.kind === 'storehouse');
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ done: true, ...from });
    expect(back[0].takeDown).toBeUndefined();
    expect(s.resources.wood).toBe(1000);
    expect(openSites(s)).not.toContain(back[0]);
  });

  it('cannot be called off once the old one is down', () => {
    const s = village();
    move(s, find(s, 'storehouse'));
    applyBuilderWork(s, takenDown(s).required);
    const up = goingUp(s);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: up.id })).toBe('The old one is already down: it has to be built here');
    expect(s.buildings).toContain(up);
  });

  it('does not let a villager be sent to raise it before the old one is down', () => {
    const s = village();
    move(s, find(s, 'storehouse'));
    const v = s.villagers.find((o) => o.age >= 16)!;
    const order = () => applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id: goingUp(s).id } });
    expect(order()).toBe('Take the old one down first');
  });

  it('is refused for a site and for its own spot', () => {
    const s = village();
    const store = find(s, 'storehouse');
    expect(move(s, store, { x: store.x, y: store.y, rot: store.rot })).toBe('It already stands there');
    move(s, store);
    expect(moveProblem(s, goingUp(s).id, store)).toBe('That cannot be moved');
  });

  it('waits for work on a house to be done', () => {
    const s = village();
    const house = find(s, 'house');
    house.upgrade = { id: 'repair', progress: 0, required: 10 };
    expect(moveProblem(s, house.id, buildingObb(house))).toBe('Wait until the work on it is done');
  });

  it('does not make the next house dearer while the old one still stands', () => {
    const s = village();
    for (let i = 0; i < 8; i++) s.buildings.push({ ...find(s, 'house'), id: s.nextId++ });
    const dearer = houseGrowthFactor(s);
    const house = find(s, 'house');
    s.buildings.push({ ...house, id: s.nextId++, done: false, takeDown: house.id });
    expect(houseGrowthFactor(s)).toBe(dearer);
  });

  it('leaves nobody jumping when it is moved or the move is called off', () => {
    const s = village();
    s.dayClock = 0.4;
    const spots = () => s.villagers.map((v) => villagerPosition(s, v, s.dayClock, true));
    const still = (before: [number, number][]) => spots().forEach(([x, y], i) => expect(Math.hypot(x - before[i][0], y - before[i][1])).toBeLessThan(0.1));
    for (const kind of ['woodcutterHut', 'house'] as const) {
      const b = find(s, kind);
      let before = spots();
      expect(move(s, b, kind === 'house' ? plotFor(s) : freeSpot(s, b))).toBeNull();
      still(before);
      before = spots();
      expect(applyCommand(s, { type: 'cancelSite', buildingId: s.buildings.find((o) => o.moveFrom)!.id })).toBeNull();
      still(before);
    }
  });

  it('keeps the day a house wears out', () => {
    const s = village();
    const house = find(s, 'house');
    const worn = wornOn(house);
    move(s, house, plotFor(s));
    expect(wornOn(goingUp(s))).toBe(worn);
    applyCommand(s, { type: 'cancelSite', buildingId: goingUp(s).id });
    expect(wornOn(s.buildings.filter((b) => b.kind === 'house').at(-1)!)).toBe(worn);
  });

  it('does not ask a standing building to be unlocked again', () => {
    const s = village();
    const store = find(s, 'storehouse');
    const to = freeSpot(s, store);
    s.progression.taken = [];
    expect(move(s, store, to)).toBeNull();
  });

  it('does not count the tower of a church that is not standing', () => {
    const s = village();
    const church = find(s, 'storehouse');
    church.tower = { progress: 1, builtOn: 1 };
    move(s, church);
    expect(towers(s)).toHaveLength(0);
  });

  it('survives a save part way through', () => {
    const s = village();
    move(s, find(s, 'storehouse'));
    const loaded = deserialize(serialize(s));
    applyBuilderWork(loaded, takenDown(loaded).required + goingUp(loaded).required);
    expect(loaded.buildings.filter((b) => b.kind === 'storehouse')).toMatchObject([{ done: true }]);
  });
});
