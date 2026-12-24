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

/** A "Santo family" label for every finished, seen house whose family still lives in the village. */
export function houseBadges(state: GameState, isSeen: (x: number, y: number) => boolean): { id: number; text: string }[] {
  return state.buildings.flatMap((b) => {
    if (b.kind !== 'house' || !b.done || !isSeen(b.x, b.y)) return [];
    const family = state.families.find((f) => f.id === b.familyId);
    return family && family.leftOnDay === undefined ? [{ id: b.id, text: `${family.surname} family` }] : [];
  });
}

/** The name of every neighbouring village that has been found, at its spot on the map (`id` is its index). */
export function villageBadges(state: GameState): { id: number; text: string; x: number; z: number }[] {
  return state.neighbours.flatMap((n, id) => (n.foundOn === undefined ? [] : [{ id, text: n.name, x: n.x, z: n.y }]));
}
