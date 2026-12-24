/** The calendar in use, kept apart from `festival.ts` so that `cultures.ts` can read it: `festival.ts` imports `cultures.ts`. */
import festivalData from './festivals.json';
import type { FestivalDef } from './festival';

export const FESTIVALS = festivalData.festivals as FestivalDef[];

/** Returns `defs`, or throws when two of them fall on one date. */
function distinctDates(defs: FestivalDef[]): FestivalDef[] {
  // Festivals share the feast, the result and the newcomer offer, so two cannot fall on one date.
  const dates = new Set<string>();
  for (const d of defs) {
    const key = `${d.season}:${d.day}`;
    if (dates.has(key)) throw new Error(`Two festivals on the same day (${key})`);
    dates.add(key);
  }
  return defs;
}

export let calendar = distinctDates(FESTIVALS);

/** Swaps the calendar; for tests that add a festival with data only. */
export function setFestivalCalendar(defs: FestivalDef[]): void {
  calendar = distinctDates(defs);
}

/** Puts the calendar of `festivals.json` back after a test swapped it. */
export function resetFestivalCalendar(): void {
  calendar = FESTIVALS;
}
