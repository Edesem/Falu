/** Pure 2D geometry helpers for free-form placement. No DOM, no three.js. */

export type Pt = [number, number];

/** Oriented box: centre, rotation in radians, full width/height. Local x axis is (cos rot, sin rot). */
export interface Obb {
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
}

export interface Aabb {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Closest point to `p` on segment a-b (clamped to the endpoints). */
export function closestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return [a[0], a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return [a[0] + dx * t, a[1] + dy * t];
}

/** Squared distance from `p` to segment a-b. Allocation-free: the hot loops of ground queries call it millions of times. */
function distToSegmentSq(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  const ex = p[0] - (a[0] + dx * t);
  const ey = p[1] - (a[1] + dy * t);
  return ex * ex + ey * ey;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  return Math.sqrt(distToSegmentSq(p, a, b));
}

/** Ray-casting point-in-polygon. Points on an edge or vertex count as inside. */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  const n = poly.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (distToSegmentSq(p, a, b) < 1e-18) return true;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * The whole cells (x, y), x0..x1 by y0..y1, row by row, whose centre (x + 0.5, y + 0.5) `pointInPolygon` puts inside: the same
 * answer cell for cell, edges and vertices included, but one pass per row over the edges instead of one per cell.
 */
export function cellCentresInside(poly: readonly Pt[], x0: number, x1: number, y0: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const cols = x1 - x0 + 1;
  if (cols <= 0 || y1 < y0) return out;
  const n = poly.length;
  // Centres on (within pointInPolygon's tolerance of) an edge count as inside whatever the crossings say: only centres in an
  // edge's box, grown by the tolerance, can be that close.
  const onEdge = new Set<number>();
  const TOL = 1e-9;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const yLo = Math.max(y0, Math.ceil(Math.min(a[1], b[1]) - TOL - 0.5));
    const yHi = Math.min(y1, Math.floor(Math.max(a[1], b[1]) + TOL - 0.5));
    const xLo = Math.max(x0, Math.ceil(Math.min(a[0], b[0]) - TOL - 0.5));
    const xHi = Math.min(x1, Math.floor(Math.max(a[0], b[0]) + TOL - 0.5));
    for (let y = yLo; y <= yHi; y++) for (let x = xLo; x <= xHi; x++) if (distToSegmentSq([x + 0.5, y + 0.5], a, b) < 1e-18) onEdge.add((y - y0) * cols + (x - x0));
  }
  const xs: number[] = [];
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    // Where each edge crosses this row, worked out exactly as pointInPolygon does; a centre is inside when an odd number lie right of it.
    xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a[1] > py !== b[1] > py) xs.push(((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]);
    }
    xs.sort((p, q) => p - q);
    // `right` counts the crossings strictly right of the centre, walking the centres left to right.
    let k = 0;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      while (k < xs.length && xs[k] <= px) k++;
      if ((xs.length - k) % 2 === 1 || onEdge.has((y - y0) * cols + (x - x0))) out.push([x, y]);
    }
  }
  return out;
}

/**
 * A bucket grid over a big polygon's edges, so a distance question looks at the edges near the point instead of all of them.
 * Built once per polygon array (polygons are never edited in place). Each edge is listed in every cell its box, grown by
 * `GRID_MARGIN`, touches. Answers are exactly the plain scan's: see `distanceToPolygon`.
 */
interface EdgeGrid {
  minX: number;
  minY: number;
  size: number;
  cols: number;
  rows: number;
  /** Edge indices (i, the edge from poly[i - 1] to poly[i]) per cell, row by row. */
  cells: number[][];
  /** Per edge, the query that last looked at it, so an edge listed in several cells is counted once. */
  stamp: Int32Array;
  query: number;
}

/** Polygons with fewer vertices than this are scanned edge by edge: the grid would not pay. */
const GRID_MIN_VERTICES = 32;
/** How far beyond its box an edge is listed: covers rounding in the crossing points and the on-edge tolerance. */
const GRID_MARGIN = 1e-6;
const edgeGrids = new WeakMap<readonly Pt[], EdgeGrid>();

