import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { heatAndFeed } from './winter';
import { outputsOf, recipes, stockOf, visibleProducts, workshopStatus } from './workshops';

/** A village with a fish pond whose adults are idle but for `keepers`. */
function pondVillage(keepers: number): GameState {
  const s = createFullVillage();
  addBuilding(s, 'fishPond', { x: 14, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('fishPond');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, keepers).forEach((v) => {
    v.job = 'pondKeeper';
    v.skills = {};
  });
  s.resources.wood = 200;
  s.resources.food = 200;
  return s;
}

const D = balance.daysPerSeason;

describe('keeping a fish pond', () => {
  it('has two places, and the keeper brings in dried fish from nothing', () => {
    const s = pondVillage(1);
    expect(jobCapacity(s, 'pondKeeper')).toBe(2);
    const { batches } = workshopStatus(s, 'pondKeeper');
    expect(batches).toBeGreaterThan(0);
    s.resources.food = 200;
    advanceDay(s);
    expect(stockOf(s, 'fish')).toBeGreaterThan(0);
    expect(visibleProducts(s)).toContain('fish');
  });

  it('gives most in autumn and least in winter', () => {
    const wanted = [0, 1, 2, 3].map((season) => {
      const s = pondVillage(1);
      s.day = season * D;
      return workshopStatus(s, 'pondKeeper').wanted;
    });
    const [spring, summer, autumn, winter] = wanted;
    expect(summer).toBeCloseTo(spring);
    expect(autumn).toBeCloseTo(2 * spring);
    expect(winter).toBeCloseTo(spring / 2);
  });

  it('is easier in Mezőség and Barcaság', () => {
    for (const location of ['Mezőség', 'Barcaság']) {
      const s = pondVillage(1);
      s.location = location;
      expect(outputsOf(s, recipes().pondKeeper, 'pondKeeper').fish).toBeCloseTo(1.25);
    }
  });

  it('a keeper feeds no more people over a year than a fisher does', () => {
    const year = (perDay: Record<string, number>) => Object.values(perDay).reduce((a, b) => a + b, 0);
    expect(year(balance.jobs.pondKeeper.perDay) * balance.products.fish.foodValue).toBeLessThanOrEqual(year(balance.jobs.fisher.perDay));
  });

  it('is eaten by hungry families only after food, bread and cheese', () => {
    const s = pondVillage(0);
    s.progression.taken.push('bakery', 'dairy');
    const fed = (food: number, bread: number, cheese: number) => {
      const c = structuredClone(s);
      c.resources.food = food;
      Object.assign(c.products, { bread, cheese, fish: 100 });
      heatAndFeed(c);
      return 100 - c.products.fish;
    };
    expect(fed(1000, 0, 0)).toBe(0);
    expect(fed(0, 1000, 0)).toBe(0);
    expect(fed(0, 0, 1000)).toBe(0);
    expect(fed(0, 1, 1)).toBeGreaterThan(0);
  });
});
