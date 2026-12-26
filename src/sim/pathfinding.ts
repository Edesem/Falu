import balance from './balance.json';
import { landJoins } from './landmass';
import { MinHeap } from './heap';
import { roadRoute, routeCost } from './roads';
import { closestOnSegment, obbCorners, pointInObb, type Pt } from './geom';
import { turnKey, type Building, type GameMap, type Plot } from './map';
import type { GameNode } from './nodes';
import { anyStandingWithin, standingWithin } from './nodeIndex';
import { pathCrossings, type Crossing } from './crossings';
import { bridgesKey } from './decks';
import { greenDressOn, greenSolids } from './greenLayout';
import { isDrawn } from './fieldShape';
import { inSolid, solidBox, WALK_OVER } from './solid';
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
 * Water is handled by sampling along each candidate line, and a bridge or ford (where a street runs through a creek) is open to walk.
 */

/** How far a walker keeps from the edge of anything solid. */
export const WALK_CLEARANCE = balance.orders.collision.clearance;

/** The slice of the game these queries read (a `GameState` is one, so is a hand-made test world). */
export interface PathWorld {
  map: GameMap;
  plots: readonly Plot[];
  buildings: readonly Building[];
  nodes: readonly GameNode[];
  /** The day and the festivals held say what stands on the green (`greenDressOn`). */
  day?: number;
  festival?: { history?: readonly { id: string; day: number; held: boolean }[] };
}

/** How far round the things on the green people walk: closer than round a wall, so that whoever stands beside one is clear of it. */
const GREEN_GAP = 0.06;

/** How wide each kind of node is to someone walking: a tree is its trunk, not its crown, so people can wind between the trees of a forest. */
const RADIUS = balance.orders.collision.radius as Record<string, number>;
/** How wide the widest kind of node is. */
const WIDEST_NODE = Math.max(0.3, ...Object.values(RADIUS));

/**
 * Whether a node is standing in the way: everything but sheep, which wander. Picked-clean bushes count too (they are small,
 * and it keeps the set of obstacles changing only when a node is added or removed, which is what the route cache watches).
 */