export function edgeGrid(poly: readonly Pt[]): EdgeGrid {
  let g = edgeGrids.get(poly);
  if (g) return g;
  const n = poly.length;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of poly) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  minX -= GRID_MARGIN;
  minY -= GRID_MARGIN;
  // About one cell per edge, and never more than 4n cells along a side, however flat the polygon.
  const w = maxX - minX + GRID_MARGIN;
  const h = maxY - minY + GRID_MARGIN;
  const size = Math.max(Math.sqrt((w * h) / n), Math.max(w, h) / (4 * n), 1e-3);
  const cols = Math.floor((maxX + GRID_MARGIN - minX) / size) + 1;
  const rows = Math.floor((maxY + GRID_MARGIN - minY) / size) + 1;
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const c0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - GRID_MARGIN - minX) / size));
    const c1 = Math.min(cols - 1, Math.floor((Math.max(a[0], b[0]) + GRID_MARGIN - minX) / size));
    const r0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - GRID_MARGIN - minY) / size));
    const r1 = Math.min(rows - 1, Math.floor((Math.max(a[1], b[1]) + GRID_MARGIN - minY) / size));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * cols + c].push(i);
  }
  g = { minX, minY, size, cols, rows, cells, stamp: new Int32Array(n), query: 0 };
  edgeGrids.set(poly, g);
  return g;
}

/** `distanceToPolygon` for a big polygon, through its edge grid: the same number, bit for bit. */
function gridDistanceToPolygon(p: Pt, poly: readonly Pt[]): number {
  const g = edgeGrid(poly);
  const n = poly.length;
  const prev = (i: number) => (i === 0 ? n - 1 : i - 1);
  // The point's cell. A point beyond the cells next to the grid (or not a number at all) gains nothing from it: the rings out to the
  // polygon would cost more than the edges, so it gets the plain scan.
  const pc = Math.floor((p[0] - g.minX) / g.size);
  const pr = Math.floor((p[1] - g.minY) / g.size);
  if (!(pc >= -1 && pc <= g.cols && pr >= -1 && pr <= g.rows)) return scanDistanceToPolygon(p, poly);
  // Rings of cells around it, nearest first. After ring k every edge not yet seen lies in ring k + 1 or beyond, at least k - 1 cells
  // away (a cell of slack for a point right on a cell border), so the search stops once the best distance is clearly less than that.
  // Any edge within the on-edge tolerance is listed in the point's own cell, ring 0.
  let best = Infinity;
  let touching = false;
  const lastRing = Math.max(pc, g.cols - 1 - pc, pr, g.rows - 1 - pr);
  for (let k = 0; k <= lastRing; k++) {
    for (let r = pr - k; r <= pr + k; r++) {
      if (r < 0 || r >= g.rows) continue;
      // The whole row on the ring's top and bottom, only its two ends in between.
      const edge = r === pr - k || r === pr + k;
      for (let c = pc - k; c <= pc + k; c += edge || k === 0 ? 1 : 2 * k) {
        if (c < 0 || c >= g.cols) continue;
        for (const i of g.cells[r * g.cols + c]) {
          const e = distToSegmentSq(p, poly[prev(i)], poly[i]);
          if (e < best) best = e;
          // pointInPolygon's own on-edge test, with its argument order.
          if (e < 1e-12 && distToSegmentSq(p, poly[i], poly[prev(i)]) < 1e-18) touching = true;
        }
      }
    }
    if (k >= 2 && best < ((k - 1) * g.size) ** 2 * (1 - 1e-9)) break;
  }
  const d = Math.sqrt(best);
  if (touching) return -d;
  // The even-odd count along the ray to the right of the point, from the edges listed in its row, as pointInPolygon counts them.
  let inside = false;
  if (pr >= 0 && pr < g.rows) {
    if (g.query >= 0x3fffffff) {
      g.stamp.fill(0);
      g.query = 0;
    }
    const q = ++g.query;
    for (let c = Math.max(0, pc); c < g.cols; c++)
      for (const i of g.cells[pr * g.cols + c]) {
        if (g.stamp[i] === q) continue;
        g.stamp[i] = q;
        const a = poly[i];
        const b = poly[prev(i)];
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
  }
  return inside ? -d : d;
}

/** Signed distance from `p` to the polygon boundary: negative inside, positive outside. */
export function distanceToPolygon(p: Pt, poly: readonly Pt[]): number {
  return poly.length >= GRID_MIN_VERTICES ? gridDistanceToPolygon(p, poly) : scanDistanceToPolygon(p, poly);
}

/** `distanceToPolygon` by looking at every edge. */
function scanDistanceToPolygon(p: Pt, poly: readonly Pt[]): number {
  // The nearest edge by squared distance, with one square root at the end: the same number, as the root is monotonic and exactly rounded.
  let d2 = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    // Math.min, not <, so a point that is not a number gives NaN as it always did.
    d2 = Math.min(d2, distToSegmentSq(p, poly[j], poly[i]));
  }
  const d = Math.sqrt(d2);
  return pointInPolygon(p, poly) ? -d : d;
}

/** Shoelace area: positive for counter-clockwise winding, negative for clockwise. */
export function polygonArea(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return s / 2;
}

