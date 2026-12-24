import { LEGACY_NEIGHBOURS, unplaced } from '../neighbours';
import type { GameState } from '../state';

/** Gives a village the Hungarian, Romanian and Saxon neighbour, in that order, for tests about trading with each. */
export function knownNeighbours(state: GameState): GameState {
  state.neighbours = LEGACY_NEIGHBOURS.map((n) => ({ ...unplaced(n), foundOn: 0 }));
  return state;
}