function solidNode(n: GameNode): boolean {
  return n.kind !== 'sheep';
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

function circleShape(x: number, y: number, r: number): Shape {
  // A regular polygon whose edges are `r` away at their nearest, so it holds the whole circle; its corners are what the path bends round.
  // Small things (a trunk, a bush) get six sides, since a forest holds thousands of them; a big rock gets ten.
  const sides = r < 0.6 ? 6 : 10;
  const R = r / Math.cos(Math.PI / sides);
  return shapeOf(Array.from({ length: sides }, (_, i): Pt => [x + Math.cos((i / sides) * Math.PI * 2) * R, y + Math.sin((i / sides) * Math.PI * 2) * R]));
}

function boxShape(b: { x: number; y: number; rot: number; w: number; h: number }, grow: number): Shape {
  return shapeOf(obbCorners({ x: b.x, y: b.y, rot: b.rot, w: b.w + 2 * grow, h: b.h + 2 * grow }));
}

/** Obstacles filed by the map cells they touch, so a test looks only at what is near the line. The cells are for sampling only. */
class ShapeGrid {
  private static readonly CELL = 2;
  private cols: number;
  private rows: number;
  private cells: (number[] | undefined)[];
  private seen: Uint32Array;
  private stamp = 0;
  constructor(
    readonly shapes: Shape[],
    width: number,
    height: number,
  ) {
    this.cols = Math.floor(width / ShapeGrid.CELL) + 1;
    this.rows = Math.floor(height / ShapeGrid.CELL) + 1;
    this.cells = new Array(this.cols * this.rows);
    this.seen = new Uint32Array(shapes.length);
    shapes.forEach((sh, i) => {
      // Shapes that hang over the map's edge are filed in the edge cells.
      for (let cy = this.row(sh.minY); cy <= this.row(sh.maxY); cy++)
        for (let cx = this.col(sh.minX); cx <= this.col(sh.maxX); cx++) {
          const list = this.cells[cy * this.cols + cx];
          if (list) list.push(i);
          else this.cells[cy * this.cols + cx] = [i];
        }
    });
  }
  private col = (x: number) => Math.max(0, Math.min(this.cols - 1, Math.floor(x / ShapeGrid.CELL)));
  private row = (y: number) => Math.max(0, Math.min(this.rows - 1, Math.floor(y / ShapeGrid.CELL)));

  /** Whether the segment passes through the inside of any shape not in `skip`. */
  cuts(ax: number, ay: number, bx: number, by: number, skip?: ReadonlySet<Shape>): boolean {
    const C = ShapeGrid.CELL;
    this.stamp++;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const long = len2 > 4 * C * C;
    for (let cy = this.row(Math.min(ay, by)); cy <= this.row(Math.max(ay, by)); cy++)
      for (let cx = this.col(Math.min(ax, bx)); cx <= this.col(Math.max(ax, bx)); cx++) {
        const list = this.cells[cy * this.cols + cx];
        if (!list) continue;
        if (long) {
          // A long slanting line crosses only some of the cells in its box: skip the ones it passes far from.
          const px = (cx + 0.5) * C - ax;
          const py = (cy + 0.5) * C - ay;
          const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
          if (Math.hypot(px - dx * t, py - dy * t) > C * 0.75) continue;
        }
        for (const i of list) {
          if (this.seen[i] === this.stamp) continue;
          this.seen[i] = this.stamp;
          if (cuts(this.shapes[i], ax, ay, bx, by) && !skip?.has(this.shapes[i])) return true;
        }
      }
    return false;
  }

  /** The shapes a point is strictly inside. */
  holding(x: number, y: number): Shape[] {
    return (this.cells[this.row(y) * this.cols + this.col(x)] ?? []).map((i) => this.shapes[i]).filter((sh) => inside(sh, x, y));
  }

  /** Whether a point is strictly inside a shape other than `except`. */
  inside(x: number, y: number, except?: Shape): boolean {
    const list = this.cells[this.row(y) * this.cols + this.col(x)];
    if (list) for (const i of list) if (this.shapes[i] !== except && inside(this.shapes[i], x, y)) return true;
    return false;
  }
}

/** Everything solid that the walk may meet, as grown shapes; `grow` is the clearance. Only those whose reach touches the ellipse of walks no longer than `bound`. */
function obstaclesFor(world: PathWorld, from: Pt, to: Pt, bound: number, grow: number): Shape[] {
  const out: Shape[] = [];
  const near = (x: number, y: number, r: number) => bound === Infinity || Math.hypot(x - from[0], y - from[1]) + Math.hypot(x - to[0], y - to[1]) - 2 * r <= bound;
  for (const b of world.buildings) {
    if (b.kind === 'green' && b.done && near(b.x, b.y, Math.hypot(b.w, b.h) / 2 + 1))
      for (const o of greenSolids(b, greenDressOn(world))) out.push('r' in o ? circleShape(o.x, o.y, o.r + Math.min(grow, GREEN_GAP)) : boxShape(o, Math.min(grow, GREEN_GAP)));
    if (WALK_OVER.includes(b.kind)) continue;
    const box = solidBox(b);
    if (!near(box.x, box.y, Math.hypot(box.w, box.h) / 2 + grow)) continue;
    // Someone right against a wall is inside its clearance but not inside it: the walls themselves still stand in the way.
    const grown = boxShape(box, grow);
    const hugging = (p: Pt) => inside(grown, p[0], p[1]) && !pointInObb(p, box);
    out.push((hugging(from) || hugging(to)) && !pointInObb(from, box) && !pointInObb(to, box) ? boxShape(box, 0) : grown);
  }
  for (const p of world.plots) if (near(p.x, p.y, Math.hypot(p.w, p.h) / 2 + grow)) out.push(boxShape(p, grow));
  // A walk no longer than `bound` stays within half of it of the middle: a map has thousands of trees, and most are nowhere near.
  const nodes = bound === Infinity ? world.nodes : standingWithin(world.nodes, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, bound / 2 + WIDEST_NODE + grow);
  for (const n of nodes) {
    if (!solidNode(n)) continue;
    const r = (RADIUS[n.kind] ?? 0.3) + grow;
    if (near(n.x, n.y, r)) out.push(circleShape(n.x, n.y, r));
  }
  return out;
}

/** The streets in a few numbers (how many, and a sum over their control points), to notice one being redrawn. */
function streetsSignature(map: GameMap): string {
  return `${map.paths.length}:${map.paths.reduce((t, p) => t + p.id + p.points.reduce((u, q) => u + q[0] * 7 + q[1], 0), 0).toFixed(3)}`;
}

/** The bridges, and the streets that run through a creek, found once per map and kept until its bridges, streets or streams change. */
const crossingCache = new WeakMap<GameMap, { sig: string; list: Crossing[] }>();
export function crossingsOf(map: GameMap): Crossing[] {
  if (!(map.streams ?? []).length || !(map.paths.length || map.bridges?.length)) return [];
  const sig = `${bridgesKey(map)}:${streetsSignature(map)}:${map.streams!.length}:${map.paths.map((p) => Math.floor(p.built ?? -1)).join()}`;
  let c = crossingCache.get(map);
  if (!c || c.sig !== sig) crossingCache.set(map, (c = { sig, list: pathCrossings(map) }));
  return c.list;
}

/** Half the width of the street over a bridge or ford, which is as far off its line as anyone walks in the water. */
const DECK_HALF = balance.orders.collision.deckHalf;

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
 * rock outcrop (inside its radius and the clearance; just outside is open, which is where gatherers stand).
 */
export function blockedAt(world: PathWorld, x: number, y: number): boolean {
  const { map } = world;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return true;
  if (inWater(map, x, y)) return true;
  if (inSolid(world.buildings, x, y) || world.buildings.some((b) => !isDrawn(b.kind) && WALK_OVER.includes(b.kind) && pointInObb([x, y], b)) || world.plots.some((p) => pointInObb([x, y], p))) return true;
  // Asked for every load carried, every frame: only the nodes near the spot are looked at.
  return anyStandingWithin(world.nodes, x, y, WIDEST_NODE + WALK_CLEARANCE, (n) => solidNode(n) && Math.hypot(n.x - x, n.y - y) < (RADIUS[n.kind] ?? 0.3) + WALK_CLEARANCE);
}

const WATER_GAP = balance.orders.collision.waterGap;
const SAMPLE_STEP = balance.orders.collision.sampleStep;

/** A dry spot to bend round beside the water, with the spots either side of it along the shore (when it has any). */
interface Shore {
  at: Pt;
  beside?: readonly [Pt, Pt];
}

/** Dry corners to bend round on the shores in the ellipse: the lake's vertices pushed out, points beside each stream's banks, and the dry ends of every bridge and ford. */
function shoreVertices(map: GameMap, near: (x: number, y: number) => boolean, crossings: readonly Crossing[]): Shore[] {
  const out: Shore[] = [];
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height;
  const dry = (p: Pt) => onMap(p) && distanceToWater(map, p[0], p[1], WATER_GAP * 2) >= WATER_GAP;
  for (const r of map.regions) {
    if (r.kind !== 'pond') continue;
    const k = r.points.length;
    const cx = r.points.reduce((t, p) => t + p[0], 0) / k;
    const cy = r.points.reduce((t, p) => t + p[1], 0) / k;
    // Each vertex pushed out from the middle until it is clear of the water (kept even if off the map, to be a neighbour).
    const pushed = r.points.map((v): Pt | null => {
      const len = Math.hypot(v[0] - cx, v[1] - cy) || 1;
      for (let push = WATER_GAP; push <= 3; push += 0.05) {
        const p: Pt = [v[0] + ((v[0] - cx) / len) * push, v[1] + ((v[1] - cy) / len) * push];
        if (distanceToWater(map, p[0], p[1], WATER_GAP * 2) >= WATER_GAP) return p;
      }
      return null;
    });
    r.points.forEach((v, i) => {
      const p = pushed[i];
      const before = pushed[(i + k - 1) % k];
      const after = pushed[(i + 1) % k];
      if (p && onMap(p) && near(v[0], v[1])) out.push({ at: p, beside: before && after ? [before, after] : undefined });
    });
  }
  for (const st of map.streams ?? []) {
    const pts = st.points;
    const bank = (i: number, side: number): Pt => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = (st.widths[Math.max(0, Math.min(pts.length - 1, i))] ?? 0) / 2 + WATER_GAP + 0.1;
      return [pts[i][0] - ((b[1] - a[1]) / len) * off * side, pts[i][1] + ((b[0] - a[0]) / len) * off * side];
    };
    for (let i = 0; i < pts.length; i += 2) {
      if (!near(pts[i][0], pts[i][1])) continue;
      for (const side of [1, -1]) {
        const p = bank(i, side);
        if (dry(p)) out.push({ at: p, beside: [bank(Math.max(0, i - 2), side), bank(Math.min(pts.length - 1, i + 2), side)] });
      }
    }
  }
  // A stream that begins in the open (a spring) can be walked round its head: a corner just past each free end.
  for (const st of map.streams ?? []) {
    const pts = st.points;
    for (const [i, j] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
      if (pts.length < 2 || !near(pts[i][0], pts[i][1])) continue;
      const len = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) || 1;
      const off = (st.widths[i] ?? 0) / 2 + WATER_GAP + 0.1;
      const at: Pt = [pts[i][0] + ((pts[i][0] - pts[j][0]) / len) * off, pts[i][1] + ((pts[i][1] - pts[j][1]) / len) * off];
      if (!dry(at)) continue;
      const nx = -(pts[i][1] - pts[j][1]) / len;
      const ny = (pts[i][0] - pts[j][0]) / len;
      out.push({ at, beside: [[pts[i][0] + nx * off, pts[i][1] + ny * off], [pts[i][0] - nx * off, pts[i][1] - ny * off]] });
    }
  }
  for (const c of crossings) {
    for (const side of [1, -1]) {
      const p: Pt = [c.x + Math.cos(c.angle) * (c.length / 2 + WATER_GAP + 0.1) * side, c.y + Math.sin(c.angle) * (c.length / 2 + WATER_GAP + 0.1) * side];
      if (near(p[0], p[1]) && dry(p)) out.push({ at: p });
    }
  }
  return out;
}

