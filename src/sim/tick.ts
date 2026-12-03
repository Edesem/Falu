import balance from './balance.json';
import { ageGroupOf, type GameState } from './state';

const FOOD_PER_GROUP = {
  adult: balance.food.perAdult,
  elder: balance.food.perElder,
  child: balance.food.perChild,
};

export function dailyFoodNeed(state: GameState): number {
  return state.villagers.reduce((sum, v) => sum + FOOD_PER_GROUP[ageGroupOf(v)], 0);
}

export function advanceDay(state: GameState): void {
  state.resources.food = Math.max(0, state.resources.food - dailyFoodNeed(state));
  state.day += 1;
  if (state.day % (balance.daysPerSeason * 4) === 0) {
    for (const v of state.villagers) v.age += 1;
  }
}
