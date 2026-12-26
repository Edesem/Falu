import { addBridge, planBridge, type BridgeSize } from '../bridges';
import type { Building } from '../map';
import type { GameState } from '../state';

/** Puts a finished bridge over the river nearest a point, whatever stands in its way, for free. */
export function finishedBridge(s: GameState, x: number, y: number, size: BridgeSize = {}): Building {
  return addBridge(s, planBridge(s, x, y, 0, size).box, { done: true });
}