/** Whether the straight line between two points can be walked, on a walk from `from` to `to`. */
function sightline(map: GameMap, grid: ShapeGrid, crossings: readonly Crossing[], from: Pt, to: Pt, skip?: ReadonlySet<Shape>): (a: Pt, b: Pt) => boolean {
  const water = hasWater(map);
  return (a, b) => {
    if (grid.cuts(a[0], a[1], b[0], b[1], skip)) return false;
    if (!water) return true;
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
    return true;
  };
}

/** The two points beside a corner: a walk only bends round it when both lie on the same side of the way in. */
type Sides = readonly [Pt, Pt];

/** Every point a walk may bend at: the open corners of the shapes, and the shores. */
function cornersOf(map: GameMap, shapes: readonly Shape[], grid: ShapeGrid, near: (x: number, y: number) => boolean, crossings: readonly Crossing[]): Shore[] {
  const out: Shore[] = [];
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height;
  for (const sh of shapes) {
    const k = sh.pts.length;
    sh.pts.forEach((p, i) => {
      if (onMap(p) && !grid.inside(p[0], p[1], sh)) out.push({ at: p, beside: [sh.pts[(i + k - 1) % k], sh.pts[(i + 1) % k]] });
    });
  }
  if (hasWater(map)) for (const sv of shoreVertices(map, near, crossings)) if (!grid.inside(sv.at[0], sv.at[1])) out.push(sv);
  return out;
}

/** Whether the line from `from` only grazes the corner `at`, so the shortest walk could bend there: one it would have to cut across is never worth the trouble. */
function grazes(from: Pt, at: Pt, beside: Sides | undefined): boolean {
  if (!beside) return true;
  const ex = at[0] - from[0];
  const ey = at[1] - from[1];
  const s1 = ex * (beside[0][1] - at[1]) - ey * (beside[0][0] - at[0]);
  const s2 = ex * (beside[1][1] - at[1]) - ey * (beside[1][0] - at[0]);
  return s1 * s2 >= -1e-12;
}

