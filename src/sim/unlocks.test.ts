import { applyCommand } from './commands';
import { placeBuilding, jobCapacity, storageCap } from './building';
import { dailyProduction } from './jobs';
import { homePoint } from './orders';
import { regrowthPerDay } from './nodes';
import { YEAR_DAYS } from './calendar';
import { findPose, poseFor } from './testing/testPose';
import { deserialize, serialize } from './save';
import { createFullVillage as newVillage, createInitialState as newGame, type GameState, type Villager } from './state';
import { openMap } from './testing/openMap';

/** These tests place things anywhere on the map, so the fog is lifted. */
const createFullVillage = (...args: Parameters<typeof newVillage>) => openMap(newVillage(...args));
const createInitialState = (...args: Parameters<typeof newGame>) => openMap(newGame(...args));
import { advanceDay, dailyDelta } from './tick';
import { checkUnlocks, isUnlocked, ruleProgress, RULES } from './unlocks';
import balance from './balance.json';
import type { GameNode } from './nodes';

const D = balance.daysPerSeason;

/** A fresh village where nothing has been unlocked yet. */
function fresh(): GameState {
  const s = createInitialState(1);
  s.unlocked = [];
  s.gathered = {};
  s.built = {};
  return s;
}

function adult(s: GameState): Villager {
  return s.villagers.find((v) => v.age >= 20)!;
}

describe('unlock rules', () => {
  it('are data: wood to chop, stone to gather, berries to pick, a house to build', () => {
    const by = Object.fromEntries(RULES.map((r) => [r.building, r]));
    expect(by.woodcutterHut.gathered).toEqual({ wood: 50 });
    expect(by.quarry.gathered).toEqual({ stone: 30 });
    expect(by.gatherersHut.gathered).toEqual({ food: 40 });
    expect(by.street.built).toEqual({ house: 1 });
    expect(by.storehouse.built).toEqual({ house: 1 });
  });

  it('start with every building but the house locked in a bare start, and the hut unlocked in the old village', () => {
    const s = createInitialState(1);
    expect(isUnlocked(s, 'house')).toBe(true);
    for (const k of ['woodcutterHut', 'quarry', 'gatherersHut', 'storehouse', 'street'] as const) expect(isUnlocked(s, k)).toBe(false);
    expect(isUnlocked(createFullVillage(1), 'woodcutterHut')).toBe(true);
  });

  it('unlock the woodcutter hut after 50 wood is chopped by hand', () => {
    const s = fresh();
    s.gathered.wood = 49;
    checkUnlocks(s);
    expect(isUnlocked(s, 'woodcutterHut')).toBe(false);
    s.gathered.wood = 50;
    expect(checkUnlocks(s)).toEqual(['woodcutterHut']);
    expect(isUnlocked(s, 'woodcutterHut')).toBe(true);
  });

  it('unlock the quarry after 30 stone and the gatherer hut after 40 berries', () => {
    const s = fresh();
    s.gathered.stone = 30;
    s.gathered.food = 39;
    checkUnlocks(s);
    expect(isUnlocked(s, 'quarry')).toBe(true);
    expect(isUnlocked(s, 'gatherersHut')).toBe(false);
    s.gathered.food = 40;
    checkUnlocks(s);
    expect(isUnlocked(s, 'gatherersHut')).toBe(true);
  });

  it('unlock paths and the storehouse when the first new house is finished', () => {
    const s = fresh();
    const site = s.buildings.find((b) => b.kind === 'house')!;
    site.done = false;
    site.progress = site.required - 1;
    for (const v of s.villagers) v.job = 'builder';
    s.resources.food = 500;
    advanceDay(s);
    expect(site.done).toBe(true);
    expect(s.built.house).toBe(1);
    expect(isUnlocked(s, 'street')).toBe(true);
    expect(isUnlocked(s, 'storehouse')).toBe(true);
  });

  it('count what villagers pick up on orders', () => {
    const s = fresh();
    const who = adult(s);
    for (const v of s.villagers) v.job = 'idle';
    s.nodes = [{ id: 1, kind: 'tree', x: Math.floor(homePoint(s, who)[0]) + 2, y: Math.floor(homePoint(s, who)[1]), amount: 30 }];
    s.resources.wood = 0;
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: 1 } });
    for (let i = 0; i < 5; i++) advanceDay(s);
    expect(s.gathered.wood).toBeGreaterThan(0);
    // The tree regrows a little each night, so it lost slightly less than what was picked, never more.
    const regrown = (s.gathered.wood ?? 0) - (30 - s.nodes[0].amount);
    expect(regrown).toBeGreaterThanOrEqual(-1e-9);
    expect(regrown).toBeLessThanOrEqual(5 * (balance.nodes.tree.amount / (balance.nodes.tree.regrowYears * 4 * balance.daysPerSeason)) + 1e-9);
  });

  it('log a chronicle entry when something unlocks, once', () => {
    const s = fresh();
    s.gathered.stone = 30;
    checkUnlocks(s);
    checkUnlocks(s);
    const entries = s.log.filter((l) => l.chronicle && /quarry/i.test(l.text));
    expect(entries).toHaveLength(1);
  });

  it('report progress towards a rule as text with counts', () => {
    const s = fresh();
    s.gathered.wood = 32.4;
    const rule = RULES.find((r) => r.building === 'woodcutterHut')!;
    expect(ruleProgress(s, rule)).toEqual([{ text: 'Chop 50 wood', have: 32, need: 50 }]);
    const berries = RULES.find((r) => r.building === 'gatherersHut')!;
    expect(ruleProgress(s, berries)[0].text).toBe('Pick 40 berries');
    expect(ruleProgress(s, RULES.find((r) => r.building === 'street')!)[0].text).toBe('Build a new house');
  });
});

