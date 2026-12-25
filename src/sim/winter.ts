import { ruleModifier } from './progression';
import { dayYield } from './jobs';
import balance from './balance.json';
import { jobCapacity } from './building';
import { activePerks } from './cultures';
import { departureRoute, departureStart } from './departures';
import { YEAR_DAYS, calendarOf, capitalise } from './calendar';
import { familyAtFono, fonoWellAttended } from './fonoAttendance';
import { expectedBirths, forgetPartners, houseRoom } from './life';
import { familyName } from './names';
import { dailyFoodNeed, dailyHeatingNeed, familyFoodNeed, fonoCanHeat, fonoHeatNeed, heatOf, houseOf, winterHeatPerHouse } from './needs';
import { wornOn } from './upkeep';
import { CRUMB, eatProducts, goodName } from './workshops';
import { activeFamilies, addLog, type Family, type GameState, tradeJobs } from './state';

const H = balance.hardship;

export { dailyFoodNeed, dailyHeatingNeed, familyFoodNeed, fonoCanHeat, fonoHeatNeed };

/** The wood a whole winter takes: every family's house, plus the spinning houses already standing. */
export function winterWoodNeed(state: GameState): number {
  const houses = activeFamilies(state).length;
  const fonos = state.buildings.filter((b) => b.kind === 'spinningHouse' && b.done).length;
  // A worn house takes more, for as many days of this or the coming winter as it will be worn.
  const winterEnds = (Math.floor(state.day / YEAR_DAYS) + 1) * YEAR_DAYS;
  const wornDays = activeFamilies(state).reduce((days, f) => {
    const house = houseOf(state, f);
    return house ? days + Math.max(0, Math.min(balance.daysPerSeason, winterEnds - wornOn(house))) : days;
  }, 0);
  const sound = (houses * winterHeatPerHouse(state) + fonos * balance.fono.heatPerDay) * balance.daysPerSeason;
  return Math.ceil(sound + wornDays * balance.upkeep.extraHeat * winterHeatPerHouse(state) - 1e-9);
}

/** The food a whole winter takes, counting the babies that may arrive as it begins. */
export function winterFoodNeed(state: GameState): number {
  const meals = activeFamilies(state).reduce((s, f) => s + familyFoodNeed(state, f), 0);
  return (meals + expectedBirths(state) * balance.food.perChild) * balance.daysPerSeason;
}

/** Whether the village's spinning house was heated on the last winter day (the record set when the wood is burned). */
export function fonoWarm(state: GameState): boolean {
  return calendarOf(state.day).season === 'winter' && state.fono.warm;
}

/**
 * Heats houses and feeds families from the shared stores; whoever has suffered longest goes first. `stores` lists the
 * products (bread, cheese) eaten because the food ran out. It tells nobody: the top bar forecast runs this on a copy.
 */
export function heatAndFeed(state: GameState): { eaten: number; burned: number; stores: string[] } {
  const stores = new Set<string>();
  const order = [...activeFamilies(state)].sort((a, b) => b.hardshipDays - a.hardshipDays || a.id - b.id);
  let eaten = 0;
  let burned = 0;
  for (const f of order) {
    const house = houseOf(state, f);
    if (house) {
      const heat = heatOf(state, house);
      f.cold = state.resources.wood + 1e-9 < heat;
      if (!f.cold) {
        state.resources.wood -= heat;
        burned += heat;
      }
    } else {
      f.cold = false;
    }
    const need = familyFoodNeed(state, f);
    let got = Math.min(need, state.resources.food);
    state.resources.food -= got;
    // What the food does not cover is made up with bread, which feeds more per unit than raw food.
    const bread = Math.min(state.products.bread ?? 0, (need - got) / balance.food.breadValue);
    if (bread > 0) {
      if (bread > CRUMB) stores.add('bread');
      state.products.bread -= bread;
      got += bread * balance.food.breadValue;
    }
    if (got + 1e-9 < need) got += eatProducts(state, need - got, stores); // cheese and the like feed a village whose food has run out
    eaten += got;
    f.hungry = got + 1e-9 < need;
  }
  // The spinning house is heated after every home, so a short wood store leaves it cold before any family. It burns
  // less than a house (one stove), so on a day a house goes cold for want of wood the fonó may still be warm.
  const fonoHeat = fonoHeatNeed(state);
  state.fono.warm = fonoHeat > 0 && state.resources.wood + 1e-9 >= fonoHeat;
  if (state.fono.warm) {
    state.resources.wood -= fonoHeat;
    burned += fonoHeat;
  }
  state.resources.wood = Math.max(0, state.resources.wood);
  state.resources.food = Math.max(0, state.resources.food);
  return { eaten, burned, stores: [...stores] };
}