/** How many straight-line checks one `findPath` may make before giving up, so a goal nobody can reach (across a lake) cannot stall the game. */
const MAX_CHECKS = balance.orders.collision.maxChecks;

/** Most corners one search will look at; a bigger tangle is given up on (callers fall back to a straight walk). */
const MAX_VERTICES = balance.orders.collision.maxCorners;

/** One search over everything that can matter for walks no longer than `bound`. Returns the path, or null when there is none that short. */
function search(world: PathWorld, from: Pt, to: Pt, bound: number, meter: { left: number }): Pt[] | null {
  const { map } = world;
  const crossings = crossingsOf(map);
  const near = (x: number, y: number) => bound === Infinity || Math.hypot(x - from[0], y - from[1]) + Math.hypot(x - to[0], y - to[1]) <= bound;
  // Anything the walker starts in or is going into does not stop them (their own house, the field they work in).
  const shapes = obstaclesFor(world, from, to, bound, WALK_CLEARANCE).filter((sh) => !inside(sh, from[0], from[1]) && !inside(sh, to[0], to[1]));
  const grid = new ShapeGrid(shapes, map.width, map.height);
  const sight = sightline(map, grid, crossings, from, to);
  const clear = (a: Pt, b: Pt): boolean => {
    meter.left--;
    return sight(a, b);
  };

  if (clear(from, to)) return [from, to];

  const verts: Pt[] = [from, to];
  const sides: (Sides | undefined)[] = [undefined, undefined];
  for (const c of cornersOf(map, shapes, grid, near, crossings)) {
    verts.push(c.at);
    sides.push(c.beside);
  }
  if (verts.length > MAX_VERTICES) {
    meter.left = 0;
    return null;
  }

  // A*: the cost so far plus the straight distance still to go, which never overestimates. Neighbours are worked out when a corner is reached.
  const n = verts.length;
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = Math.hypot(verts[i][0] - to[0], verts[i][1] - to[1]);
  g[0] = 0;
  const open = new MinHeap();
  open.push(0, h[0]);
  for (let cur = open.pop(); cur >= 0 && cur !== 1 && meter.left > 0; cur = open.pop()) {
    if (closed[cur]) continue;
    closed[cur] = 1;
    const [cx, cy] = verts[cur];
    for (let j = 0; j < n; j++) {
      if (closed[j] || !grazes(verts[cur], verts[j], sides[j])) continue;
      const step = Math.hypot(verts[j][0] - cx, verts[j][1] - cy);
      const cost = g[cur] + step;
      if (cost >= g[j] - 1e-12 || cost + h[j] > bound + 1e-9) continue;
      if (!clear(verts[cur], verts[j])) continue;
      g[j] = cost;
      prev[j] = cur;
      open.push(j, cost + h[j]);
    }
  }
  if (prev[1] < 0 || meter.left <= 0) return null;
  const path: Pt[] = [];
  for (let i = 1; i >= 0; i = prev[i]) path.push(verts[i]);
  return path.reverse();
}

/**
 * The shortest way on foot from one point to another, as a list of points to walk between (first the start, last the goal), or
 * null when there is no way (the goal is walled in, off the map, or across water with no crossing). When it stops looking because
 * the search got too big (`checks` straight-line tests, or too many corners), `info.gaveUp` is set: that is not the same as no way.
 */
export function findPath(world: PathWorld, from: Pt, to: Pt, info?: { gaveUp: boolean }, checks = MAX_CHECKS): Pt[] | null {
  const { map } = world;
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= map.width && p[1] <= map.height;
  if (!onMap(from) || !onMap(to) || !landJoins(map, crossingsOf(map), from, to)) return null;
  const direct = Math.hypot(to[0] - from[0], to[1] - from[1]);
  // First look only for a walk close to the straight line, and only at things near it: a walk that short cannot be beaten by
  // anything outside that area, so it is the shortest. If there is none, allow longer walks and look wider, up to the whole map.
  const meter = { left: checks };
  for (const bound of [direct * 1.08 + 1, direct * 1.4 + 4, direct * 2.5 + 10, Infinity]) {
    const path = search(world, from, to, bound, meter);
    if (path) return path;
    if (meter.left <= 0) {
      if (info) info.gaveUp = true;
      return null;
    }
  }
  return null;
}

/**
 * The shortest way no longer than `longest`, or null when there is none that short. It looks only near the two ends, so
 * it stays cheap where `findPath` would search the whole map for a place that cannot be reached.
 */
export function findPathWithin(world: PathWorld, from: Pt, to: Pt, longest: number): Pt[] | null {
  const onMap = (p: Pt) => p[0] >= 0 && p[1] >= 0 && p[0] <= world.map.width && p[1] <= world.map.height;
  return onMap(from) && onMap(to) && landJoins(world.map, crossingsOf(world.map), from, to) ? search(world, from, to, longest, { left: MAX_CHECKS }) : null;
}

/**
 * The way someone would choose to go: the shortest one, unless following the paths is worth it (ground on a path counts for
 * less, `paths.routePreference`). Null when there is no way, like `findPath`.
 */
