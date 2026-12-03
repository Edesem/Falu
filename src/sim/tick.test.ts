import { createInitialState } from './state';
import { advanceDay, dailyFoodNeed } from './tick';

describe('eating', () => {
  it('14 starting villagers need 12.5 food a day (adults and elders 1, children 0.5)', () => {
    expect(dailyFoodNeed(createInitialState())).toBe(12.5);
  });

  it('advancing a day moves the clock forward by one', () => {
    const state = createInitialState();
    advanceDay(state);
    expect(state.day).toBe(1);
  });

  it('everyone eats every day', () => {
    const state = createInitialState();
    for (const v of state.villagers) v.job = 'idle';
    advanceDay(state);
    expect(state.resources.food).toBeCloseTo(300 - 12.5);
  });

  it('food never drops below zero', () => {
    const state = createInitialState();
    for (const v of state.villagers) v.job = 'idle';
    state.resources.food = 5;
    advanceDay(state);
    expect(state.resources.food).toBe(0);
  });

  it('a year passes: idle villagers eat 1,500 food, as the design table says', () => {
    const state = createInitialState();
    for (const v of state.villagers) v.job = 'idle';
    state.resources.food = 10_000;
    for (let i = 0; i < 120; i++) advanceDay(state);
    expect(state.day).toBe(120);
    expect(10_000 - state.resources.food).toBeCloseTo(1500);
  });
});

describe('ageing', () => {
  it('everyone is one year older when a new year starts', () => {
    const state = createInitialState();
    const marton = state.villagers.find((v) => v.name === 'Márton')!;
    for (let i = 0; i < 119; i++) advanceDay(state);
    expect(marton.age).toBe(14);
    advanceDay(state);
    expect(marton.age).toBe(15);
  });
});
