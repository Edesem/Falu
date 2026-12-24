import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { cancelHouseUpgrade, housePrice, upgradeHouse } from './houseUpgrades';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { dailyHeatingNeed } from './winter';
import { stockOf, visibleProducts, workshopStatus } from './workshops';

const D = balance.daysPerSeason;

/** A village with a carver's workshop whose adults are idle but for `carvers`, with plenty in store. */
function carvingVillage(carvers: number): GameState {
  const s = createFullVillage();
  addBuilding(s, 'carverWorkshop', { x: 14, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('carving', 'carvedGate');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, carvers).forEach((v) => {
    v.job = 'carver';
    v.skills = {};
  });
  s.resources.wood = 200;
  s.resources.food = 200;
  return s;
}

const houseOf = (s: GameState) => s.buildings.find((b) => b.kind === 'house' && b.done)!;

describe('carving', () => {
  it('has two places, and turns 3 wood into a carving', () => {
    const s = carvingVillage(1);
    s.location = ''; // no region bonus
    expect(jobCapacity(s, 'carver')).toBe(2);
    const { batches } = workshopStatus(s, 'carver');
    expect(batches).toBeGreaterThan(0);
    advanceDay(s);
    expect(stockOf(s, 'carving')).toBeCloseTo(batches, 1);
    expect(visibleProducts(s)).toContain('carving');
  });

  it('goes twice as fast in winter', () => {
    const at = (day: number) => {
      const s = carvingVillage(1);
      s.day = day;
      return workshopStatus(s, 'carver').wanted;
    };
    expect(at(3 * D)).toBeCloseTo(2 * at(D));
  });

  it('stops when the wood is needed for today’s fires', () => {
    const s = carvingVillage(2);
    s.day = 3 * D;
    s.resources.wood = dailyHeatingNeed(s);
    expect(workshopStatus(s, 'carver')).toMatchObject({ batches: 0, reason: 'the wood is needed for the fires' });
  });
});

describe('a carved gate paid in carvings', () => {
  it('takes 2 carvings instead of the wood, and gives them back when called off', () => {
    const s = carvingVillage(0);
    s.products.carving = 3;
    const house = houseOf(s);
    expect(housePrice(s, 'carvedGate')).toEqual({ carving: 2 });
    expect(upgradeHouse(s, house.id, 'carvedGate')).toBeNull();
    expect(s.products.carving).toBe(1);
    expect(s.resources.wood).toBe(200);
    expect(cancelHouseUpgrade(s, house.id)).toBeNull();
    expect(s.products.carving).toBe(3);
    expect(s.resources.wood).toBe(200);
  });

  it('takes the wood with fewer than 2 carvings', () => {
    const s = carvingVillage(0);
    s.products.carving = 1.9;
    expect(upgradeHouse(s, houseOf(s).id, 'carvedGate')).toBeNull();
    expect(s.products.carving).toBe(1.9);
    expect(s.resources.wood).toBe(130);
  });

  it('can be had with carvings when there is no wood', () => {
    const s = carvingVillage(0);
    s.resources.wood = 0;
    s.products.carving = 2;
    expect(upgradeHouse(s, houseOf(s).id, 'carvedGate')).toBeNull();
  });

  it('gives back the wood for an upgrade ordered before the price was kept', () => {
    const s = carvingVillage(0);
    const house = houseOf(s);
    house.upgrade = { id: 'carvedGate', progress: 0, required: 75 };
    s.products.carving = 5;
    cancelHouseUpgrade(s, house.id);
    expect(s.resources.wood).toBe(270);
    expect(s.products.carving).toBe(5);
  });
});