describe('locked buildings', () => {
  it('placeBuilding refuses them with a readable notice naming what unlocks them', () => {
    const s = fresh();
    s.resources.wood = 500;
    s.resources.stone = 500;
    expect(placeBuilding(s, 'quarry', 5, 5, 0)).toBe('The stone quarry is locked: gather 30 stone by hand to learn it');
    expect(placeBuilding(s, 'storehouse', 5, 5, 0)).toMatch(/locked/);
    expect(applyCommand(s, { type: 'drawPath', points: [[5, 5], [8, 5]] })).toMatch(/paths are locked/i);
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'gatherersHut', x: 5, y: 5, rot: 0 })).toMatch(/locked/);
  });

  it('let go through once unlocked', () => {
    const s = fresh();
    s.resources.wood = 500;
    s.gathered.food = 40;
    checkUnlocks(s);
    const spot = poseFor(s, 'gatherersHut');
    expect(placeBuilding(s, 'gatherersHut', spot.x, spot.y, spot.rot)).toBeNull();
  });
});

describe('huts work the nodes around them', () => {
  function hutVillage(kind: 'tree' | 'outcrop' | 'bush', job: 'woodcutter' | 'miner' | 'gatherer', hut: 'woodcutterHut' | 'quarry' | 'gatherersHut') {
    const s = createInitialState(1);
    for (const v of s.villagers) v.job = 'idle';
    s.nodes = [];
    s.resources.wood = s.resources.stone = 0;
    s.resources.food = 100;
    const b = s.buildings.find((x) => x.kind === hut) ?? addHut(s, hut);
    const node: GameNode = { id: 900, kind, x: b.x + 1, y: b.y, amount: 40 };
    s.nodes.push(node);
    const worker = adult(s);
    worker.job = job;
    return { s, node, worker, b };
  }
  function addHut(s: GameState, hut: 'woodcutterHut' | 'quarry' | 'gatherersHut') {
    s.unlocked.push(hut);
    s.buildings.push({ id: 800, kind: hut, x: 10.5, y: 14.5, rot: 0, w: 1, h: 1, progress: 10, required: 10, done: true });
    return s.buildings[s.buildings.length - 1];
  }

  it('woodcutters take wood from trees near the hut, and the trees shrink', () => {
    const { s, node } = hutVillage('tree', 'woodcutter', 'woodcutterHut');
    const expected = dailyProduction(s).wood!;
    expect(expected).toBeGreaterThan(0);
    // The night's regrowth comes before the day's cutting. A lone mature tree grows back at the stump rate, straight from balance.
    const T = balance.nodes.tree;
    const regrowth = (T.amount / (T.regrowYears * YEAR_DAYS)) * T.loneStumpFactor;
    expect(regrowthPerDay(s)(node)).toBeCloseTo(regrowth, 12);
    advanceDay(s);
    expect(node.amount).toBeCloseTo(40 + regrowth - expected, 10);
  });

  it('produce nothing from nowhere: no trees in reach, no wood', () => {
    const { s, node } = hutVillage('tree', 'woodcutter', 'woodcutterHut');
    node.x = 0;
    node.y = 0;
    expect(dailyProduction(s).wood ?? 0).toBe(0);
    advanceDay(s);
    expect(s.resources.wood).toBe(0);
  });

  it('miners need a quarry and mine its outcrop until it is used up', () => {
    const { s, node, worker } = hutVillage('outcrop', 'miner', 'quarry');
    expect(jobCapacity(s, 'miner')).toBeGreaterThan(0);
    node.amount = 5;
    for (let i = 0; i < 4; i++) advanceDay(s);
    expect(s.resources.stone).toBeCloseTo(5);
    expect(s.nodes.find((n) => n.id === node.id)).toBeUndefined(); // used up for good
    const before = s.resources.stone;
    advanceDay(s);
    expect(s.resources.stone).toBe(before);
    expect(worker.job).toBe('miner');
  });

  it('gatherers pick berries only in summer and autumn', () => {
    const { s, node } = hutVillage('bush', 'gatherer', 'gatherersHut');
    s.day = 0; // spring
    expect(dailyProduction(s).food ?? 0).toBe(0);
    s.day = D;
    expect(dailyProduction(s).food ?? 0).toBeGreaterThan(0);
    advanceDay(s);
    expect(node.amount).toBeLessThan(40);
  });

  it('output falls as nearby nodes run out', () => {
    const { s, node } = hutVillage('tree', 'woodcutter', 'woodcutterHut');
    node.amount = 1;
    expect(dailyProduction(s).wood).toBeCloseTo(1);
    expect(dailyDelta(s).wood).toBeGreaterThan(-100);
  });

  it('does not use up the outcrop while the stores are full', () => {
    const { s, node } = hutVillage('outcrop', 'miner', 'quarry');
    s.resources.stone = storageCap(s);
    advanceDay(s);
    expect(node.amount).toBe(40);
    expect(dailyProduction(s).stone ?? 0).toBe(0);
  });

  it('refuses a miner job when there is no quarry', () => {
    const s = createInitialState(1);
    const who = adult(s);
    who.job = 'idle';
    expect(applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'miner' })).toMatch(/free places/);
  });
});

