import { isClick } from './cameraPan';
import type { Selection } from '../ui/uiState';

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The rectangle between two screen corners, whichever way the player dragged. */
export function boxRect(a: { x: number; y: number }, b: { x: number; y: number }): ScreenRect {
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}

/** The ids whose screen position lies inside the box (edges included). */
export function idsInRect(points: readonly { id: number; x: number; y: number }[], r: ScreenRect): number[] {
  return points.filter((p) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom).map((p) => p.id);
}

/** What a set of boxed villagers selects: nothing, one villager, or a group. */
export function selectionOf(ids: number[]): Selection {
  if (ids.length === 0) return null;
  return ids.length === 1 ? { type: 'villager', id: ids[0] } : { type: 'villagers', ids };
}

/** A left mouse drag on the map (no tool in hand) that has left the click slop draws a selection box. Touch drags still pan. */
export function startsBoxDrag(
  /** `onVillager`: the press came down on a villager, so it carries them (see `villagerDrag.ts`) and never draws a box. */
  down: { x: number; y: number; onVillager?: boolean } | null,
  now: { x: number; y: number },
  button: number,
  toolInHand: boolean,
  pointerType: string,
): boolean {
  return button === 0 && !!down && !down.onVillager && !toolInHand && pointerType !== 'touch' && !isClick(down, now);
}
