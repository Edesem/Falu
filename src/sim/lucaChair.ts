/**
 * Luca's chair (design doc "Luca's chair"): begun on St Lucy's day, the first day of winter, one piece a day, and
 * finished by Christmas Eve. One villager works on it a little each day beside their own job, using some wood.
 * Numbers in `balance.lucaChair`.
 */
import balance from './balance.json';
import { calendarOf, YEAR_DAYS } from './calendar';
import { isLent } from './events';
import { grantRenown } from './renown';
import { activeFamilies, addLog, ageGroupOf, type GameState } from './state';

const L = balance.lucaChair;
const TOPIC = "Luca's chair";

/** Whether today is one of the days a piece can be added: from St Lucy's day to the day before Christmas Eve. */
export function lucaChairOpen(state: GameState): boolean {
  const { season, dayOfSeason } = calendarOf(state.day);
  return season === 'winter' && dayOfSeason <= L.pieces;
}

/** The custom is Hungarian, so a village makes one only with a Hungarian family in it. */
export function canBeginLucaChair(state: GameState): boolean {
  return activeFamilies(state).some((f) => f.culture === 'hungarian');
}

/** This winter's chair, if one has been begun. */
function thisYear(state: GameState) {
  return state.lucaChair?.year === Math.floor(state.day / YEAR_DAYS) ? state.lucaChair : undefined;
}

/** Gives the chair to a villager to work on, or (with null) puts it down; its pieces are kept. */
export function setLucaChairWorker(state: GameState, villagerId: number | null): string | null {
  if (!lucaChairOpen(state)) return `Luca's chair is begun on St Lucy's day, the first day of winter, and worked on for ${L.pieces} days`;
  if (!canBeginLucaChair(state)) return "Luca's chair is a Hungarian custom: no Hungarian family lives here";
  if (villagerId !== null) {
    const v = state.villagers.find((x) => x.id === villagerId);
    if (!v) return 'No such villager';
    if (ageGroupOf(v) === 'child') return 'A child cannot make the chair';
  }
  state.lucaChair = { year: Math.floor(state.day / YEAR_DAYS), pieces: thisYear(state)?.pieces ?? 0, workerId: villagerId ?? undefined };
  return null;
}

/** Why no piece would be added today, when somebody has the chair. */
export function lucaChairStall(state: GameState): 'away' | 'wood' | undefined {
  const v = state.villagers.find((x) => x.id === thisYear(state)?.workerId);
  if (!v) return undefined;
  if (isLent(state, v.id) || v.camp || v.task?.type === 'go') return 'away';
  return state.resources.wood < L.woodPerDay ? 'wood' : undefined;
}

/** The day's piece, if the villager is at home and there is wood for it. Run once a day. */
export function workLucaChair(state: GameState): void {
  const chair = thisYear(state);
  if (!chair || chair.workerId === undefined || !lucaChairOpen(state) || chair.pieces >= L.pieces || !canBeginLucaChair(state)) return;
  if (!state.villagers.some((x) => x.id === chair.workerId) || lucaChairStall(state)) return;
  state.resources.wood -= L.woodPerDay;
  chair.pieces += 1;
}

/** Run on the morning of each new day: tells of St Lucy's day, and on Christmas Eve settles the chair. */
export function turnLucaChair(state: GameState): void {
  const chair = state.lucaChair;
  if (chair?.workerId !== undefined && !state.villagers.some((v) => v.id === chair.workerId)) {
    chair.workerId = undefined;
    if (lucaChairOpen(state)) addLog(state, 'festival', `Luca's chair has no one to work on it now.`);
  }
  if (chair && !(thisYear(state) && lucaChairOpen(state))) {
    state.lucaChair = undefined;
    if (!canBeginLucaChair(state)) return; // the family whose custom it was has gone
    if (chair.pieces >= L.needed) {
      addLog(state, 'festival', `Luca's chair was finished for Christmas Eve. Whoever stands on it that night, they say, can tell who is a witch.`, { chronicle: true, topic: TOPIC });
      state.festival.joyUntilDay = Math.max(state.festival.joyUntilDay ?? 0, state.day + L.joyDays);
      grantRenown(state, L.renown, "Luca's chair", TOPIC);
    } else if (chair.pieces > 0) {
      addLog(state, 'festival', `Luca's chair was not finished by Christmas Eve.`);
    }
  }
  if (lucaChairOpen(state) && calendarOf(state.day).dayOfSeason === 1 && canBeginLucaChair(state)) {
    addLog(state, 'festival', `It is St Lucy's day: someone could begin Luca's chair.`);
  }
}
