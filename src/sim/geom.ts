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

/** Signed distance from `p` to the polygon boundary: negative inside, positive outside. */
export function distanceToPolygon(p: Pt, poly: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    d = Math.min(d, distToSegment(p, poly[j], poly[i]));
  }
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