export function preferredWay(world: PathWorld, from: Pt, to: Pt, info?: { gaveUp: boolean; road?: boolean }, find: typeof findPath = findPath): Pt[] | null {
  const direct = find(world, from, to, info);
  if (!direct) return null;
  const road = roadRoute(world.map, from, to, (p, q) => find(world, p, q));
  if (info) info.road = !!road;
  if (!road || routeCost(world.map, road) >= routeCost(world.map, direct) || throughNode(world, road)) return direct;
  shortest.set(road, pathLength(direct));
  return road;
}

/** For a walk that goes round by the paths, how long the shortest one would have been. */
const shortest = new WeakMap<readonly Pt[], number>();

/** How far it is between a walk's ends the shortest way, which is less than its own length when it keeps to the paths. */
export const shortestLength = (way: readonly Pt[]): number => shortest.get(way) ?? pathLength(way);

/** Notes that `way` is `route` with more at its ends, so `shortestLength` still knows about it. */
export function extendRoute(route: readonly Pt[], way: readonly Pt[]): void {
  const direct = shortest.get(route);
  if (direct !== undefined) shortest.set(way, direct + pathLength(way) - pathLength(route));
}

/** Whether a walk runs into a tree, bush or stone. Paths are not searched for a way round one that has grown on them. */
function throughNode(world: PathWorld, way: readonly Pt[]): boolean {
  const xs = way.map((p) => p[0]);
  const ys = way.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1];
  const ends = [way[0], way[way.length - 1]];
  return world.nodes.some((n) => {
    if (!solidNode(n) || n.x < minX || n.x > maxX || n.y < minY || n.y > maxY) return false;
    const r = RADIUS[n.kind] ?? 0.3;
    // Whoever stands right beside one (a woodcutter at their tree) is not stopped by it.
    if (ends.some((e) => Math.hypot(n.x - e[0], n.y - e[1]) < r + WALK_CLEARANCE + 0.1)) return false;
    return way.some((p, i) => {
      if (!i) return false;
      const q = closestOnSegment([n.x, n.y], way[i - 1], p);
      return Math.hypot(q[0] - n.x, q[1] - n.y) < r;
    });
  });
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

/** How far from a spot one has to be able to get for it not to count as shut in. */
const WAY_OUT = balance.orders.collision.wayOut;
/** Steps out to that distance, all round. */
const OUTWARD = Array.from({ length: 32 }, (_, i): Pt => [Math.cos((i / 32) * Math.PI * 2) * WAY_OUT, Math.sin((i / 32) * Math.PI * 2) * WAY_OUT]);

const wayOutCaches = new WeakMap<GameMap, { sig: string; spots: Map<string, boolean> }>();

/**
 * Whether someone standing at `from` can walk to the village (its hall's door): false in a place shut in by buildings, plots,
 * nodes or water, however large. Without a hall to walk to, only whether they can get `wayOut` away from there.
 * The answer is kept until something about the obstacles changes, and a way once found for as long as it stays clear, so it is
 * safe to ask for every frame.
 */
export function hasWayOut(world: PathWorld, from: Pt): boolean {
  return wayOutCheck(world)(from);
}

/** `hasWayOut` for several spots of one world: the obstacles are summed up once, so ask no more once they have changed. */
export function wayOutCheck(world: PathWorld): (from: Pt) => boolean {
  const sig = obstacleSignature(world);
  let cache = wayOutCaches.get(world.map);
  if (!cache || cache.sig !== sig || cache.spots.size > MAX_ROUTES) wayOutCaches.set(world.map, (cache = { sig, spots: new Map() }));
  const { spots } = cache;
  return (from) => {
    const key = pointKey(from);
    let found = spots.get(key);
    // The near look first: it is cheap, and a small pocket is the common way to be shut in.
    if (found === undefined) spots.set(key, (found = lookForWayOut(world, from) && reachesVillage(world, sig, from)));
    return found;
  };
}

const pointKey = (p: Pt) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;

/**
 * A flood over the corners in sight of `from`, until it gets `wayOut` off or sees a point that far. A pocket has few
 * corners, so it is soon done with; a search as big as `findPath` would give up on counts as open.
 */
function lookForWayOut(world: PathWorld, from: Pt): boolean {
  const { map } = world;
  const crossings = crossingsOf(map);
  const near = (x: number, y: number) => Math.hypot(x - from[0], y - from[1]) <= WAY_OUT;
  const shapes = obstaclesFor(world, from, from, 2 * WAY_OUT, WALK_CLEARANCE).filter((sh) => !inside(sh, from[0], from[1]));
  const grid = new ShapeGrid(shapes, map.width, map.height);
  const clear = sightline(map, grid, crossings, from, from);
  const goals = OUTWARD.map(([x, y]): Pt => [from[0] + x, from[1] + y]).filter(([x, y]) => x >= 0 && y >= 0 && x <= map.width && y <= map.height && !grid.inside(x, y) && !inWater(map, x, y));
  // Mostly a point that far is in plain sight, and no corner need be looked at.
  if (goals.some((g) => clear(from, g))) return true;
  const unseen = new Set(cornersOf(map, shapes, grid, near, crossings));
  const reached: Pt[] = [from];
  let checks = MAX_CHECKS;
  for (let i = 0; i < reached.length; i++) {
    const at = reached[i];
    if (i > 0 && (!near(...at) || goals.some((g) => clear(at, g)))) return true;
    for (const c of unseen) {
      if (!grazes(at, c.at, c.beside)) continue;
      if (--checks < 0) return true;
      if (!clear(at, c.at)) continue;
      unseen.delete(c);
      reached.push(c.at);
    }
  }
  return false;
}

