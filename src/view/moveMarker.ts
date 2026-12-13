import balance from '../sim/balance.json';
import type { GameState } from '../sim/state';
import type { Selection } from '../ui/uiState';
import { isClick } from './cameraPan';

/** How long a still touch must be held to give an order, standing in for a right-click (ms). */
export const LONG_PRESS_MS = balance.orders.longPressMs;

/** Where to show the flag for the spot the selected villager was sent to, if any. */
export function moveMarkerAt(s: GameState, selection: Selection): [number, number] | null {
  if (selection?.type !== 'villager') return null;
  const t = s.villagers.find((v) => v.id === selection.id)?.task;
  return t?.type === 'go' ? [t.x, t.y] : null;
}

type Press = { x: number; y: number; t: number };

/** A touch held still for a moment: the touch screen's right-click. */
export function isLongPress(down: Press | null, up: Press, pointerType: string): boolean {
  return pointerType === 'touch' && !!down && isClick(down, up) && up.t - down.t >= LONG_PRESS_MS;
}
