import balance from './balance.json';
import { obbCorners, pointInObb, type Pt } from './geom';
import type { Building, BuildingKind, GameMap, Plot } from './map';
import { isStump, type GameNode } from './nodes';
import { pathCrossings, type Crossing } from './crossings';
import { distanceToWater, inWater } from './world';

export type { Pt };

/**
 * How villagers find their way: the shortest walk between two points that goes round everything solid.
 *
 * The map is gridless, so the search is too. Every obstacle (a building, a plot, a tree, a bush, a stone, a rock outcrop) becomes
 * a small convex shape, grown by `WALK_CLEARANCE` so nobody brushes the walls. The shortest way round such shapes always bends
 * only at their corners, so the search looks at the start, the goal and those corners (a "visibility graph": two points are joined
 * when the straight line between them is clear). A* then picks the cheapest chain of corners, and because the answer is a chain of
 * straight lines it is the true shortest path, not an approximation that wobbles like a path over a lattice would. Dijkstra on a
 * lattice of cells would also find a short way, but it would pay for every cell of the map, bend in 45 degree steps, and need the
 * tile logic this game avoids; A* is Dijkstra with a "which way is the goal" hint, so it looks at far fewer places.
 *
 * Water is handled by sampling along each candidate line, and a bridge or ford (where a street runs through a stream) is open to walk.
 */

/** How far a walker keeps from the edge of anything solid. */
export const WALK_CLEARANCE = 0.12;

/** The slice of the game these queries read (a `GameState` is one, so is a hand-made test world). */
export interface PathWorld {
  map: GameMap;
  plots: readonly Plot[];
  buildings: readonly Building[];
  nodes: readonly GameNode[];
}

/** Flat ground that people may cross: the green and the clay pit are not in the way. */
const WALK_OVER: readonly BuildingKind[] = ['green', 'clayPit'];

const RADIUS = balance.placement.nodeRadius as Record<string, number>;

/** Whether a node is standing in the way: a living tree or bush, a stone or an outcrop with something left. Sheep wander, so they never block. */
function solidNode(n: GameNode): boolean {
  if (n.kind === 'sheep') return false;
  if (n.kind === 'tree' || n.kind === 'bush') return !isStump(n);
  return n.amount > 0;
}

/** A convex obstacle, counter-clockwise, with what the tests need to be quick. */
interface Shape {
  pts: Pt[];
  /** Outward edge normals (unit length) and each edge's offset, so a point is inside when every `n . p - d` is negative. */
  nx: number[];
  ny: number[];
  d: number[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  /** Radius of a circle round the whole shape. */
  reach: number;
}

function shapeOf(pts: Pt[]): Shape {
  const n = pts.length;
  const nx: number[] = [];
  const ny: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    nx.push(ey / len);
    ny.push(-ex / len);
    d.push((ey / len) * a[0] + (-ex / len) * a[1]);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const cx = xs.reduce((t, v) => t + v, 0) / n;
  const cy = ys.reduce((t, v) => t + v, 0) / n;
  return { pts, nx, ny, d, minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys), cx, cy, reach: Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) };
}

const EPS = 1e-6;

/** Whether a point is strictly inside a shape. */
function inside(sh: Shape, x: number, y: number): boolean {
  if (x < sh.minX || x > sh.maxX || y < sh.minY || y > sh.maxY) return false;
  for (let i = 0; i < sh.d.length; i++) if (sh.nx[i] * x + sh.ny[i] * y - sh.d[i] >= -EPS) return false;
  return true;
}

