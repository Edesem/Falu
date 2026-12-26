import { revealWalkedDay } from './sight';
import { joinGrown } from './fields';
import { wanderFlock } from './flock';
import balance from './balance.json';
import { calendarOf } from './calendar';
import { checkGoals, expireGoals, fillGoals } from './goals';
import { decayFame } from './fame';
import { forgetUsedPurchases, openMarket } from './market';
import { foundNeighbours, noticeNeighbours, villageHint } from './neighbourSites';
import { storageCap } from './building';
import { busyToday, returnLent, rollEvent } from './events';
import { askToSettle, assignHouses, holdDueFestivals, updateNextFestival } from './festival';
import { lucaChairMaker, turnLucaChair, workLucaChair } from './lucaChair';
import { dailyGrain, dailyProduction, fonoWarmToday, gainSkill } from './jobs';
import { winterEvening } from './fono';
import { growSaplings } from './nodes';
import { growGeese } from './geese';
import { campTonight, wakeInCamps } from './positions';
import { dailyGathering, nightStartOf, runOrders, startDay, stepWork, idleSurplusWorkers } from './orders';
import { arriveAtPlaces, dailyPlaces, noticePlaces } from './places';
import { startSeason } from './seasons';
import { regionalDay } from './regional';
import { activeFamilies, addLog, RESOURCES, type GameState, type Resources, type Villager } from './state';
import { checkTier } from './progression';
import { updateDecor } from './decor';
import { wornOn } from './upkeep';
import { workOnTowers } from './tower';
import { dailyFoodNeed, dailyHeatingNeed, fonoCanHeat, heatAndFeed, spoilFood, tellStoresEaten, updateHardship } from './winter';
import { addStock, hasLearned, isProduct, planWorkshops, runWorkshops, spoilProducts, stockOf, workshopStocks, type WorkshopDay } from './workshops';

export { dailyFoodNeed };

/** A resource's change per day, or a product's (workshop outputs minus inputs, minus spoilage). */
export type Delta = Resources & Record<string, number>;

/**
 * The normal daily change of each resource and product (shown in the top bar). It is a rate, not a prediction of
 * tomorrow's stock: what a festival eats or burns on its day is left out on purpose.
 */
export function dailyDelta(state: GameState): Delta {
  return dailyForecast(state).delta;
}

/** A normal day played out once: each change, and how every workshop fares with what the day brings in. */
export function dailyForecast(state: GameState): { delta: Delta; workshops: WorkshopDay['status'] } {
  const { day, eaten, burned, workshops } = playDay(state);
  const delta = Object.fromEntries(RESOURCES.map((r) => [r, day.resources[r] - state.resources[r]])) as Delta;
  // What the stores could not give still counts against them, so an empty store does not read as holding steady.
  delta.food -= dailyFoodNeed(state) - eaten;
  delta.wood -= dailyHeatingNeed(state) - burned;
  for (const id of Object.keys(day.products)) {
    const change = day.products[id] - stockOf(state, id);
    if (change !== 0 || hasLearned(state, id)) delta[id] = change;
  }
  return { delta, workshops };
}

const campsTonight = (state: GameState) => (v: Villager) => !!campTonight(state, v);

/** Why no piece of Luca's chair will be added today, when somebody has it in hand. */
export function lucaChairStall(state: GameState): 'away' | 'sent' | 'wood' | undefined {
  const maker = lucaChairMaker(state);
  if (!maker) return undefined;
  // An order to go somewhere stands until the player ends it, wherever it led.
  if (maker.task?.type === 'go') return 'sent';
  if (state.events.away.some((a) => a.villagerId === maker.id) || campsTonight(state)(maker)) return 'away';
  return playDay(state).day.lucaChair!.pieces > state.lucaChair!.pieces ? undefined : 'wood';
}

