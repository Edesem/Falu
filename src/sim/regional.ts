/** What goes on between the village and its neighbours, a day at a time. */
import balance from './balance.json';
import { settleDeal } from './broker';
import { fadeFriendships } from './friendship';
import { friendsGift, lapseHelpAsk, offerHelpAsk, settleHelpers, type BigBuild } from './helpers';
import { settleProject, type ProjectKind } from './jointProject';
import type { Holder } from './marketRights';
import { regionalFairDay, type FairRecord } from './regionalFair';
import type { GameState } from './state';

/** What is under way between the village and its neighbours; unset in a village with nothing yet. */
export interface RegionalState {
  /** A neighbour waiting for hands, until the season ends. */
  ask?: { neighbour: number; what: BigBuild; until: number };
  /** Helpers away. */
  help?: { neighbour: number; what: BigBuild; until: number; count: number; days: number; villagers: number[] };
  /** A road or bridge being built. */
  project?: { neighbour: number; kind: ProjectKind; until: number };
  /** A go-between away with a deal, and the fee waiting. */
  deal?: { a: number; b: number; coins: number; until: number; villager: number };
  /** How many deals the village has carried. */
  brokered?: number;
  /** The contests entered for this summer's fair. */
  entries?: string[];
  /** The fair running today, scored but not yet told. */
  fair?: FairRecord;
  /** A fair's result, until the player has read it. */
  card?: FairRecord;
  /** Who holds the market rights (Ambitious only). */
  rights?: Holder;
  /** Fairs hosted. */
  hosted?: number;
  /** Dance contests won. */
  danceWins?: number;
}

export const regionalOf = (state: GameState): RegionalState => (state.regional ??= {});

export function regionalDay(state: GameState): void {
  if (state.day % balance.daysPerSeason === 0) fadeFriendships(state);
  settleHelpers(state);
  settleProject(state);
  settleDeal(state);
  regionalFairDay(state);
  lapseHelpAsk(state);
  offerHelpAsk(state);
  friendsGift(state);
}
