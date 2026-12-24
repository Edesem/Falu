/** The lines told of a festival, on its result card and in the chronicle. The texts are data in `festivalStories.json`. */
import { YEAR_DAYS } from './calendar';
import data from './festivalStories.json';
import type { Culture, GameState } from './state';

export interface FestivalStory {
  /** Told of this culture; without one it is a plain line, for any village. */
  culture?: Culture;
  text: string;
  /** Told only when one of these preparation choices was made. */
  when?: string[];
  /** Where the custom comes from; null for a line that has no source. */
  source: string | null;
}

export const festivalStories = data.stories as Record<string, FestivalStory[]>;

/**
 * One line for each of these cultures, in their order: its own, or a plain one when it has none. Among the plain lines,
 * one about what was prepared is told before the general one. Which of several is told goes by the year, so no random
 * number is drawn.
 */
export function storiesFor(state: GameState, id: string, choices: readonly string[], cultures: readonly Culture[]): string[] {
  const eligible = (festivalStories[id] ?? []).filter((l) => !l.when || l.when.some((c) => choices.includes(c)));
  const plain = eligible.filter((l) => !l.culture);
  const prepared = plain.filter((l) => l.when);
  const fallback = prepared.length ? prepared : plain;
  const year = Math.floor(state.day / YEAR_DAYS);
  const told = (cultures.length ? cultures : [undefined]).map((culture) => {
    const own = culture ? eligible.filter((l) => l.culture === culture) : [];
    const list = own.length ? own : fallback;
    return list[year % list.length]?.text;
  });
  return [...new Set(told.filter((t): t is string => t !== undefined))];
}