/** How far the search for the village looks for its next corner. */
const HOP = 6;
/** Waypoints this far apart on open ground, so a meadow with nothing in it can be crossed in hops. */
const STEPPING = 5;
/** A search that has reached no more places than this looks all over the map before giving up: a small place, cheaply made sure of. */
const SMALL = 200;

/** What is known about reaching the village on one map, kept while obstacles come and go. */
interface VillageWays {
  sig: string;
  /** Everything that stood in the way when last looked, to tell whether anything has gone since. */
  obstacles: Set<string>;
  /** A way found from a spot to the hall's door. It holds for as long as every leg of it is clear. */
  ways: Map<string, readonly Pt[]>;
  /** Spots and corners with no way: true until something is taken down, or the hall is reached by another door. */
  shut: Set<string>;
  /** The door the ways and the dead ends lead to. */
  goal?: Pt;
  ground: VillageGround | null | undefined;
}

/** The whole map's obstacles, summed up for the searches made while nothing changes. */
interface VillageGround {
  goal: Pt;
  grid: ShapeGrid;
  crossings: readonly Crossing[];
  corners: Shore[];
  /** Corners by the `HOP`-sized square they lie in. */
  squares: Map<string, Shore[]>;
  /** The next step to the goal from each corner known to have a way there. */
  next: Map<string, Pt>;
}

const villageWays = new WeakMap<GameMap, VillageWays>();

const squareOf = (x: number, y: number) => `${Math.floor(x / HOP)},${Math.floor(y / HOP)}`;

function obstacleSet(world: PathWorld): Set<string> {
  const box = (b: Building | Plot) => `${b.id}:${b.x}:${b.y}:${b.rot}:${b.w}:${b.h}`;
  return new Set([
    // A house's walls are not its footprint (see `solidBox`).
    ...world.buildings.map((b) => `b${box(b)}:${solidBox(b).w}:${solidBox(b).h}`),
    greensKey(world),
    ...world.plots.map((p) => `p${box(p)}`),
    ...world.nodes.filter(solidNode).map((n) => `n${n.id}:${n.x}:${n.y}`),
    // A crossing or a stream that changes can open a way or close one, so it counts as something gone.
    `c${crossingsOf(world.map).map((c) => `${c.x},${c.y},${c.angle},${c.length}`).join(';')}|${(world.map.streams ?? []).length}|${world.map.regions.length}`,
  ]);
}

/** The village's side of the search: where the hall's door is, and every corner on the way. Null when there is no hall to walk to. */
function villageGround(world: PathWorld): VillageGround | null {
  const hall = world.buildings.find((b) => b.kind === 'villageHall');
  if (!hall) return null;
  const [sin, cos] = [Math.sin(hall.rot), Math.cos(hall.rot)];
  const [side, back] = [hall.w / 2 + 0.25, hall.h / 2 + 0.25];
  // The front door, or another side of the hall while something stands there or shuts it in.
  const doors: Pt[] = [[sin * back, -cos * back], [-sin * back, cos * back], [cos * side, sin * side], [-cos * side, -sin * side]].map(([x, y]): Pt => [hall.x + x, hall.y + y]);
  const goal = doors.find((d) => !blockedAt(world, d[0], d[1]) && lookForWayOut(world, d));
  if (!goal) return null;
  const { map } = world;
  const crossings = crossingsOf(map);
  const shapes = obstaclesFor(world, goal, goal, Infinity, WALK_CLEARANCE);
  const grid = new ShapeGrid(shapes, map.width, map.height);
  const corners = cornersOf(map, shapes, grid, () => true, crossings);
  for (let x = STEPPING / 2; x < map.width; x += STEPPING)
    for (let y = STEPPING / 2; y < map.height; y += STEPPING) if (!grid.inside(x, y) && !inWater(map, x, y)) corners.push({ at: [x, y] });
  const squares = new Map<string, Shore[]>();
  for (const c of corners) {
    const key = squareOf(...(c.at as [number, number]));
    const list = squares.get(key);
    if (list) list.push(c);
    else squares.set(key, [c]);
  }
  return { goal, grid, crossings, corners, squares, next: new Map() };
}

/**
 * Whether the village can be reached from `from`. It looks for any way, not the shortest: from the corner nearest the hall's
 * door each time, hopping to corners close by. A small place with no way out in hops is looked over again from corner to
 * corner across the whole map (a long bare passage needs it); a large one (the far bank of a river) is taken to be cut off.
 */
