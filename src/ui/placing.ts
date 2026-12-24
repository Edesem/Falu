import type { GameStore } from '../sim/store';
import type { Tool } from './uiState';

/**
 * A finger or a pen has no hover and no turn keys, so its tap only stands the building there, to be turned and then
 * placed from the bar. A mouse click places at once.
 */
export function stagesOnTap(tool: Tool | null, pointerType: string): boolean {
  return tool?.type === 'building' && pointerType !== 'mouse';
}

/** Puts up (or sets down again) the building in hand at a ground point. Returns why not, or null. */
export function placeBuildingTool(store: GameStore, tool: Extract<Tool, { type: 'building' }>, x: number, y: number): string | null {
  return tool.moving !== undefined
    ? store.dispatch({ type: 'moveBuilding', buildingId: tool.moving, x, y, rot: tool.rot })
    : store.dispatch({ type: 'placeBuilding', kind: tool.kind, x, y, rot: tool.rot, house: tool.house });
}
