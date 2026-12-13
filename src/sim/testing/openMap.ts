import type { GameState } from '../state';

/** Lifts the fog of war from the whole map, for tests of placement and building that do not care what has been explored. */
export function openMap<T extends GameState>(state: T): T {
  state.explored.fill(1);
  return state;
}
