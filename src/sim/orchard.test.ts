import { dayYield } from './jobs';
import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { YEAR_DAYS } from './calendar';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { daysToMature, isMature } from './vintage';
import { sharedPlace } from './workShare';
import { planWorkshops, productsEaten, stockOf, visibleProducts, workshopStatus, workshopStocks } from './workshops';

const D = balance.daysPerSeason;
const MATURE = balance.orchard.matureYears * YEAR_DAYS;
/** A summer day late enough for an orchard built on day 0 to be grown. */
const SUMMER = MATURE + D;

/** A village with an orchard built `ageDays` ago, whose adults are idle but for `growers` (and `distillers` at a still). */
function orchardVillage(growers: number, ageDays = MATURE, distillers = 0): GameState {
  const s = createFullVillage();
  s.day = SUMMER;
  s.location = ''; // no region bonus
  s.folkRegion = undefined;
  addBuilding(s, 'orchard', { x: 14, y: 14, rot: 0 }, { done: true }).built = { day: s.day - ageDays };
  if (distillers > 0) addBuilding(s, 'still', { x: 20, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('orchard', 'still');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, growers).forEach((v) => (v.job = 'fruitGrower'));
  adults.slice(growers, growers + distillers).forEach((v) => (v.job = 'distiller'));
  for (const v of adults) v.skills = {};
  s.resources.food = 200;
  s.resources.wood = 200;
  return s;
}

const picked = (s: GameState) => workshopStatus(s, 'fruitGrower').batches;

describe('the orchard', () => {
  it('has two places, and gives fruit in summer and autumn only', () => {
    const at = (season: number) => {
      const s = orchardVillage(1);
      s.day = MATURE + season * D;
      return workshopStatus(s, 'fruitGrower').wanted;
    };
    expect(jobCapacity(orchardVillage(1), 'fruitGrower')).toBe(2);
    expect(at(0)).toBe(0);
    expect(at(1)).toBeGreaterThan(0);
    expect(at(2)).toBeCloseTo(at(1) * 1.5);
    expect(at(3)).toBe(0);
  });

  it('lets a grower work 2 batches a day in summer and 3 in autumn, 4 and 6 fruit', () => {
    const s = orchardVillage(1);
    expect([dayYield(s, 'fruitGrower', 'summer'), dayYield(s, 'fruitGrower', 'autumn')]).toEqual([2, 3]);
    expect(balance.workshops.fruitGrower.outputs).toEqual({ fruit: 2 });
  });

  it('gives 40% from young trees and the whole crop once they are 2 years old', () => {
    expect(picked(orchardVillage(1, 0))).toBeCloseTo(picked(orchardVillage(1, MATURE)) * 0.4);
    expect(picked(orchardVillage(1, MATURE - 1))).toBeCloseTo(picked(orchardVillage(1, 0)));
    const young = orchardVillage(1, 0).buildings.find((b) => b.kind === 'orchard')!;
    const s = orchardVillage(1, 0);
    expect(isMature(s, young)).toBe(false);
    expect(daysToMature(s, s.buildings.find((b) => b.kind === 'orchard')!)).toBe(MATURE);
  });

  it('fills the oldest orchard first', () => {
    const s = orchardVillage(2, 0);
    const old = addBuilding(s, 'orchard', { x: 14, y: 22, rot: 0 }, { done: true });
    old.built = { day: 0 };
    for (const v of s.villagers.filter((x) => x.job === 'fruitGrower')) expect(sharedPlace(s, v, 'fruitGrower', 'orchard')!.building).toBe(old);
  });

  it('keeps the fruit out of the stock bar, and nobody eats it', () => {
    const s = orchardVillage(1);
    advanceDay(s);
    expect(stockOf(s, 'fruit')).toBeGreaterThan(0);
    expect(visibleProducts(s)).not.toContain('fruit');
    expect(productsEaten(s, 10, { fruit: 100 })).toEqual({});
  });

  it('turns the day’s fruit into pálinka the same day', () => {
    const s = orchardVillage(2, MATURE, 1);
    expect(stockOf(s, 'fruit')).toBe(0); // only today's picking can feed the still
    const { batches } = planWorkshops(s, workshopStocks(s)).status.distiller;
    expect(batches).toBeGreaterThan(0);
    advanceDay(s);
    expect(stockOf(s, 'palinka')).toBeCloseTo(batches, 2);
    expect(visibleProducts(s)).toContain('palinka');
  });

  it('takes fruit and wood for each pálinka, twice as fast in winter', () => {
    const at = (day: number) => {
      const s = orchardVillage(0, MATURE, 1);
      s.day = day;
      s.products.fruit = 100;
      return workshopStatus(s, 'distiller').wanted;
    };
    expect(at(MATURE + 3 * D)).toBeCloseTo(2 * at(MATURE + D));
    expect(balance.workshops.distiller.inputs).toEqual({ fruit: 4, wood: 1 });
  });

  it('a village in Maros-Küküllő or Szilágyság picks a quarter more', () => {
    const at = (location: string) => {
      const s = orchardVillage(1);
      s.location = location;
      return planWorkshops(s, workshopStocks(s)).made.fruit;
    };
    expect(at('Maros-Küküllő')).toBeCloseTo(at('') * 1.25);
    expect(at('Szilágyság')).toBeCloseTo(at('') * 1.25);
  });
});