/** Whether the open segment a-b passes through the inside of a shape (running along its edge or touching a corner does not). */
function cuts(sh: Shape, ax: number, ay: number, bx: number, by: number): boolean {
  if (Math.max(ax, bx) < sh.minX || Math.min(ax, bx) > sh.maxX || Math.max(ay, by) < sh.minY || Math.min(ay, by) > sh.maxY) return false;
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < sh.d.length; i++) {
    const s0 = sh.nx[i] * ax + sh.ny[i] * ay - sh.d[i];
    const sd = sh.nx[i] * dx + sh.ny[i] * dy;
    if (Math.abs(sd) < 1e-12) {
      if (s0 >= -EPS) return false;
    } else {
      const t = (-EPS - s0) / sd;
      if (sd > 0) t1 = Math.min(t1, t);
      else t0 = Math.max(t0, t);
    }
    if (t0 >= t1 - 1e-9) return false;
  }
  return true;
}

const SIDES = 8;

function circleShape(x: number, y: number, r: number): Shape {
  // A regular polygon whose edges are `r` away at their nearest, so it holds the whole circle; its corners are what the path bends round.
  const R = r / Math.cos(Math.PI / SIDES);
  return shapeOf(Array.from({ length: SIDES }, (_, i): Pt => [x + Math.cos((i / SIDES) * Math.PI * 2) * R, y + Math.sin((i / SIDES) * Math.PI * 2) * R]));
}

function boxShape(b: { x: number; y: number; rot: number; w: number; h: number }, grow: number): Shape {
  return shapeOf(obbCorners({ x: b.x, y: b.y, rot: b.rot, w: b.w + 2 * grow, h: b.h + 2 * grow }));
}

/** Everything solid that the walk may meet, as grown shapes; `grow` is the clearance. Only those whose reach touches the ellipse of walks no longer than `bound`. */
function obstaclesFor(world: PathWorld, from: Pt, to: Pt, bound: number, grow: number): Shape[] {
  const out: Shape[] = [];
  const near = (x: number, y: number, r: number) => bound === Infinity || Math.hypot(x - from[0], y - from[1]) + Math.hypot(x - to[0], y - to[1]) - 2 * r <= bound;
  for (const b of world.buildings) {
    if (WALK_OVER.includes(b.kind)) continue;
    if (near(b.x, b.y, Math.hypot(b.w, b.h) / 2 + grow)) out.push(boxShape(b, grow));
  }
  for (const p of world.plots) if (near(p.x, p.y, Math.hypot(p.w, p.h) / 2 + grow)) out.push(boxShape(p, grow));
  for (const n of world.nodes) {
    if (!solidNode(n)) continue;
    const r = (RADIUS[n.kind] ?? 0.3) + grow;
    if (near(n.x, n.y, r)) out.push(circleShape(n.x, n.y, r));
  }
  return out;
}

/** Streets that run through a stream, found once per map and kept until the map's streets or streams change. */
const crossingCache = new WeakMap<GameMap, { sig: string; list: Crossing[] }>();
function crossingsOf(map: GameMap): Crossing[] {
  if (!(map.streams ?? []).length || !map.paths.length) return [];
  const sig = `${map.paths.length}:${map.paths.reduce((t, p) => t + p.points.length, 0)}:${map.streams!.length}`;
  let c = crossingCache.get(map);
  if (!c || c.sig !== sig) crossingCache.set(map, (c = { sig, list: pathCrossings(map) }));
  return c.list;
}

/** Half the width of the street over a bridge or ford, which is as far off its line as anyone walks in the water. */
const DECK_HALF = 0.45;

function onCrossing(list: readonly Crossing[], x: number, y: number): boolean {
  for (const c of list) {
    const dx = x - c.x;
    const dy = y - c.y;
    if (Math.abs(dx) > c.length || Math.abs(dy) > c.length) continue;
    const along = dx * Math.cos(c.angle) + dy * Math.sin(c.angle);
    const across = -dx * Math.sin(c.angle) + dy * Math.cos(c.angle);
    if (Math.abs(along) <= c.length / 2 + 0.05 && Math.abs(across) <= DECK_HALF) return true;
  }
  return false;
}

/** Whether the map has any water at all. */
const hasWater = (map: GameMap) => (map.streams ?? []).length > 0 || map.regions.some((r) => r.kind === 'pond');

