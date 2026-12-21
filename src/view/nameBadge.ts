import { fullName } from '../sim/names';
import type { GameState } from '../sim/state';
import type { Picked } from './picking';

/** The name for the badge over a hovered villager, or null when the pointer is on anything else. */
export function badgeText(state: GameState, picked: Picked | null, isDrawn: (villagerId: number) => boolean = () => true): string | null {
  if (picked?.villagerId === undefined || !isDrawn(picked.villagerId)) return null;
  const v = state.villagers.find((x) => x.id === picked.villagerId);
  return v ? fullName(state, v) : null;
}

/** A name for every villager who is drawn, for the always-on labels. */
export function allBadges(state: GameState, isDrawn: (villagerId: number) => boolean = () => true): { id: number; text: string }[] {
  return state.villagers.filter((v) => isDrawn(v.id)).map((v) => ({ id: v.id, text: fullName(state, v) }));
}
