/*
 * What things take in real play, worked out from the balance numbers (see "What things take" in docs/game-design.md).
 * The unit is one grown-up's minutes at normal speed, so a cost and the income that pays for it are always compared.
 */
import balance from './balance.json';
import { effectiveBuildingCost } from './cultures';
import { addBuilding } from './building';
import { createFullVillage, type GameState } from './state';
import { DAYLIGHT_SECONDS_PER_DAY, WORK_DAY } from './orders';
import { advanceDay } from './tick';

/** Seconds of work in a day, and of the walk out and back to a tree 8 units off. */
const WORK_SECONDS = WORK_DAY.leaveWork * DAYLIGHT_SECONDS_PER_DAY;
const WALK_SECONDS = 16 / (balance.orders.walkUnitsPerDay / DAYLIGHT_SECONDS_PER_DAY);
/** Wood one grown-up brings home by hand in a day outside winter. */
const handWoodPerDay = () => {
  const { carry, secondsPerUnit } = balance.orders.gather.tree;
  return (WORK_SECONDS * carry) / (carry * secondsPerUnit + WALK_SECONDS);
};
const minutesOfWood = (wood: number) => (wood / handWoodPerDay()) * (WORK_SECONDS / 60);
const jobPerDay = (job: 'woodcutter' | 'reedCutter' | 'clayDigger' | 'miner') => balance.jobs[job].perDay.summer;
const HOUR = 3600 / balance.secondsPerDay; // in days

const withHouses = (n: number): GameState => {
  const s = createFullVillage(6);
  s.buildings = s.buildings.filter((b) => b.kind !== 'house');
  for (let i = 0; i < n; i++) addBuilding(s, 'house', { x: 0, y: 0, rot: 0 }, { done: true });
  return s;
};

describe('wood is worth something', () => {
  it('takes one gatherer several days to fill the stores', () => {
    expect(balance.storage.base / handWoodPerDay()).toBeGreaterThan(3);
  });
  it('makes a place at the woodcutter’s hut worth taking: at least a quarter of what the same hands chop by order', () => {
    expect(jobPerDay('woodcutter') / handWoodPerDay()).toBeGreaterThan(0.25);
  });
  it('asks 3 to 7 minutes of one gatherer for the wood of a house', () => {
    const minutes = minutesOfWood(balance.buildings.house.cost.wood);
    expect(minutes).toBeGreaterThanOrEqual(3);
    expect(minutes).toBeLessThanOrEqual(7);
  });
  it.each(balance.houseUpgrades.list.filter((u) => u.cost.wood))('asks at least 1½ minutes of one gatherer for the wood of a $label', (u) => {
    expect(minutesOfWood(u.cost.wood!)).toBeGreaterThanOrEqual(1.5);
  });
});

describe('a place at the quarry', () => {
  it('brings in more stone than the same hands break by order', () => {
    const { carry, secondsPerUnit } = balance.orders.gather.stone;
    expect(jobPerDay('miner')).toBeGreaterThan((WORK_SECONDS * carry) / (carry * secondsPerUnit + WALK_SECONDS));
  });
});

describe('a house is a project', () => {
  /** Days of one plain worker for every material and the building of the `n`th house. */
  const workerDays = (n: number) => {
    const c = effectiveBuildingCost(withHouses(n - 1), 'house');
    return c.wood! / jobPerDay('woodcutter') + c.reed! / jobPerDay('reedCutter') + c.clay! / jobPerDay('clayDigger') + c.stone! / jobPerDay('miner') + balance.buildings.house.buildPoints / balance.orders.buildPointsPerSecond / WORK_SECONDS;
  };
  it('takes one worker 10 to 20 days in the early village', () => {
    expect(workerDays(5)).toBeGreaterThan(10);
    expect(workerDays(5)).toBeLessThan(20);
  });
  it('takes a pair of hands minutes, not seconds, to raise', () => {
    const seconds = balance.buildings.house.buildPoints / balance.orders.buildPointsPerSecond;
    expect(seconds).toBeGreaterThanOrEqual(80);
    expect(seconds).toBeLessThanOrEqual(120);
  });
  it('costs the same up to the free houses, then more with every one, up to a limit', () => {
    const G = balance.house.growth;
    const wood = (n: number) => effectiveBuildingCost(withHouses(n), 'house').wood!;
    const base = balance.buildings.house.cost.wood;
    expect(wood(1)).toBe(base);
    expect(wood(G.freeHouses)).toBe(base);
    expect(wood(G.freeHouses + 1)).toBe(Math.round(base * (1 + G.perHouse)));
    expect(wood(G.freeHouses + 10)).toBe(Math.round(base * (1 + 10 * G.perHouse)));
    expect(wood(200)).toBe(Math.round(base * G.max));
  });
  it('leaves other buildings at their own price however big the village is', () => {
    expect(effectiveBuildingCost(withHouses(60), 'field')).toEqual(balance.buildings.field.cost);
  });
  it('can always be paid from the plain stores, the dearest large house included', () => {
    const cost = effectiveBuildingCost(withHouses(200), 'house', { size: 'large', roof: 'shingle', porch: true, shutters: '#000' });
    for (const n of Object.values(cost)) expect(n).toBeLessThanOrEqual(balance.storage.base + balance.buildings.storehouse.storage);
  });
});

describe('lives and trees pass while you play', () => {
  const S = balance.daysPerSeason;
  it('grows a planted tree, and a felled one beside forest, in two seasons', () => {
    expect(balance.nodes.plant.cuttableYears * 4).toBe(2);
    expect(balance.nodes.tree.regrowYears * 4).toBe(2);
  });
  it('brings a newborn of age in three seasons (about three hours)', () => {
    const seasons = Math.ceil(balance.comingOfAgeYears / balance.childYearsPerSeason);
    expect(seasons).toBe(3);
    expect((seasons * S) / HOUR).toBeLessThanOrEqual(3);
  });
  it.each([3, 6, 22])('shows births, a coming of age and a death in the first year of a full village (seed %i)', (seed) => {
    const s = createFullVillage(seed);
    for (let d = 0; d < 4 * S; d++) {
      s.resources.food = s.resources.wood = 400;
      advanceDay(s);
    }
    const told = (re: RegExp) => s.log.filter((l) => re.test(l.text)).length;
    expect(told(/was born to/)).toBeGreaterThanOrEqual(1);
    expect(told(/come of age/)).toBeGreaterThanOrEqual(1);
    expect(told(/passed away/)).toBeGreaterThanOrEqual(1);
  }, 30_000); // a year of the whole daily pipeline
  it('keeps families going: a village left to itself for four years still has young and old', () => {
    const s = createFullVillage(6);
    for (let d = 0; d < 16 * S; d++) {
      s.resources.food = s.resources.wood = 400;
      advanceDay(s);
    }
    expect(s.villagers.length).toBeGreaterThanOrEqual(8);
    expect(s.villagers.some((v) => v.age < balance.comingOfAgeYears)).toBe(true);
  }, 30_000); // four years of the whole daily pipeline
});
