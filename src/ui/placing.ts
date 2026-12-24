import type { GameStore } from '../sim/store';
import type { Tool } from './uiState';

/**
 * A finger or a pen has no hover and no turn keys, so its tap only stands the building there, to be turned and then
 * placed from the bar. A mouse click places at once.
 */
export function stagesOnTap(tool: Tool | null, pointerType: string): boolean {
  return tool?.type === 'building' && pointerType !== 'mouse';
}

/**
 * Where a moving pointer shows the tool. A finger moving the map would leave a building's ghost where it lifted, looking
 * like a preview waiting to be placed.
 */
export function hoverPoint(tool: Tool | null, pointerType: string, at: [number, number] | null): [number, number] | null {
  return pointerType === 'mouse' || (tool && tool.type !== 'building') ? at : null;
}

/** The point kept for a tool picked or turned later: a finger or pen has left the map by then. */
export function rememberedPoint(pointerType: string, at: [number, number] | null): [number, number] | null {
  return pointerType === 'mouse' ? at : null;
}

/** Whether the tool's box must be drawn again: the tool changed, or the village did while a tapped preview stands. */
export function previewStale(tool: Tool | null, shown: unknown, version: number, shownVersion: number): boolean {
  return tool !== shown || (tool?.type === 'building' && !!tool.at && version !== shownVersion);
}

/** Puts up (or sets down again) the building in hand at a ground point. Returns why not, or null. */
export function placeBuildingTool(store: GameStore, tool: Extract<Tool, { type: 'building' }>, x: number, y: number): string | null {
  return tool.moving !== undefined
    ? store.dispatch({ type: 'moveBuilding', buildingId: tool.moving, x, y, rot: tool.rot })
    : store.dispatch({ type: 'placeBuilding', kind: tool.kind, x, y, rot: tool.rot, house: tool.house });
}
