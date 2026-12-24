import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { activePerks } from './cultures';
import { ruleModifier } from './progression';
import { createFullVillage, type GameState } from './state';
import { advanceDay, dailyDelta } from './tick';
import { dailyHeatingNeed, spoilFood } from './winter';
import { stockOf, visibleProducts, workshopStatus } from './workshops';

/** A village with a salt works whose adults are idle but for `boilers`, with plenty in store. */
function saltVillage(boilers: number): GameState {
  const s = createFullVillage();
  addBuilding(s, 'saltWorks', { x: 14, y: 14, rot: 0 }, { done: true });
  s.progression.taken.push('saltWorks');
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  adults.slice(0, boilers).forEach((v) => {
    v.job = 'saltBoiler';
    v.skills = {};
  });
  s.resources.wood = 200;
  s.resources.food = 200;
  return s;
}

/** What the day's spoilage would take from the food with no salt at all. */
const plainSpoil = (s: GameState) => s.resources.food * balance.spoilagePerDay * activePerks(s).spoilageFactor * ruleModifier(s, 'spoilageMultiplier');

describe('boiling salt', () => {
  it('two places at the works, and each batch turns 2 wood into 2 salt', () => {
    const s = saltVillage(1);
    expect(jobCapacity(s, 'saltBoiler')).toBe(2);
    const status = workshopStatus(s, 'saltBoiler');
    expect(status.batches).toBeGreaterThan(0);
    s.resources.food = 0; // nothing to preserve, so none of the day's salt is used
    advanceDay(s);
    expect(stockOf(s, 'salt')).toBeCloseTo(status.batches * 2, 5);
    expect(visibleProducts(s)).toContain('salt');
  });

  it('never takes the wood for today’s fires', () => {
    const s = saltVillage(2);
    s.day = balance.daysPerSeason * 3; // winter: the houses burn wood
    s.resources.wood = dailyHeatingNeed(s);
    const status = workshopStatus(s, 'saltBoiler');
    expect(dailyHeatingNeed(s)).toBeGreaterThan(0);
    expect(status.batches).toBe(0);
    expect(status.reason).toBe('the wood is needed for the fires');
  });

  it('a top bar forecast that agrees with the day', () => {
    const s = saltVillage(2);
    s.products.salt = 5;
    const delta = dailyDelta(s);
    const before = stockOf(s, 'salt');
    advanceDay(s);
    expect(stockOf(s, 'salt') - before).toBeCloseTo(delta.salt, 5);
  });
});

describe('salt preserves food', () => {
  const { saves, foodPerSalt } = balance.preserving;

  it('saves half of the day’s spoilage while the salt lasts', () => {
    const s = saltVillage(0);
    s.products.salt = 100;
    const plain = plainSpoil(s);
    expect(spoilFood(s)).toBeCloseTo(plain * (1 - saves), 8);
    expect(s.resources.food).toBeCloseTo(200 - plain * (1 - saves), 8);
    expect(s.products.salt).toBeCloseTo(100 - (plain * saves) / foodPerSalt, 8);
  });

  it('saves only as much as the salt there is can preserve', () => {
    const s = saltVillage(0);
    const plain = plainSpoil(s);
    const salt = (plain * saves) / foodPerSalt / 4;
    s.products.salt = salt;
    expect(spoilFood(s)).toBeCloseTo(plain - salt * foodPerSalt, 8);
    expect(s.products.salt).toBeCloseTo(0, 8);
  });

  it('changes nothing with no salt', () => {
    const s = saltVillage(0);
    const plain = plainSpoil(s);
    expect(spoilFood(s)).toBeCloseTo(plain, 8);
    expect(s.resources.food).toBeCloseTo(200 - plain, 8);
    expect(s.products.salt).toBeUndefined();
  });
});
