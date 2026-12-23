import { revealWalkedDay } from './sight';
import { wanderFlock } from './flock';
import { recoverWear, wearWalkedDay } from './wear';
import balance from './balance.json';
import { calendarOf } from './calendar';
import { activePerks } from './cultures';
import { checkGoals, expireGoals, fillGoals } from './goals';
import { decayFame } from './fame';
import { openMarket } from './market';
import { storageCap } from './building';
import { busyToday, returnLent, rollEvent } from './events';
import { askToSettle, assignHouses, holdDueFestivals, updateNextFestival } from './festival';
import { dailyGrain, dailyProduction, fonoWarmToday, gainSkill } from './jobs';
import { winterEvening } from './fono';
import { regrowForests } from './nodes';
import { wakeInCamps } from './positions';
import { dailyGathering, nightStartOf, runOrders, startDay, stepWork } from './orders';
import { arriveAtPlaces, dailyPlaces, noticePlaces } from './places';
import { startSeason } from './seasons';
import { activeFamilies, ageGroupOf, RESOURCES, type GameState, type Resources } from './state';
import { checkTier, ruleModifier } from './progression';
import { updateDecor } from './decor';
import { dailyHeatingNeed, fonoCanHeat, heatAndFeed, spoilFood, updateHardship } from './winter';
import { addStock, isProduct, planWorkshops, productDefs, productsEaten, productSpoilage, runWorkshops, spoilProducts, stockOf, workshopStocks } from './workshops';

const FOOD_PER_GROUP = {
  adult: balance.food.perAdult,
  elder: balance.food.perElder,
  child: balance.food.perChild,
};

export function dailyFoodNeed(state: GameState): number {
  return state.villagers.reduce((sum, v) => sum + FOOD_PER_GROUP[ageGroupOf(v)], 0);
}

/** A resource's change per day, or a product's (workshop outputs minus inputs, minus spoilage). */
export type Delta = Resources & Record<string, number>;

/** Expected change per day for each resource and product (shown in the top bar). */
export function dailyDelta(state: GameState): Delta {
  // Like advanceDay, the day's work sees the forest after overnight regrowth; only the trees are copied, so the real ones stay.
  const day = { ...state, nodes: state.nodes.map((n) => (n.kind === 'tree' ? { ...n } : n)) };
  regrowForests(day);
  const produced = dailyProduction(day);
  const gathered = dailyGathering(day);
  const delta = Object.fromEntries(RESOURCES.map((r) => [r, (produced[r] ?? 0) + (gathered[r] ?? 0)])) as Delta;
  // Workshops run after the day's work, on what the stores then hold, as in advanceDay.
  const grain = dailyGrain(day);
  if (grain > 0 && isProduct('grain')) delta.grain = grain;
  const workshops = planWorkshops(state, workshopStocks(state, { ...Object.fromEntries(RESOURCES.map((r) => [r, delta[r]])), grain: delta.grain ?? 0 }), fonoWarmToday(day));
  for (const [id, n] of Object.entries(workshops.made)) delta[id] = (delta[id] ?? 0) + n;
  for (const [id, n] of Object.entries(workshops.used)) delta[id] = (delta[id] ?? 0) - n;
  // Bread covers what the food falls short of at its own value, as at the table in `heatAndFeed`.
  const need = dailyFoodNeed(state);
  const short = Math.max(0, need - Math.max(0, state.resources.food + delta.food));
  const bread = isProduct('bread') ? Math.min(Math.max(0, stockOf(state, 'bread') + (delta.bread ?? 0)), short / balance.food.breadValue) : 0;
  if (bread > 0) delta.bread = (delta.bread ?? 0) - bread;
  // Then the products that count as food (cheese) cover what is still short, as in `heatAndFeed`; fed before the day's spoilage.
  let cheeseWorth = 0;
  const stillShort = short - bread * balance.food.breadValue;
  if (stillShort > 1e-9) {
    const avail = Object.fromEntries(Object.keys(productDefs()).map((id) => [id, Math.max(0, stockOf(state, id) + (delta[id] ?? 0))]));
    for (const [id, n] of Object.entries(productsEaten(state, stillShort, avail))) {
      delta[id] = (delta[id] ?? 0) - n;
      cheeseWorth += n * (productDefs()[id].foodValue ?? 0);
    }
  }
  for (const id of Object.keys(productDefs())) {
    // Spoilage takes a share of what is left at the end of the day.
    const left = Math.max(0, stockOf(state, id) + (delta[id] ?? 0));
    if (left > 0 || id in delta) delta[id] = (delta[id] ?? 0) - productSpoilage(left, id);
  }
  delta.food -= need - bread * balance.food.breadValue - cheeseWorth;
  // Spoilage hits what is left after the day's harvest and meals, as in advanceDay.
  const leftover = Math.max(0, state.resources.food + delta.food);
  delta.food -= leftover * balance.spoilagePerDay * activePerks(state).spoilageFactor * ruleModifier(state, 'spoilageMultiplier');
  delta.wood -= dailyHeatingNeed(state);
  // advanceDay caps the stores after the day's harvest, meals and heating, so no stock can rise by more than its room.
  const cap = storageCap(state);
  for (const r of RESOURCES) if (r !== 'coins') delta[r] = Math.min(delta[r], Math.max(0, cap - state.resources[r]));
  for (const id of Object.keys(productDefs())) if (id in delta) delta[id] = Math.min(delta[id], Math.max(0, cap - stockOf(state, id)));
  return delta;
}