/** A job id in words: "pondKeeper" is "pond keeper". */
const tradeWords = (job: string) => job.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);

/** The first day each winter that the village lives on its stored products: a notice and a chronicle line. */
export function tellStoresEaten(state: GameState, stores: string[]): void {
  const { season, year } = calendarOf(state.day);
  if (season !== 'winter' || stores.length === 0 || state.storesEatenYear === year) return;
  state.storesEatenYear = year;
  const goods = stores.map((id) => goodName(id).toLowerCase()).join(' and ');
  const text = `The food has run out: families are eating the stored ${goods}.`;
  addLog(state, 'warning', text, { chronicle: true });
  state.news.push(text);
}

export function spoilFood(state: GameState): number {
  const spoiled = state.resources.food * balance.spoilagePerDay * activePerks(state).spoilageFactor * ruleModifier(state, 'spoilageMultiplier');
  const lost = spoiled - preserveFood(state, spoiled);
  state.resources.food -= lost;
  return lost;
}

/** Salt saves part of the food that would spoil, as far as the salt in store goes (`balance.preserving`). Returns the food saved. */
function preserveFood(state: GameState, spoiled: number): number {
  const { saves, foodPerSalt } = balance.preserving;
  const salt = state.products.salt ?? 0;
  const saved = Math.min(spoiled * saves, salt * foodPerSalt);
  if (saved > 0) state.products.salt = Math.max(0, salt - saved / foodPerSalt);
  return Math.max(0, saved);
}

const FONO_JOY = 'warm evenings at the fonó';
const SETTLING_IN = 'still settling in';
const WISH_REFUSED = 'a child’s wish refused';
/** The worries a good festival lifts, and the ones warm evenings at the fonó do. */
const FESTIVAL_LIFTS = [SETTLING_IN];
const FONO_LIFTS = [SETTLING_IN, WISH_REFUSED];

/** Whether the family has the warm evenings of a well attended fonó today. */
function fonoComforts(state: GameState, f: Family): boolean {
  return state.fono.warm && fonoWellAttended(state) && familyAtFono(state, f.id);
}

export type Mood = 'content' | 'worried' | 'leaving';

