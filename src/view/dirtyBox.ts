/** A rectangle of tiles, x1 and y1 exclusive. */
export interface TileBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The tiles of the ground texture to repaint after the map changed from `prev` to `next`
 * (one entry per tile): every changed tile plus one tile around it, since borders between
 * kinds of ground wander into neighbouring tiles. Null when nothing changed.
 */
export function dirtyTileBox<T>(prev: readonly T[] | undefined, next: readonly T[], width: number, height: number): TileBox | null {
  const all = { x0: 0, y0: 0, x1: width, y1: height };
  if (!prev || prev.length !== next.length) return all;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < next.length; i++) {
    if (prev[i] === next[i]) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) return null;
  return { x0: Math.max(0, x0 - 1), y0: Math.max(0, y0 - 1), x1: Math.min(width, x1 + 2), y1: Math.min(height, y1 + 2) };
}