function playDay(state: GameState): { day: GameState; eaten: number; burned: number; workshops: WorkshopDay['status'] } {
  // The day is played out, in `advanceDay`'s order, on a copy of whatever it changes.
  const day: GameState = {
    ...state,
    nodes: state.nodes.map((n) => (n.kind === 'tree' ? { ...n } : n)),
    resources: { ...state.resources },
    products: { ...state.products },
    families: state.families.map((f) => ({ ...f })),
    fono: { ...state.fono },
    lucaChair: state.lucaChair && { ...state.lucaChair },
  };
  growGeese(day);
  const produced = dailyProduction(day);
  const fonoWarm = fonoWarmToday(day);
  const gathered = dailyGathering(day);
  for (const r of RESOURCES) day.resources[r] += (produced[r] ?? 0) + (gathered[r] ?? 0);
  if (isProduct('grain')) {
    const grain = dailyGrain(day);
    if (grain > 0) addStock(day, 'grain', grain);
  }
  // Not `runWorkshops`, which also earns the village fame.
  const workshops = planWorkshops(day, workshopStocks(day), fonoWarm);
  for (const [id, n] of Object.entries(workshops.used)) addStock(day, id, -n);
  for (const [id, n] of Object.entries(workshops.made)) addStock(day, id, n);
  const { eaten, burned } = heatAndFeed(day);
  workLucaChair(day, campsTonight(state));
  spoilFood(day);
  spoilProducts(day);
  capStores(day);
  return { day, eaten, burned, workshops: workshops.status };
}

/** Nothing but coins is kept beyond what the stores hold. */
function capStores(state: GameState): void {
  const cap = storageCap(state);
  for (const id of Object.keys(state.products)) state.products[id] = Math.min(cap, state.products[id]);
  for (const r of RESOURCES) if (r !== 'coins') state.resources[r] = Math.min(cap, state.resources[r]);
}

/** Ends the day. `sightFrom` is how much of it the store already followed with `revealWalkedDay` (none for a day nobody watched). */
export function advanceDay(state: GameState, sightFrom = 0): void {
  // The ground villagers walk past for the rest of today, before the night's changes (new day, finished orders) move them.
  revealWalkedDay(state, sightFrom);
  growSaplings(state);
  growGeese(state);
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
  const { eaten, burned, stores } = heatAndFeed(state);
  tellStoresEaten(state, stores);
  workLucaChair(state); // after the hearths: it only takes wood they left
  winterEvening(state);
  const spoiled = spoilFood(state);
  state.lastDay = { eaten, burned, spoiled };
  spoilProducts(state);
  capStores(state);
  updateHardship(state);
  workOnTowers(state); // in the evening, whoever is of age
  wanderFlock(state); // the flock grazes on to a new spot overnight
  assignHouses(state);
  updateDecor(state); // after the houses are given out, so a new family's house is bare at once
  // A finished house does not wait for the next season to be offered: a family asks the next day (not in winter).
  if (calendarOf(state.day).season !== 'winter') askToSettle(state);

  forgetUsedPurchases(state);
  state.day += 1;
  // Two grown plantings that become one can take fewer workers than both did.
  for (const kind of joinGrown(state)) idleSurplusWorkers(state, kind);
  tellWornHouses(state);
  startDay(state);
  noticeNeighbours(state); // before the season and the market, so a village found on the day's last walk is judged and can trade at once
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
  turnLucaChair(state);
  if (state.market?.open) state.market.open = false; // market day is over
  if (balance.market.daysOfSeason.includes(calendarOf(state.day).dayOfSeason) && activeFamilies(state).length >= balance.market.minFamilies) {
    // Nobody to trade with until a neighbour is found; once a season someone says which way to look.
    if (foundNeighbours(state).length) openMarket(state);
    else if (calendarOf(state.day).dayOfSeason === balance.market.daysOfSeason[0]) hearOfAVillage(state);
  }
  regionalDay(state);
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
  fillGoals(state, expireGoals(state));
}

function tellWornHouses(state: GameState): void {
  for (const b of state.buildings) {
    if (b.kind !== 'house' || !b.done || wornOn(b) !== state.day) continue;
    const fam = state.families.find((f) => f.id === b.familyId);
    addLog(state, 'house', `${fam ? `The ${fam.surname} house` : 'An empty house'} is worn and needs repair.`);
  }
}

function hearOfAVillage(state: GameState): void {
  const hint = villageHint(state);
  if (!hint) return;
  state.news.push(hint);
  addLog(state, 'place', hint);
}
