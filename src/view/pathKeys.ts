import balance from '../sim/balance.json';
import type { GameMap } from '../sim/map';
import { pathSamples, tilesNearPolyline } from '../sim/paths';

/** A short stable string for a path's control points. */
export function pathKey(points: readonly (readonly [number, number])[]): string {
  let h = 2166136261;
  for (const [x, y] of points) for (const v of [Math.round(x * 1000), Math.round(y * 1000)]) h = Math.imul(h ^ v, 16777619) >>> 0;
  return `${points.length}.${h.toString(36)}`;
}

/**
 * For every tile (row by row) a key naming the paths that can colour it, or '' if none can. Comparing two maps' keys tells
 * which tiles of the ground texture need repainting after a path was drawn, bent or removed.
 */
export function pathTileKeys(map: Pick<GameMap, 'paths' | 'width' | 'height'>): string[] {
  const keys: string[] = new Array(map.width * map.height).fill('');
  for (const path of map.paths) {
    // A tile's pixels reach the path from up to a tile's half diagonal away from its centre.
    const reach = path.width / 2 + balance.paths.softEdge + Math.SQRT1_2;
    const key = `${path.id}:${pathKey(path.points)};`;
    for (const i of tilesNearPolyline(pathSamples(path), reach, map.width, map.height)) keys[i] += key;
  }
  return keys;
}
