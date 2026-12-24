/** What goes on between the village and its neighbours, a day at a time. */
import balance from './balance.json';
import { fadeFriendships } from './friendship';
import { friendsGift, lapseHelpAsk, offerHelpAsk, settleHelpers, type BigBuild } from './helpers';
import { settleProject, type ProjectKind } from './jointProject';
import type { GameState } from './state';

/** What is under way between the village and its neighbours; unset in a village with nothing yet. */
export interface RegionalState {
  /** A neighbour waiting for hands, until the season ends. */
  ask?: { neighbour: number; what: BigBuild; until: number };
  /** Helpers away. */
  help?: { neighbour: number; what: BigBuild; until: number; count: number; days: number; villagers: number[] };
  /** A road or bridge being built. */
  project?: { neighbour: number; kind: ProjectKind; until: number };
}

export const regionalOf = (state: GameState): RegionalState => (state.regional ??= {});

export function regionalDay(state: GameState): void {
  if (state.day % balance.daysPerSeason === 0) fadeFriendships(state);
  settleHelpers(state);
  settleProject(state);
  lapseHelpAsk(state);
  offerHelpAsk(state);
  friendsGift(state);
}
