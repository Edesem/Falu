import balance from './balance.json';
import { createFullVillage } from './state';
import { advanceDay, dailyFoodNeed } from './tick';

describe('eating', () => {
  it('14 starting villagers need 12.5 food a day (adults and elders 1, children 0.5)', () => {
    expect(dailyFoodNeed(createFullVillage())).toBe(12.5);
  });

  it('advancing a day moves the clock forward by one', () => {
    const state = createFullVillage();
    advanceDay(state);
    expect(state.day).toBe(1);
  });

  it('everyone eats every day', () => {
    const state = createFullVillage();
    for (const v of state.villagers) v.job = 'idle';
    advanceDay(state);
    expect(state.lastDay!.eaten).toBeCloseTo(12.5);
  });

  it('food never drops below zero', () => {
    const state = createFullVillage();
    for (const v of state.villagers) v.job = 'idle';
    state.resources.food = 5;
    advanceDay(state);
    expect(state.resources.food).toBe(0);
  });

  it('a season passes: idle villagers eat 12.5 food a day, as the design table says', () => {
    const state = createFullVillage();
    for (const v of state.villagers) {
      v.job = 'idle';
      v.spouseId = undefined; // no babies, so the table's numbers hold
    }
    let eaten = 0;
    for (let i = 0; i < balance.daysPerSeason; i++) {
      state.resources.food = 400; // keep stores topped up, below the storage cap
      state.resources.wood = 400;
      advanceDay(state);
      eaten += state.lastDay!.eaten;
    }
    expect(state.day).toBe(balance.daysPerSeason);
    expect(eaten).toBeCloseTo(12.5 * balance.daysPerSeason);
  });
});

describe('ageing', () => {
  it('everyone is a little older each season: a child of 14 comes of age when the next one starts', () => {
    const state = createFullVillage();
    const marton = state.villagers.find((v) => v.name === 'Márton')!;
    for (let i = 0; i < balance.daysPerSeason - 1; i++) advanceDay(state);
    expect(marton.age).toBe(14);
    advanceDay(state);
    expect(marton.age).toBe(15);
  });

  it('children grow up in a few seasons, but stop at coming of age', () => {
    const state = createFullVillage();
    const child = state.villagers.find((v) => v.age === 9)!;
    const before = child.age;
    const adult = state.villagers.find((v) => v.age >= 20 && v.age < 59)!;
    const adultBefore = adult.age;
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(state);
    expect(child.age).toBe(before + balance.childYearsPerSeason);
    expect(adult.age).toBe(adultBefore + balance.adultYearsPerSeason);
    child.age = 14;
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(state);
    expect(child.age).toBe(15);
  });
});

describe('dailyDelta', () => {
  it('is production minus food eaten, for the top bar', async () => {
    const { dailyDelta } = await import('./tick');
    const state = createFullVillage();
    for (const v of state.villagers) v.job = 'idle';
    state.villagers.find((v) => v.name === 'Ion')!.job = 'fisher';
    state.villagers.find((v) => v.name === 'Ion')!.skills = {};
    const d = dailyDelta(state);
    expect(d.food).toBeCloseTo(2 - 12.5 - (300 + 2 - 12.5) * 0.003); // production − eating − spoilage of what is left
    expect(d.wood).toBeCloseTo(-4); // 4 houses × 1 heating outside winter
  });
});

describe('dailyDelta storage clamp', () => {
  it('never forecasts more than the stores have room for, after production, meals and heating', async () => {
    const { dailyDelta } = await import('./tick');
    const { storageCap } = await import('./building');
    const state = createFullVillage();
    for (const v of state.villagers) v.job = 'woodcutter';
    const room = 5;
    state.resources.wood = storageCap(state) - room;
    expect(dailyDelta(state).wood).toBeLessThanOrEqual(room + 1e-9);
    state.resources.wood = storageCap(state);
    expect(dailyDelta(state).wood).toBeLessThanOrEqual(1e-9);
  });
});
