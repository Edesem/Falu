import { distanceToPolygon, pointInPolygon } from './geom';
import type { GameMap, Region } from './map';

/** Questions about the continuous world, answered from the map's polygons. */

/** Whether a world point lies inside a region of the given kind. */
export function inRegion(map: Pick<GameMap, 'regions'>, kind: Region['kind'], x: number, y: number): boolean {
  return map.regions.some((r) => r.kind === kind && pointInPolygon([x, y], r.points));
}

/** Signed distance from a point to the nearest region of the kind: negative inside, positive outside, Infinity if there is none. */
export function distanceToRegion(map: Pick<GameMap, 'regions'>, kind: Region['kind'], x: number, y: number): number {
  let best = Infinity;
  for (const r of map.regions) if (r.kind === kind) best = Math.min(best, distanceToPolygon([x, y], r.points));
  return best;
}