/** The four corners of an OBB in counter-clockwise order (local -,-  +,-  +,+  -,+). */
export function obbCorners(o: Obb): Pt[] {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const hw = o.w / 2;
  const hh = o.h / 2;
  const at = (lx: number, ly: number): Pt => [o.x + lx * c - ly * s, o.y + lx * s + ly * c];
  return [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
}

/** Axis-aligned bounds of an OBB. */
export function aabbOfObb(o: Obb): Aabb {
  const cs = obbCorners(o);
  const xs = cs.map((p) => p[0]);
  const ys = cs.map((p) => p[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Is `p` inside (or on the edge of) the OBB? */
export function pointInObb(p: Pt, o: Obb): boolean {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = p[0] - o.x;
  const dy = p[1] - o.y;
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  return Math.abs(lx) <= o.w / 2 + 1e-9 && Math.abs(ly) <= o.h / 2 + 1e-9;
}

/**
 * Separating-axis test. Returns true when the boxes overlap, or come closer than `gap`
 * along every axis (default 0: merely touching is not overlapping).
 */
export function obbOverlap(a: Obb, b: Obb, gap = 0): boolean {
  const ca = obbCorners(a);
  const cb = obbCorners(b);
  const axes: Pt[] = [
    [Math.cos(a.rot), Math.sin(a.rot)],
    [-Math.sin(a.rot), Math.cos(a.rot)],
    [Math.cos(b.rot), Math.sin(b.rot)],
    [-Math.sin(b.rot), Math.cos(b.rot)],
  ];
  for (const [ax, ay] of axes) {
    const pa = ca.map((p) => p[0] * ax + p[1] * ay);
    const pb = cb.map((p) => p[0] * ax + p[1] * ay);
    const separation = Math.max(Math.min(...pa) - Math.max(...pb), Math.min(...pb) - Math.max(...pa));
    if (separation >= gap - 1e-9) return false;
  }
  return true;
}

/** Does a circle (centre, radius) overlap the OBB? Touching counts as overlap. */
export function obbCircleOverlap(o: Obb, centre: Pt, radius: number): boolean {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = centre[0] - o.x;
  const dy = centre[1] - o.y;
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  const qx = Math.max(0, Math.abs(lx) - o.w / 2);
  const qy = Math.max(0, Math.abs(ly) - o.h / 2);
  return qx * qx + qy * qy <= radius * radius;
}

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const orient = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = orient(p3, p4, p1);
  const d2 = orient(p3, p4, p2);
  const d3 = orient(p1, p2, p3);
  const d4 = orient(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Minimum distance from the OBB to a polyline; 0 if they intersect or the polyline lies inside. */
export function obbPolylineDistance(o: Obb, line: readonly Pt[]): number {
  if (line.length === 0) return Infinity;
  const cs = obbCorners(o);
  let best = Infinity;
  const segs: [Pt, Pt][] = line.length === 1 ? [[line[0], line[0]]] : line.slice(1).map((p, i) => [line[i], p]);
  for (const [a, b] of segs) {
    if (pointInObb(a, o) || pointInObb(b, o)) return 0;
    for (let i = 0; i < 4; i++) {
      const e1 = cs[i];
      const e2 = cs[(i + 1) % 4];
      if (segmentsCross(a, b, e1, e2)) return 0;
      best = Math.min(best, distToSegment(a, e1, e2), distToSegment(b, e1, e2), distToSegment(e1, a, b), distToSegment(e2, a, b));
    }
  }
  return best;
}

/** The closest point of the OBB to `p` (`p` itself when inside). */
export function closestOnObb(o: Obb, p: Pt): Pt {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = p[0] - o.x;
  const dy = p[1] - o.y;
  const lx = Math.max(-o.w / 2, Math.min(o.w / 2, dx * c + dy * s));
  const ly = Math.max(-o.h / 2, Math.min(o.h / 2, -dx * s + dy * c));
  return [o.x + lx * c - ly * s, o.y + lx * s + ly * c];
}

/** Distance from `p` to the OBB (0 inside or on it). */
export function obbPointDistance(o: Obb, p: Pt): number {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = p[0] - o.x;
  const dy = p[1] - o.y;
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  return Math.hypot(Math.max(0, Math.abs(lx) - o.w / 2), Math.max(0, Math.abs(ly) - o.h / 2));
}

/** A point given in a box's own turned frame (x along its width, y along its depth, from its centre) as a world point. */
export function localToWorld(b: Pick<Obb, 'x' | 'y' | 'rot'>, lx: number, ly: number): [number, number] {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}
