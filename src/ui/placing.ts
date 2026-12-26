import type { GameStore } from '../sim/store';
import type { Tool } from './uiState';

/**
 * A finger or a pen has no hover and no turn keys, so its tap only stands the building there, to be turned and then
 * placed from the bar. A mouse click places at once, but for a bridge: that is stood first for everyone, to choose its size.
 */
export function stagesOnTap(tool: Tool | null, pointerType: string): boolean {
  return tool?.type === 'building' && (pointerType !== 'mouse' || tool.kind === 'bridge');
}

/** A mouse, or a pen held over the glass without touching it: a pointer that stays on the map to be followed. */
function hovers(pointerType: string, buttons: number): boolean {
  return pointerType === 'mouse' || (pointerType === 'pen' && buttons === 0);
}

/**
 * Where a moving pointer shows the tool. A finger moving the map would leave a building's ghost where it lifted, looking
 * like a preview waiting to be placed.
 */
export function hoverPoint(tool: Tool | null, pointerType: string, at: [number, number] | null, buttons: number): [number, number] | null {
  return hovers(pointerType, buttons) || (tool && tool.type !== 'building') ? at : null;
}

/** The point kept for a tool picked or turned later: a finger, or a pen that touched, has left the map by then. */
export function rememberedPoint(pointerType: string, at: [number, number] | null, buttons: number): [number, number] | null {
  return hovers(pointerType, buttons) ? at : null;
}

/** Whether a pointer leaving the map takes the building's ghost with it: a pen lifted out of hover range is gone. */
export function dropsOnLeave(tool: Tool | null, pointerType: string): boolean {
  return tool?.type === 'building' && pointerType === 'pen';
}

/**
 * Whether a press on the map takes a tapped preview back in hand: a left mouse click, which then places where it
 * clicked. Moving the mouse does not, or the preview would be gone on the way to its Place button.
 */
export function takesBack(tool: Tool | null, pointerType: string, button: number, altKey: boolean): tool is Extract<Tool, { type: 'building' }> {
  return tool?.type === 'building' && !!tool.at && pointerType === 'mouse' && button === 0 && !altKey;
}

/** Whether the tool's box must be drawn again: the tool changed, or the village did while a tapped preview stands. */
export function previewStale(tool: Tool | null, shown: unknown, version: number, shownVersion: number): boolean {
  return tool !== shown || (tool?.type === 'building' && !!tool.at && version !== shownVersion);
}

/** Puts up (or sets down again) the building in hand at a ground point. Returns why not, or null. */
export function placeBuildingTool(store: GameStore, tool: Extract<Tool, { type: 'building' }>, x: number, y: number): string | null {
  if (tool.kind === 'bridge') return store.dispatch({ type: 'placeBridge', x, y, rot: tool.rot, ...tool.bridge });
  return tool.moving !== undefined
    ? store.dispatch({ type: 'moveBuilding', buildingId: tool.moving, x, y, rot: tool.rot })
    : store.dispatch({ type: 'placeBuilding', kind: tool.kind, x, y, rot: tool.rot, house: tool.house });
}
