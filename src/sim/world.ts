import balance from './balance.json';
import { distanceToPolygon, obbOverlap, pointInObb, pointInPolygon, type Obb } from './geom';
import { inStream, streamDistance } from './streams';
import { buildingHitsBox, inShape } from './fieldShape';
import type { Building, GameMap, Plot, Region, Stream } from './map';
import type { GameNode } from './nodes';
import { anyTreeWithin, treesWithin } from './nodeIndex';
import { distanceToPath } from './paths';

/** Questions about the continuous world, answered from the map's polygons. */

/** Whether a world point lies inside a region of the given kind. */
export function inRegion(map: Pick<GameMap, 'regions'>, kind: Region['kind'], x: number, y: number): boolean {
  // A point on the edge counts as inside, within `pointInPolygon`'s tiny tolerance, hence the hair of slack on the box.
  return map.regions.some((r) => r.kind === kind && !polygonFar(r, x, y, EDGE_SLACK) && pointInPolygon([x, y], r.points));
}

/** Slack on a region's box for inside tests, well above `pointInPolygon`'s on-edge tolerance. */
const EDGE_SLACK = 1e-6;

/** Signed distance from a point to the nearest region of the kind: negative inside, positive outside, Infinity if there is none. */
export function distanceToRegion(map: Pick<GameMap, 'regions'>, kind: Region['kind'], x: number, y: number): number {
  let best = Infinity;
  for (const r of map.regions) if (r.kind === kind) best = Math.min(best, distanceToPolygon([x, y], r.points));
  return best;
}

/**
 * Whether a point is within `r` of a region of the kind (inside counts): `distanceToRegion(...) <= r`, but regions whose box is
 * further than `r` away are skipped without measuring. World generation asks it of every cell of the map.
 */
export function nearRegion(map: Pick<GameMap, 'regions'>, kind: Region['kind'], x: number, y: number, r: number): boolean {
  for (const reg of map.regions) if (reg.kind === kind && !polygonFar(reg, x, y, Math.max(r, EDGE_SLACK)) && distanceToPolygon([x, y], reg.points) <= r) return true;
  return false;
}

/**
 * Signed distance from a point to the nearest water, the lake or any river or creek: negative in the water, positive on dry land,
 * Infinity if the map has none. Exact up to `limit`; further out it may return any larger value, which lets far points skip the search.
 */
export function distanceToWater(map: Pick<GameMap, 'regions' | 'streams'>, x: number, y: number, limit = Infinity): number {
  let best = Infinity;
  for (const r of map.regions) {
    if (r.kind !== 'pond') continue;
    if (limit < Infinity && polygonFar(r, x, y, limit)) continue;
    best = Math.min(best, distanceToPolygon([x, y], r.points));
  }
  for (const s of map.streams ?? []) best = Math.min(best, streamDistance(s, x, y, Math.min(limit, best)));
  return best;
}

/** Whether a point is further than `r` from a polygon region's bounding box (so certainly further than `r` from the region). */
function polygonFar(r: Region, x: number, y: number, limit: number): boolean {
  let box = regionBoxes.get(r);
  if (!box) {
    const xs = r.points.map((p) => p[0]);
    const ys = r.points.map((p) => p[1]);
    box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    regionBoxes.set(r, box);
  }
  return x < box[0] - limit || x > box[2] + limit || y < box[1] - limit || y > box[3] + limit;
}
const regionBoxes = new WeakMap<Region, [number, number, number, number]>();

/** Whether a world point is in water: the lake, or a river or creek. */
export function inWater(map: Pick<GameMap, 'regions' | 'streams'>, x: number, y: number): boolean {
  for (const r of map.regions) if (r.kind === 'pond' && !polygonFar(r, x, y, 0) && pointInPolygon([x, y], r.points)) return true;
  return (map.streams ?? []).some((s) => inStream(s, x, y));
}

/**
 * A point on dry land beside a river, for the `i`th person standing at it: the banks are walked from the stretch nearest `near`,
 * `spacing` apart along the centreline, alternating sides and set `gap` off the water.
 */
export function riverBankPoint(
  river: Stream,
  near: [number, number],
  i: number,
  gap: number,
  spacing: number,
  bounds?: { width: number; height: number },
): [number, number] {
  const pts = river.points;
  let start = 0;
  let best = Infinity;
  pts.forEach((p, k) => {
    const d = Math.hypot(p[0] - near[0], p[1] - near[1]);
    if (d < best) [best, start] = [d, k];
  });
  const stepIdx = Math.max(1, Math.round(spacing / (pathStep(pts) || 0.5)));
  const pair = Math.floor(i / 2);
  const dir = pair % 2 === 0 ? 1 : -1;
  const k = Math.max(0, Math.min(pts.length - 1, start + dir * Math.ceil(pair / 2) * stepIdx));
  const side = i % 2 === 0 ? 1 : -1;
  const at = (j: number, sd: number): [number, number] => {
    const a = pts[Math.max(0, j - 1)];
    const b = pts[Math.min(pts.length - 1, j + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const off = (river.widths[j] / 2 + gap) * sd;
    return [pts[j][0] - ((b[1] - a[1]) / len) * off, pts[j][1] + ((b[0] - a[0]) / len) * off];
  };
  const onMap = (p: [number, number]) => !bounds || (p[0] >= 0 && p[1] >= 0 && p[0] <= bounds.width && p[1] <= bounds.height);
  // A bank that falls off the map is taken from the other side, and where both do, from the nearest stretch with one on it.
  for (let d = 0; d < pts.length; d++)
    for (const j of [k + d * dir, k - d * dir]) {
      if (j < 0 || j >= pts.length) continue;
      for (const sd of [side, -side]) if (onMap(at(j, sd))) return at(j, sd);
    }
  const [x, y] = at(k, side);
  return [Math.min(bounds!.width, Math.max(0, x)), Math.min(bounds!.height, Math.max(0, y))];
}

const pathStep = (pts: readonly [number, number][]) => (pts.length > 1 ? Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) : 0);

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
    ...world.buildings.filter((b) => buildingHitsBox(b, box)).map((building) => ({ kind: 'building' as const, building })),
  ];
}

/**
 * Whether a world point is open meadow: on the map, and not in the lake, a river or creek, or the clay pit, on a path, in a plot or a
 * building's footprint, or under a tree (only those `treeCounts` accepts, when given). Stones and bushes are found with the node queries, not here.
 */
export function isOpenGround(world: World, x: number, y: number, treeCounts?: (n: GameNode) => boolean): boolean {
  const { map } = world;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return false;
  if (inWater(map, x, y) || inRegion(map, 'clay', x, y)) return false;
  if (world.plots.some((p) => pointInObb([x, y], p)) || world.buildings.some((b) => (b.shape ? inShape([x, y], b.shape) : pointInObb([x, y], b)))) return false;
  if (map.paths.some((p) => distanceToPath(p, x, y, p.width / 2) <= p.width / 2)) return false;
  return !anyTreeWithin(world.nodes, x, y, TREE_CLEARANCE, treeCounts);
}
