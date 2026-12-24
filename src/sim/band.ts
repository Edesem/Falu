import balance from './balance.json';
import { romaMusicians } from './cultures';
import { isLent, lendVillager } from './events';
import { ageGroupOf, type GameState, type Villager } from './state';

const B = balance.market.band;

/** The Roma musician who would go to a neighbour's festival now. */
function freePlayer(state: GameState): Villager | undefined {
  return romaMusicians(state).find((v) => ageGroupOf(v) === 'adult' && v.task?.type !== 'go' && !isLent(state, v.id));
}

/** Why no musician can be hired out now, or null. */
export function hireOutProblem(state: GameState): string | null {
  if (!state.market?.open || state.market.day !== state.day) return 'The market is not open today';
  if (state.market.bandOut) return 'A player has already gone out today';
  return freePlayer(state) ? null : 'No Roma musician is free to go';
}

/** Market day: one Roma musician plays at a neighbour's festival for coins, and is away for `market.band.days` days. */
export function hireOutBand(state: GameState): string | null {
  const problem = hireOutProblem(state);
  if (problem) return problem;
  lendVillager(state, freePlayer(state)!, B.days, true);
  state.resources.coins += B.coins;
  state.market!.bandOut = true;
  return null;
}
