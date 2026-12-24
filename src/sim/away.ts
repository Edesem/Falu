import type { GameState } from './state';

/** Whether this villager's errand has taken them out of the village: they are no part of its life until they are back. */
export function isGone(state: GameState, villagerId: number): boolean {
  return state.events.away.some((a) => a.villagerId === villagerId && !!a.gone);
}