/** Ends the day. `sightFrom` is how much of it the store already followed with `revealWalkedDay` (none for a day nobody watched). */
export function advanceDay(state: GameState, sightFrom = 0): void {
  // The ground villagers walk past for the rest of today, before the night's changes (new day, finished orders) move them.
  revealWalkedDay(state, sightFrom);
  wearWalkedDay(state, sightFrom);
  recoverWear(state);
  // Forests regrow overnight, before the day's cutting.
  regrowForests(state);
  const produced = dailyProduction(state, true);
  // Asked before the day's wood is stored, so the wool spinners and skill get the answer the spinners got.
  const fonoWarm = fonoCanHeat(state, produced.wood ?? 0);
  for (const r of RESOURCES) state.resources[r] += produced[r] ?? 0;
  if (isProduct('grain')) addStock(state, 'grain', dailyGrain(state)); // the fields' side stock, before the mill runs
  stepWork(state, 1, nightStartOf(state)); // plays out whatever is left of today's gathering
  wakeInCamps(state); // before the orders move on: tonight's camps are where dusk found everyone
  runWorkshops(state, fonoWarm); // on what the stores hold after the day's work
  runOrders(state);
  gainSkill(state, fonoWarm);
  const { eaten, burned } = heatAndFeed(state);
  winterEvening(state);
  const spoiled = spoilFood(state);
  state.lastDay = { eaten, burned, spoiled };
  spoilProducts(state);
  const cap = storageCap(state);
  for (const id of Object.keys(state.products)) state.products[id] = Math.min(cap, state.products[id]);
  for (const r of RESOURCES) if (r !== 'coins') state.resources[r] = Math.min(cap, state.resources[r]);
  updateHardship(state);
  wanderFlock(state); // the flock grazes on to a new spot overnight
  assignHouses(state);
  updateDecor(state); // after the houses are given out, so a new family's house is bare at once
  // A finished house does not wait for the next season to be offered: a family asks the next day (not in winter).
  if (calendarOf(state.day).season !== 'winter') askToSettle(state);

  state.day += 1;
  startDay(state);
  if (state.day % balance.daysPerSeason === 0) {
    // A year is about 13 hours of play, so lives run faster than the calendar: everyone ages by the season, and nobody skips coming of age.
    for (const v of state.villagers) {
      v.age =
        v.age < balance.comingOfAgeYears
          ? Math.min(balance.comingOfAgeYears, v.age + balance.childYearsPerSeason)
          : v.age + balance.adultYearsPerSeason;
    }
    decayFame(state);
    startSeason(state);
  }
  else holdDueFestivals(state); // a season's first day is handled by startSeason, in its own order
  if (state.market?.open) state.market.open = false; // market day is over
  if (balance.market.daysOfSeason.includes(calendarOf(state.day).dayOfSeason) && activeFamilies(state).length >= balance.market.minFamilies) {
    openMarket(state);
  }
  updateNextFestival(state);
  returnLent(state);
  noticePlaces(state);
  dailyPlaces(state);
  // Someone who reached a hidden place overnight tells of it at dawn; on a day that opens with something else, once that is dealt with (`GameStore.elapse`).
  if (!state.summary && !busyToday(state)) arriveAtPlaces(state, 0);
  rollEvent(state); // after the festival and market are known, so it never lands on them
  checkTier(state); // the tier's requirements are met by the day's work
  // Goals are checked once a day, after the season has turned: a lapsed one is dropped and the strip is topped up.
  checkGoals(state);
  expireGoals(state);
  fillGoals(state);
}
