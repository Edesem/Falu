/**
 * What the families need each day: meals and fires. A leaf module, so that the work modules can set the
 * families' share aside without importing `winter.ts`, which uses them in turn.
 */
import balance from './balance.json';
import { calendarOf } from './calendar';
import { folkRegionHeating } from './folkRegions';
import { activeFamilies, ageGroupOf, type Family, type GameState } from './state';
import type { Building } from './map';
import { isWorn } from './upkeep';

export function houseOf(state: GameState, f: Family) {
  return state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === f.id);
}

/** What one house burns on a winter day, more where winters are hard. */
export function winterHeatPerHouse(state: GameState): number {
  return balance.heating.winter * folkRegionHeating(state);
}

export function heatPerHouse(state: GameState): number {
  return calendarOf(state.day).season === 'winter' ? winterHeatPerHouse(state) : balance.heating.other;
}

/** What this house burns today: a worn one lets the winter in, and takes more wood. */
export function heatOf(state: GameState, house: Building): number {
  const drafty = calendarOf(state.day).season === 'winter' && isWorn(state, house);
  return heatPerHouse(state) * (drafty ? 1 + balance.upkeep.extraHeat : 1);
}

/** The wood all the families' houses burn today. */
function housesHeatNeed(state: GameState): number {
  return activeFamilies(state).reduce((sum, f) => {
    const house = houseOf(state, f);
    return house ? sum + heatOf(state, house) : sum;
  }, 0);
}

/** Wood the finished spinning houses burn on a day: only in winter, one fire each. */
export function fonoHeatNeed(state: GameState): number {
  if (calendarOf(state.day).season !== 'winter') return 0;
  return state.buildings.filter((b) => b.kind === 'spinningHouse' && b.done).length * balance.fono.heatPerDay;
}

/**
 * Whether the stores can heat the spinning house today, after the houses: used by the day's work, which comes
 * before the heating, so cloth is spun on the first winter day too and the forecast sees it.
 */
export function fonoCanHeat(state: GameState, extraWood = 0): boolean {
  const need = fonoHeatNeed(state);
  return need > 0 && state.resources.wood + extraWood + 1e-9 >= housesHeatNeed(state) + need;
}

export function dailyHeatingNeed(state: GameState): number {
  return housesHeatNeed(state) + fonoHeatNeed(state);
}

const FOOD = { adult: balance.food.perAdult, elder: balance.food.perElder, child: balance.food.perChild };

export function familyFoodNeed(state: GameState, f: Family): number {
  return state.villagers.filter((v) => v.familyId === f.id).reduce((s, v) => s + FOOD[ageGroupOf(v)], 0);
}

/** The food the whole village eats in a day. */
export function dailyFoodNeed(state: GameState): number {
  return state.villagers.reduce((sum, v) => sum + FOOD[ageGroupOf(v)], 0);
}