function reachesVillage(world: PathWorld, sig: string, from: Pt): boolean {
  let known = villageWays.get(world.map);
  if (!known || known.sig !== sig) {
    const obstacles = obstacleSet(world);
    const gone = !known || [...known.obstacles].some((o) => !obstacles.has(o));
    known = { sig, obstacles, ways: known?.ways ?? new Map(), shut: gone ? new Set() : known!.shut, goal: known?.goal, ground: undefined };
    villageWays.set(world.map, known);
  }
  if (known.ways.size > MAX_ROUTES) known.ways.clear();
  if (known.ground === undefined) {
    known.ground = villageGround(world);
    // Something put down on the door (or beside it) can move the goal, and what could not reach one door may reach another.
    const goal = known.ground?.goal;
    if (goal && known.goal && (goal[0] !== known.goal[0] || goal[1] !== known.goal[1])) known.shut.clear();
    known.goal = goal ?? known.goal;
  }
  const ground = known.ground;
  if (!ground) return true;
  const key = pointKey(from);
  if (known.shut.has(key)) return false;
  const { map } = world;
  const { goal, grid, next } = ground;
  // Whatever someone already stands in does not stop them.
  const skip = new Set(grid.holding(from[0], from[1]));
  const sight = sightline(map, grid, ground.crossings, from, goal, skip);
  // Someone right against a wall is inside its clearance, but the wall itself still stands in the way (as in `findPath`).
  const hugged = world.buildings
    .filter((b) => !WALK_OVER.includes(b.kind))
    .map(solidBox)
    .filter((box) => !pointInObb(from, box) && inside(boxShape(box, WALK_CLEARANCE), from[0], from[1]))
    .map((box) => boxShape(box, 0));
  const clear = (a: Pt, b: Pt) => !hugged.some((sh) => cuts(sh, a[0], a[1], b[0], b[1])) && sight(a, b);

  const way = known.ways.get(key);
  if (way && way[way.length - 1][0] === goal[0] && way[way.length - 1][1] === goal[1] && way.every((p, i) => i === 0 || clear(way[i - 1], p))) return true;

  const came = new Map<Pt, Pt>();
  const arrive = (at: Pt) => {
    const back: Pt[] = [at];
    for (let p = came.get(at); p; p = came.get(p)) back.push(p);
    back.reverse();
    for (let p = next.get(pointKey(at)); p; p = p === goal ? undefined : next.get(pointKey(p))) back.push(p);
    if (back[back.length - 1] !== goal) back.push(goal);
    // What is inside a skipped shape is true for this spot only.
    if (!skip.size) for (let i = 1; i < back.length - 1; i++) next.set(pointKey(back[i]), back[i + 1]);
    known.ways.set(key, back);
    return true;
  };

  const reached: Pt[] = [from];
  const seen = new Set<Shore>();
  const open = new MinHeap();
  open.push(0, 0);
  let wide = 0;
  let checks = MAX_CHECKS;
  const look = (at: Pt, candidates: readonly Shore[]): boolean => {
    for (const c of candidates) {
      if (seen.has(c) || !grazes(at, c.at, c.beside)) continue;
      checks--;
      if (!clear(at, c.at)) continue;
      seen.add(c);
      came.set(c.at, at);
      open.push(reached.push(c.at) - 1, Math.hypot(c.at[0] - goal[0], c.at[1] - goal[1]));
    }
    return checks < 0;
  };
  for (;;) {
    const i = open.pop();
    if (i >= 0) {
      const at = reached[i];
      const k = pointKey(at);
      if (next.has(k) || clear(at, goal)) return arrive(at);
      if (!skip.size && known.shut.has(k)) break;
      const [sx, sy] = [Math.floor(at[0] / HOP), Math.floor(at[1] / HOP)];
      const near: Shore[] = [];
      for (let x = sx - 1; x <= sx + 1; x++) for (let y = sy - 1; y <= sy + 1; y++) near.push(...(ground.squares.get(`${x},${y}`) ?? []));
      // A search that goes on too long counts as open, as in the near look.
      if (look(at, near)) return true;
    } else if (wide < reached.length && reached.length <= SMALL) {
      if (look(reached[wide++], ground.corners)) return true;
    } else break;
  }
  known.shut.add(key);
  if (!skip.size) for (const p of reached.slice(1)) known.shut.add(pointKey(p));
  return false;
}

/** The finished greens and what stands on them today. */
function greensKey(world: PathWorld): string {
  const greens = world.buildings.filter((b) => b.kind === 'green' && b.done);
  return greens.length ? `g${greens.map((b) => b.id).join()}:${greenDressOn(world) ?? ''}` : '';
}

/**
 * The buildings, plots and crossings in a few numbers: what stands in the way or opens one, nodes aside. Paving a street
 * changes nothing here until it bridges water.
 */
function standingSignature(world: PathWorld): string {
  // A house made large, or given a porch, takes up more room, with no building added.
  const reach = world.buildings.reduce((n, b) => n + (b.kind === 'house' ? solidBox(b).h + 7 * solidBox(b).w : 0), 0).toFixed(2);
  return `${world.buildings.length}:${world.buildings.at(-1)?.id}:${reach}:${turnKey(world.buildings)}|${world.plots.length}:${world.plots.at(-1)?.id}|${crossingsKey(world.map)}|${greensKey(world)}`;
}

const crossingsKey = (map: GameMap) => crossingsOf(map).map((c) => `${c.x},${c.y},${c.angle},${c.length}`).join(';');

/** The streets and how far they are laid, coarsely, so that ways are not chosen again for every section. */
const streetsKey = (map: GameMap) => `${streetsSignature(map)}:${map.paths.map((p) => Math.floor((p.built ?? -1) / balance.paths.rerouteSections)).join()}`;

/** The buildings, plots, nodes and crossings in a few numbers, to notice when what can be walked may have changed. */
export function obstacleSignature(world: PathWorld): string {
  return `${standingSignature(world)}|${world.nodes.length}:${world.nodes.at(-1)?.id}`;
}

/** `obstacleSignature` and the streets: it changes whenever someone might choose to go another way. */
export function routeSignature(world: PathWorld): string {
  return `${obstacleSignature(world)}|${streetsKey(world.map)}`;
}

interface KeptRoute {
  from: Pt;
  to: Pt;
  way: readonly Pt[];
  /** The search was too big to finish, which is not the same as there being no way. */
  gaveUp?: boolean;
  /** Something cleared away can only change this way if it stood where a walk no longer than this goes. */
  bound: number;
}

