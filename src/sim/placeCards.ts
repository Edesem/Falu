import balance from './balance.json';
import { SEASONS, type Season } from './calendar';
import type { EventOption } from './events';
import data from './places.json';

/**
 * What the hidden places are and what their cards say (`places.json`). Data only, so anything may import it; where they lie
 * and how they are found is in `places.ts`.
 */
export interface PlaceDef {
  id: string;
  /** What it is called on the map and in the chronicle. */
  name: string;
  /** What people say about it before anyone has been there. */
  rumour: string;
  title: string;
  text: string;
  options: [EventOption, EventOption];
}

/** A place that is only there for one season, and only in the seasons it names. */
export interface PassingPlaceDef extends PlaceDef {
  seasons: Season[];
}

export const PLACES = data.places as PlaceDef[];
export const PASSING_PLACES = data.passing as PassingPlaceDef[];

const byId = new Map<string, PlaceDef>([...PLACES, ...PASSING_PLACES].map((d) => [d.id, d]));

export function placeDef(kind: string): PlaceDef | undefined {
  return byId.get(kind);
}

/** The passing places that can turn up in the season of `day`. */
export function passingFor(day: number): PassingPlaceDef[] {
  const season = SEASONS[Math.floor(day / balance.daysPerSeason) % SEASONS.length];
  return PASSING_PLACES.filter((d) => d.seasons.includes(season));
}
