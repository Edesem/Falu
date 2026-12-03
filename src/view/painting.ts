export type Tile = [number, number];

/**
 * While dragging the street tool, paint only when the pointer enters a new tile
 * that can take a street. Blocked tiles are skipped quietly; the hover already shows red.
 */
export function shouldPaint(last: Tile | null, tile: Tile, blocked: boolean): boolean {
  if (last && last[0] === tile[0] && last[1] === tile[1]) return false;
  return !blocked;
}
