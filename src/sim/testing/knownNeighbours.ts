import { LEGACY_NEIGHBOURS } from '../neighbours';
import type { GameState } from '../state';

/** Gives a village the Hungarian, Romanian and Saxon neighbour, in that order, for tests about trading with each. */
export function knownNeighbours(state: GameState): GameState {
  state.neighbours = LEGACY_NEIGHBOURS.map((n) => ({ ...n }));
  return state;
}
