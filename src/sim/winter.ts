import balance from './balance.json';
import { calendarOf } from './calendar';
import { ageGroupOf, type Family, type GameState } from './state';

function houseOf(state: GameState, f: Family) {
  return state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === f.id);
}

function heatPerHouse(state: GameState): number {
  return calendarOf(state.day).season === 'winter' ? balance.heating.winter : balance.heating.other;
}

export function dailyHeatingNeed(state: GameState): number {
  return state.families.filter((f) => houseOf(state, f)).length * heatPerHouse(state);
}

const FOOD = { adult: balance.food.perAdult, elder: balance.food.perElder, child: balance.food.perChild };

export function familyFoodNeed(state: GameState, f: Family): number {
  return state.villagers.filter((v) => v.familyId === f.id).reduce((s, v) => s + FOOD[ageGroupOf(v)], 0);
}

/** Heats houses and feeds families from the shared stores; whoever has suffered longest goes first. */
export function heatAndFeed(state: GameState): { eaten: number; burned: number } {
  const order = [...state.families].sort((a, b) => b.hardshipDays - a.hardshipDays || a.id - b.id);
  const heat = heatPerHouse(state);
  let eaten = 0;
  let burned = 0;
  for (const f of order) {
    if (houseOf(state, f)) {
      f.cold = state.resources.wood + 1e-9 < heat;
      if (!f.cold) {
        state.resources.wood -= heat;
        burned += heat;
      }
    } else {
      f.cold = false;
    }
    const need = familyFoodNeed(state, f);
    const got = Math.min(need, state.resources.food);
    state.resources.food -= got;
    eaten += got;
    f.hungry = got + 1e-9 < need;
  }
  state.resources.wood = Math.max(0, state.resources.wood);
  state.resources.food = Math.max(0, state.resources.food);
  return { eaten, burned };
}

export function spoilFood(state: GameState): number {
  const spoiled = state.resources.food * balance.spoilagePerDay;
  state.resources.food -= spoiled;
  return spoiled;
}

/** Counts the days in a row each family has been cold or hungry. */
export function updateHardship(state: GameState): void {
  for (const f of state.families) {
    if (f.cold || f.hungry) f.hardshipDays += 1;
    else f.hardshipDays = 0;
  }
}
