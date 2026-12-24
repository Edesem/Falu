/** What goes on between the village and its neighbours, a day at a time. */
import balance from './balance.json';
import { fadeFriendships } from './friendship';
import type { GameState } from './state';

export function regionalDay(state: GameState): void {
  if (state.day % balance.daysPerSeason === 0) fadeFriendships(state);
}
