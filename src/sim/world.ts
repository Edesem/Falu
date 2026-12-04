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

/**
 * A point on dry land just outside a region's vertex `i` (wrapping around), pushed away from the region's centre
 * until it clears the edge by at least `gap`. Used for banks, jetties and where the fishers stand.
 */
export function bankPoint(region: Region, i: number, gap: number): [number, number] {
  const pts = region.points;
  const v = pts[((i % pts.length) + pts.length) % pts.length];
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length;
  const cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  const len = Math.hypot(v[0] - cx, v[1] - cy) || 1;
  const dx = (v[0] - cx) / len;
  const dy = (v[1] - cy) / len;
  let step = gap;
  let p: [number, number] = [v[0] + dx * step, v[1] + dy * step];
  while (distanceToPolygon(p, pts) < gap * 0.99 && step < gap + 3) {
    step += 0.05;
    p = [v[0] + dx * step, v[1] + dy * step];
  }
  return p;
}
