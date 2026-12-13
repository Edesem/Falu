import balance from './balance.json';
import { distanceToPolygon, obbOverlap, pointInObb, pointInPolygon, type Obb } from './geom';
import type { Building, GameMap, Plot, Region } from './map';
import type { GameNode } from './nodes';
import { treesWithin } from './nodeIndex';
import { pathSamples } from './paths';
import { nearestOnPolyline } from './spline';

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

/** What the ground queries read from a game. */
export interface World {
  map: GameMap;
  plots: readonly Plot[];
  buildings: readonly Building[];
  nodes: readonly GameNode[];
}

/** How close to a tree's centre the ground still counts as under its crown, which is not open ground (`nodes.treeClearance`). */
export const TREE_CLEARANCE = balance.nodes.treeClearance;

/** The tree nodes (stumps included, unless `keep` rejects them) whose centres lie within `r` of a point. */
export function treesNear(world: Pick<World, 'nodes'>, x: number, y: number, r: number, keep?: (n: GameNode) => boolean): GameNode[] {
  return treesWithin(world.nodes, x, y, r, keep);
}

/** The plots and buildings whose boxes overlap the given box (touching does not count). */
export function obstaclesOverlapping(world: Pick<World, 'plots' | 'buildings'>, box: Obb): ({ kind: 'plot'; plot: Plot } | { kind: 'building'; building: Building })[] {
  return [
    ...world.plots.filter((p) => obbOverlap(box, p)).map((plot) => ({ kind: 'plot' as const, plot })),
    ...world.buildings.filter((b) => obbOverlap(box, b)).map((building) => ({ kind: 'building' as const, building })),
  ];
}

/**
 * Whether a world point is open meadow: on the map, and not in the lake or the clay pit, on a path, in a plot or a
 * building's footprint, or under a tree (only those `treeCounts` accepts, when given). Stones and bushes are found with the node queries, not here.
 */
export function isOpenGround(world: World, x: number, y: number, treeCounts?: (n: GameNode) => boolean): boolean {
  const { map } = world;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return false;
  if (inRegion(map, 'pond', x, y) || inRegion(map, 'clay', x, y)) return false;
  if (world.plots.some((p) => pointInObb([x, y], p)) || world.buildings.some((b) => pointInObb([x, y], b))) return false;
  if (map.paths.some((p) => nearestOnPolyline(pathSamples(p), [x, y]).dist <= p.width / 2)) return false;
  return treesNear(world, x, y, TREE_CLEARANCE, treeCounts).length === 0;
}
