import { ruleModifier } from './progression';
import balance from './balance.json';
import { jobCapacity } from './building';
import { activePerks } from './cultures';
import { calendarOf, capitalise } from './calendar';
import { familyAtFono, fonoWellAttended } from './fonoAttendance';
import { forgetPartners, houseRoom } from './life';
import { familyName } from './names';
import { eatProducts } from './workshops';
import { activeFamilies, addLog, ageGroupOf, type Family, type GameState } from './state';

const H = balance.hardship;

function houseOf(state: GameState, f: Family) {
  return state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === f.id);
}

function heatPerHouse(state: GameState): number {
  return calendarOf(state.day).season === 'winter' ? balance.heating.winter : balance.heating.other;
}

/** Wood the finished spinning houses burn on a day: only in winter, one fire each. */
export function fonoHeatNeed(state: GameState): number {
  if (calendarOf(state.day).season !== 'winter') return 0;
  return state.buildings.filter((b) => b.kind === 'spinningHouse' && b.done).length * balance.fono.heatPerDay;
}

/** The wood a whole winter takes: every family's house, plus the spinning houses already standing. */
export function winterWoodNeed(state: GameState): number {
  const houses = activeFamilies(state).length;
  const fonos = state.buildings.filter((b) => b.kind === 'spinningHouse' && b.done).length;
  return (houses * balance.heating.winter + fonos * balance.fono.heatPerDay) * balance.daysPerSeason;
}

/** Whether the village's spinning house was heated on the last winter day (the record set when the wood is burned). */
export function fonoWarm(state: GameState): boolean {
  return calendarOf(state.day).season === 'winter' && state.fono.warm;
}

/**
 * Whether the stores can heat the spinning house today, after the houses: used by the day's work, which comes
 * before the heating, so cloth is spun on the first winter day too and the forecast sees it.
 */
export function fonoCanHeat(state: GameState, extraWood = 0): boolean {
  const need = fonoHeatNeed(state);
  const houses = activeFamilies(state).filter((f) => houseOf(state, f)).length * heatPerHouse(state);
  return need > 0 && state.resources.wood + extraWood + 1e-9 >= houses + need;
}

export function dailyHeatingNeed(state: GameState): number {
  return activeFamilies(state).filter((f) => houseOf(state, f)).length * heatPerHouse(state) + fonoHeatNeed(state);
}

const FOOD = { adult: balance.food.perAdult, elder: balance.food.perElder, child: balance.food.perChild };

export function familyFoodNeed(state: GameState, f: Family): number {
  return state.villagers.filter((v) => v.familyId === f.id).reduce((s, v) => s + FOOD[ageGroupOf(v)], 0);
}

/** The food the whole village eats in a day. */
export function dailyFoodNeed(state: GameState): number {
  return state.villagers.reduce((sum, v) => sum + FOOD[ageGroupOf(v)], 0);
}

/** Heats houses and feeds families from the shared stores; whoever has suffered longest goes first. */
export function heatAndFeed(state: GameState): { eaten: number; burned: number } {
  const order = [...activeFamilies(state)].sort((a, b) => b.hardshipDays - a.hardshipDays || a.id - b.id);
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
    let got = Math.min(need, state.resources.food);
    state.resources.food -= got;
    // What the food does not cover is made up with bread, which feeds more per unit than raw food.
    const bread = Math.min(state.products.bread ?? 0, (need - got) / balance.food.breadValue);
    if (bread > 0) {
      state.products.bread -= bread;
      got += bread * balance.food.breadValue;
    }
    if (got + 1e-9 < need) got += eatProducts(state, need - got); // cheese and the like feed a village whose food has run out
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
  return { eaten, burned };
}

export function spoilFood(state: GameState): number {
  const spoiled = state.resources.food * balance.spoilagePerDay * activePerks(state).spoilageFactor * ruleModifier(state, 'spoilageMultiplier');
  state.resources.food -= spoiled;
  return spoiled;
}

const FONO_JOY = 'warm evenings at the fonó';
const SETTLING_IN = 'still settling in';
const WISH_REFUSED = 'a child’s wish refused';
const FESTIVAL_LIFTS = [SETTLING_IN, WISH_REFUSED];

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
  const hasWorkplace = f.trade.some((t) => jobCapacity(state, t) > 0);
  if (hasWorkplace && workers.length > 0 && !workers.some((v) => (f.trade as string[]).includes(v.job))) {
    reasons.push('no work in their trade');
  }
  const saxonTown = activePerks(state).saxonBuild > 0;
  if (saxonTown && f.culture !== 'saxon' && f.joinedOnDay > 0 && state.day - f.joinedOnDay < balance.daysPerSeason) {
    reasons.push(SETTLING_IN);
  }
  if (f.grievanceUntilDay !== undefined && state.day < f.grievanceUntilDay) reasons.push(WISH_REFUSED);
  const serious = f.cold || f.hungry || f.waitingSinceDay !== undefined;
  // A good festival lifts feelings (a refused wish, settling in) but not a practical problem like no work or a crowded house.
  const practical = reasons.some((r) => !FESTIVAL_LIFTS.includes(r));
  const mood: Mood =
    f.hardshipDays >= H.warnAfterDays ? 'leaving' : serious || practical || (reasons.length && !joys.length) ? 'worried' : 'content';
  return { mood, reasons, joys };
}

export function leave(state: GameState, f: Family, text?: string): void {
  f.leftOnDay = state.day;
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
      `${capitalise(familyName(f))} left for a neighbouring village. Their ${f.trade.join(' and ')} know-how went with them.`,
    { chronicle: true },
  );
}

/** Counts hard days, warns, and lets families go when they have had enough. */
export function updateHardship(state: GameState): void {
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