describe('outcrops', () => {
  it('are generated from the seed, large and finite, on open meadow', () => {
    const a = createInitialState(3).nodes.filter((n) => n.kind === 'outcrop');
    expect(a.length).toBe(balance.nodes.outcrop.count);
    expect(a.every((n) => n.amount === balance.nodes.outcrop.amount)).toBe(true);
    expect(createInitialState(3).nodes.filter((n) => n.kind === 'outcrop')).toEqual(a);
  });

  it('block building, and a quarry must stand next to one', () => {
    const s = fresh();
    s.unlocked.push('quarry');
    s.resources.wood = 500;
    const o = s.nodes.find((n) => n.kind === 'outcrop')!;
    expect(placeBuilding(s, 'quarry', o.x, o.y, 0)).toMatch(/in the way|map/);
    expect(placeBuilding(s, 'quarry', 0, 0, 0)).not.toBeNull();
    const next = findPose(s, 'quarry', { near: [o.x, o.y] });
    if (next) {
      expect(Math.hypot(next.x - o.x, next.y - o.y)).toBeLessThan(2.5);
      expect(placeBuilding(s, 'quarry', next.x, next.y, next.rot)).toBeNull();
    }
  });
});

describe('saves', () => {
  it('round-trip what was gathered and unlocked', () => {
    const s = fresh();
    s.gathered.wood = 12;
    s.gathered.stone = 31;
    checkUnlocks(s);
    const back = deserialize(serialize(s));
    expect(back.gathered).toEqual(s.gathered);
    expect(back.unlocked).toEqual(s.unlocked);
    expect(back.built).toEqual(s.built);
  });

  it('give an old save everything it already had, and no quarry yet', () => {
    const s = createInitialState(1);
    const old = JSON.parse(serialize(s));
    old.version = 4;
    delete old.state.gathered;
    delete old.state.built;
    delete old.state.unlocked;
    old.state.nodes = old.state.nodes.filter((n: GameNode) => n.kind !== 'outcrop');
    const back = deserialize(JSON.stringify(old));
    for (const k of ['woodcutterHut', 'storehouse', 'street'] as const) expect(isUnlocked(back, k)).toBe(true);
    expect(isUnlocked(back, 'quarry')).toBe(false);
    expect(back.nodes.filter((n) => n.kind === 'outcrop')).toHaveLength(balance.nodes.outcrop.count);
    expect(back.gathered).toEqual({});
  });
});