/**
 * Whether someone cannot stand at a world point: off the map, in the water, in a building or a plot, or on a tree, bush, stone or
 * rock outcrop (inside its own radius; its edge is open, which is where gatherers stand).
 */
export function blockedAt(world: PathWorld, x: number, y: number): boolean {
  const { map } = world;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return true;
  if (inWater(map, x, y)) return true;
  if (world.buildings.some((b) => pointInObb([x, y], b)) || world.plots.some((p) => pointInObb([x, y], p))) return true;
  return world.nodes.some((n) => solidNode(n) && Math.hypot(n.x - x, n.y - y) < (RADIUS[n.kind] ?? 0.3));
}

const WATER_GAP = 0.15;
const SAMPLE_STEP = 0.25;

/** Dry corners to bend round on the shores in the ellipse: the lake's vertices pushed out, points beside each stream's banks, and the dry ends of every bridge and ford. */
function shoreVertices(map: GameMap, near: (x: number, y: number) => boolean, crossings: readonly Crossing[]): Pt[] {
  const out: Pt[] = [];
  const dry = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height && distanceToWater(map, p[0], p[1], WATER_GAP * 2) >= WATER_GAP;
  for (const r of map.regions) {
    if (r.kind !== 'pond') continue;
    const cx = r.points.reduce((t, p) => t + p[0], 0) / r.points.length;
    const cy = r.points.reduce((t, p) => t + p[1], 0) / r.points.length;
    for (const v of r.points) {
      if (!near(v[0], v[1])) continue;
      const len = Math.hypot(v[0] - cx, v[1] - cy) || 1;
      for (let push = WATER_GAP; push <= 3; push += 0.05) {
        const p: Pt = [v[0] + ((v[0] - cx) / len) * push, v[1] + ((v[1] - cy) / len) * push];
        if (dry(p)) {
          out.push(p);
          break;
        }
      }
    }
  }
  for (const st of map.streams ?? []) {
    const pts = st.points;
    for (let i = 0; i < pts.length; i += 2) {
      if (!near(pts[i][0], pts[i][1])) continue;
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = (st.widths[i] ?? 0) / 2 + WATER_GAP + 0.1;
      for (const side of [1, -1]) {
        const p: Pt = [pts[i][0] - ((b[1] - a[1]) / len) * off * side, pts[i][1] + ((b[0] - a[0]) / len) * off * side];
        if (dry(p)) out.push(p);
      }
    }
  }
  for (const c of crossings) {
    for (const side of [1, -1]) {
      const p: Pt = [c.x + Math.cos(c.angle) * (c.length / 2 + WATER_GAP + 0.1) * side, c.y + Math.sin(c.angle) * (c.length / 2 + WATER_GAP + 0.1) * side];
      if (near(p[0], p[1]) && dry(p)) out.push(p);
    }
  }
  return out;
}

/** Most corners one search will look at; a bigger tangle is given up on (callers fall back to a straight walk). */
const MAX_VERTICES = 1500;

