import { createFullVillage, createInitialState, type GameState } from '../state';

/** Lifts the fog of war from the whole map, for tests of placement and building that do not care what has been explored. */
export function openMap<T extends GameState>(state: T): T {
  state.explored.fill(1);
  return state;
}

/** `createInitialState` with the whole map explored. */
export const createOpenInitialState = (...args: Parameters<typeof createInitialState>) => openMap(createInitialState(...args));

/** `createFullVillage` with the whole map explored. */
export const createOpenFullVillage = (...args: Parameters<typeof createFullVillage>) => openMap(createFullVillage(...args));