interface RouteCache {
  sig: string;
  /** The node list last looked at, and the solid nodes it held. */
  nodes: readonly GameNode[];
  count: number;
  solid: Map<number, GameNode>;
  routes: Map<string, KeptRoute>;
}

/** The ways chosen, streets and all. */
const routeCaches = new WeakMap<object, RouteCache>();
/** The ways over the ground, which outlast the paving: searching for these is the slow part. */
const groundCaches = new WeakMap<object, RouteCache>();
const MAX_ROUTES = 4000;

const solidById = (nodes: readonly GameNode[]) => new Map(nodes.filter(solidNode).map((n) => [n.id, n]));

/**
 * Catches the cache up with the nodes. A new one may stand in any way, so everything is forgotten. One cleared away (a felled
 * tree, a broken stone) can only shorten the ways it stood near: only those are forgotten, or every tree the woodcutters fell
 * would have everyone's walk searched for again. What is kept is what a fresh search would find, as after loading a save,
 * except a search that was given up (see `routeBetween`), which a loaded game tries once more.
 */
function followNodes(cache: RouteCache, nodes: readonly GameNode[]): void {
  if (cache.nodes === nodes && cache.count === nodes.length) return;
  const solid = solidById(nodes);
  const added = [...solid.keys()].some((id) => !cache.solid.has(id));
  const gone = added ? [] : [...cache.solid.values()].filter((n) => !solid.has(n.id));
  if (added) cache.routes.clear();
  for (const n of gone) {
    const reach = 2 * ((RADIUS[n.kind] ?? 0.3) + WALK_CLEARANCE);
    for (const [key, r] of cache.routes)
      if (Math.hypot(n.x - r.from[0], n.y - r.from[1]) + Math.hypot(n.x - r.to[0], n.y - r.to[1]) - 2 * reach <= r.bound) cache.routes.delete(key);
  }
  Object.assign(cache, { nodes, count: nodes.length, solid });
}

/**
 * The way to walk between two points as a list of points, kept for next time: along the paths where that is worth it. Never fails: where there is no way (or a
 * tangle too big to search) the walk is the straight line, as it always was. The same answer is used for walks to and from,
 * and it is forgotten when the buildings, the plots or the streets change, or a node that matters to it does, so it is safe to ask for every frame.
 */
export function routeBetween(world: PathWorld, a: Pt, b: Pt): readonly Pt[] {
  const standing = standingSignature(world);
  const cache = cacheFor(routeCaches, world, `${standing}|${streetsKey(world.map)}`);
  const hit = cache.routes.get(routeKey(a, b));
  if (hit) return hit.way;
  const ground = cacheFor(groundCaches, world, standing);
  const info = { gaveUp: false, road: false };
  const found = preferredWay(world, a, b, info, (w, p, q, out) => groundWay(ground, w, p, q, out));
  const route = found ?? [a, b];
  // Where the paths were in the running, one clearing can tip the choice to a way that much longer than the one taken.
  // A search too big to finish is slow and one tree less will not finish it, so clearing alone never repeats it; where there
  // is no way, only a clearing near the walk is worth another look.
  const bound = found
    ? pathLength(found) * (info.road ? balance.paths.routePreference : 1)
    : info.gaveUp
      ? -Infinity
      : Math.hypot(b[0] - a[0], b[1] - a[1]) * 2.5 + 10;
  cache.routes.set(routeKey(a, b), { from: a, to: b, way: route, bound });
  const back = [...route].reverse();
  extendRoute(route, back);
  cache.routes.set(routeKey(b, a), { from: b, to: a, way: back, bound });
  return route;
}

const routeKey = (p: Pt, q: Pt) => `${p[0].toFixed(3)},${p[1].toFixed(3)}>${q[0].toFixed(3)},${q[1].toFixed(3)}`;

/** The cache of this world, emptied when `sig` has changed and caught up with its nodes. */
function cacheFor(caches: WeakMap<object, RouteCache>, world: PathWorld, sig: string): RouteCache {
  let cache = caches.get(world);
  if (!cache || cache.sig !== sig || cache.routes.size > MAX_ROUTES)
    caches.set(world, (cache = { sig, nodes: world.nodes, count: world.nodes.length, solid: solidById(world.nodes), routes: new Map() }));
  followNodes(cache, world.nodes);
  return cache;
}

/** `findPath`, remembered in `cache`. A search that found nothing is kept as an empty way. */
function groundWay(cache: RouteCache, world: PathWorld, a: Pt, b: Pt, info?: { gaveUp: boolean }): Pt[] | null {
  const key = routeKey(a, b);
  let kept = cache.routes.get(key);
  if (!kept) {
    const out = { gaveUp: false };
    const found = findPath(world, a, b, out);
    const bound = found ? pathLength(found) : out.gaveUp ? -Infinity : Math.hypot(b[0] - a[0], b[1] - a[1]) * 2.5 + 10;
    cache.routes.set(key, (kept = { from: a, to: b, way: found ?? [], bound, gaveUp: out.gaveUp }));
    // The same answer is the way back.
    cache.routes.set(routeKey(b, a), { from: b, to: a, way: [...kept.way].reverse(), bound, gaveUp: out.gaveUp });
  }
  if (info && kept.gaveUp) info.gaveUp = true;
  return kept.way.length ? (kept.way as Pt[]) : null;
}