/** One search over everything that can matter for walks no longer than `bound`. Returns the path, or null when there is none among those obstacles. */
function search(world: PathWorld, from: Pt, to: Pt, bound: number): Pt[] | null {
  const { map } = world;
  const crossings = crossingsOf(map);
  const water = hasWater(map);
  const near = (x: number, y: number) => bound === Infinity || Math.hypot(x - from[0], y - from[1]) + Math.hypot(x - to[0], y - to[1]) <= bound;
  // Anything the walker starts in or is going into does not stop them (their own house, the field they work in).
  const shapes = obstaclesFor(world, from, to, bound, WALK_CLEARANCE).filter((sh) => !inside(sh, from[0], from[1]) && !inside(sh, to[0], to[1]));
  const clear = (a: Pt, b: Pt): boolean => {
    for (const sh of shapes) if (cuts(sh, a[0], a[1], b[0], b[1])) return false;
    if (water) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.ceil(len / SAMPLE_STEP);
      for (let k = 1; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n;
        const y = a[1] + ((b[1] - a[1]) * k) / n;
        if (!inWater(map, x, y)) continue;
        // Someone standing at the waterside (or in it) may step out of it, and a bridge or ford is walkable.
        if (Math.hypot(x - from[0], y - from[1]) < 0.4 || Math.hypot(x - to[0], y - to[1]) < 0.4) continue;
        if (onCrossing(crossings, x, y)) continue;
        return false;
      }
    }
    return true;
  };

  if (clear(from, to)) return [from, to];

  const verts: Pt[] = [from, to];
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height;
  for (const sh of shapes) {
    for (const p of sh.pts) {
      if (!onMap(p) || shapes.some((o) => o !== sh && inside(o, p[0], p[1]))) continue;
      verts.push(p);
    }
  }
  if (water) {
    for (const p of shoreVertices(map, near, crossings)) if (!shapes.some((o) => inside(o, p[0], p[1]))) verts.push(p);
  }
  if (verts.length > MAX_VERTICES) return null;

  // A*: the cost so far plus the straight distance still to go, which never overestimates. Neighbours are worked out when a corner is reached.
  const n = verts.length;
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = (i: number) => Math.hypot(verts[i][0] - to[0], verts[i][1] - to[1]);
  g[0] = 0;
  const open = new Set<number>([0]);
  while (open.size) {
    let cur = -1;
    let best = Infinity;
    for (const i of open) {
      const f = g[i] + h(i);
      if (f < best) [best, cur] = [f, i];
    }
    if (cur === 1) break;
    open.delete(cur);
    closed[cur] = 1;
    for (let j = 0; j < n; j++) {
      if (closed[j] || j === cur) continue;
      const step = Math.hypot(verts[j][0] - verts[cur][0], verts[j][1] - verts[cur][1]);
      if (g[cur] + step >= g[j] - 1e-12) continue;
      if (!clear(verts[cur], verts[j])) continue;
      g[j] = g[cur] + step;
      prev[j] = cur;
      open.add(j);
    }
  }
  if (prev[1] < 0) return null;
  const path: Pt[] = [];
  for (let i = 1; i >= 0; i = prev[i]) path.push(verts[i]);
  return path.reverse();
}

/**
 * The shortest way on foot from one point to another, as a list of points to walk between (first the start, last the goal), or
 * null when there is no way (the goal is walled in, off the map, or across water with no crossing).
 */
export function findPath(world: PathWorld, from: Pt, to: Pt): Pt[] | null {
  const { map } = world;
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height;
  if (!onMap(from) || !onMap(to)) return null;
  const direct = Math.hypot(to[0] - from[0], to[1] - from[1]);
  // First look only at things near the straight line: if the best walk found is no longer than the area looked at allows, nothing
  // outside it could have made a shorter one. Otherwise look wider, up to the whole map.
  let bound = direct * 1.3 + 4;
  for (;;) {
    const path = search(world, from, to, bound);
    if (path) {
      const len = pathLength(path);
      if (bound === Infinity || len <= bound) return path;
      bound = len;
    } else if (bound === Infinity) return null;
    else bound = bound * 2 > 4 * Math.hypot(map.width, map.height) ? Infinity : bound * 2;
  }
}

/** How long a path is. */
export function pathLength(path: readonly Pt[]): number {
  let t = 0;
  for (let i = 1; i < path.length; i++) t += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return t;
}

/** The point a fraction (0..1) of the way along a path's length. */
export function pointAlong(path: readonly Pt[], fraction: number): Pt {
  if (path.length === 1) return [path[0][0], path[0][1]];
  const total = pathLength(path);
  const last = path[path.length - 1];
  if (total <= 1e-12 || fraction >= 1) return [last[0], last[1]];
  if (fraction <= 0) return [path[0][0], path[0][1]];
  let left = fraction * total;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (left <= seg) {
      const f = seg === 0 ? 1 : left / seg;
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f];
    }
    left -= seg;
  }
  return [last[0], last[1]];
}