export function familyMood(state: GameState, f: Family): { mood: Mood; reasons: string[]; joys: string[] } {
  const reasons: string[] = [];
  const joys: string[] = [];
  const last = state.festival.last;
  const sinceFestival = last ? state.day - last.day : Infinity;
  if (last && sinceFestival < balance.daysPerSeason) {
    if (last.score >= balance.festival.oneFamily) joys.push('enjoyed the festival');
    else if (last.score < balance.festival.poorBelow) reasons.push('a poor festival');
  }
  if (state.festival.joyUntilDay !== undefined && state.day < state.festival.joyUntilDay && !joys.includes('enjoyed the festival')) joys.push('enjoyed the festival');
  if (f.waitingSinceDay !== undefined) reasons.push('no house');
  if (fonoComforts(state, f)) joys.push(FONO_JOY);
  if (f.cold) reasons.push('cold');
  if (f.hungry) reasons.push('hungry');
  const members = state.villagers.filter((v) => v.familyId === f.id);
  if (houseOf(state, f) && members.length > houseRoom(state, f.id)) reasons.push('crowded house');
  const workers = members.filter((v) => v.age >= balance.work.minWorkingAge);
  // Only trade work the season and the village offer is expected; any of the family's trade jobs will do.
  const expected = f.trade.some((t) => dayYield(state, t) > 0 && jobCapacity(state, t) > 0);
  if (expected && workers.length > 0 && !workers.some((v) => (tradeJobs(f) as string[]).includes(v.job))) {
    reasons.push('no work in their trade');
  }
  const saxonTown = activePerks(state).saxonShare === 1;
  if (saxonTown && f.culture !== 'saxon' && f.joinedOnDay > 0 && state.day - f.joinedOnDay < balance.daysPerSeason) {
    reasons.push(SETTLING_IN);
  }
  if (f.grievanceUntilDay !== undefined && state.day < f.grievanceUntilDay) reasons.push(WISH_REFUSED);
  const serious = f.cold || f.hungry || f.waitingSinceDay !== undefined;
  // A joy lifts only some feelings: never a practical problem like no work or a crowded house, and a festival no refused wish.
  const lifted = joys.includes(FONO_JOY) ? FONO_LIFTS : FESTIVAL_LIFTS;
  const practical = reasons.some((r) => !lifted.includes(r));
  const mood: Mood =
    f.hardshipDays >= H.warnAfterDays ? 'leaving' : serious || practical || (reasons.length && !joys.length) ? 'worried' : 'content';
  return { mood, reasons, joys };
}

export function leave(state: GameState, f: Family, text?: string): void {
  f.leftOnDay = state.day;
  f.leftRoute = departureRoute(state, departureStart(state, f.id));
  f.leftHouse = state.buildings.some((b) => b.familyId === f.id);
  f.waitingSinceDay = undefined;
  state.villagers = state.villagers.filter((v) => v.familyId !== f.id);
  state.decisions = state.decisions.filter((d) => state.villagers.some((v) => v.id === d.villagerId));
  forgetPartners(state);
  for (const b of state.buildings) if (b.familyId === f.id) b.familyId = undefined;
  addLog(
    state,
    'people',
    text ??
      `${capitalise(familyName(f))} left for a neighbouring village. Their ${f.trade.map(tradeWords).join(' and ')} know-how went with them.`,
    { chronicle: true },
  );
}

/** Counts hard days, warns, and lets families go when they have had enough. */
export function updateHardship(state: GameState): void {
  if (calendarOf(state.day).season === 'winter' && activeFamilies(state).some((f) => f.cold || f.hungry)) {
    state.hardWinterDays = (state.hardWinterDays ?? 0) + 1;
  }
  for (const f of activeFamilies(state)) {
    // A family that is cold (but fed) and spends its evenings at a well attended fonó takes the cold less hard: the
    // days still count, only on some of them. The cold itself, the slower work and the wood burned stay as they are.
    const relieved = f.cold && !f.hungry && fonoComforts(state, f);
    if (f.cold || f.hungry) {
      if (!relieved || (state.day + f.id) % Math.max(1, balance.fono.coldReliefEvery) === 0) f.hardshipDays += 1;
    } else f.hardshipDays = 0;
    // The last family carries on, however hard it gets: there is no game over. Like cozy mode,
    // hold the count short of a warning so a family that suffered alone is not sent away the day a neighbour arrives.
    if (state.settings.cozy || activeFamilies(state).length === 1) {
      // Nobody leaves in cozy mode; hold the count short of a warning so turning
      // cozy off later still gives the full warning before anyone goes.
      f.hardshipDays = Math.min(f.hardshipDays, H.warnAfterDays - 1);
      continue;
    }
    if (f.hardshipDays === H.warnAfterDays) {
      const why = [f.cold && 'cold', f.hungry && 'hungry'].filter(Boolean).join(' and ');
      addLog(
        state,
        'warning',
        `${capitalise(familyName(f))} is ${why}, and thinking of leaving. You have ${H.leaveAfterDays - H.warnAfterDays} days to help them.`,
      );
    }
    if (f.hardshipDays >= H.leaveAfterDays) leave(state, f);
  }
}

