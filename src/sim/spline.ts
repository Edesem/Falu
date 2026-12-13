/** 2D polyline utilities: centripetal Catmull-Rom, resampling, simplification, nearest-point queries. Pure and deterministic. */

export type Pt = [number, number]

export interface NearestOnPolyline {
  /** Closest point on the polyline. */
  point: Pt
  /** Arc length from the polyline start to `point`. */
  t: number
  /** Distance from the query point to `point`. */
  dist: number
  /** Unit direction of the segment containing `point` (`[1, 0]` for a degenerate polyline). */
  tangent: Pt
}

const EPS = 1e-9;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Total arc length of a polyline. */
export function polylineLength(polyline: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < polyline.length; i++) len += dist(polyline[i - 1], polyline[i]);
  return len;
}

/** Drop consecutive points closer than EPS. */
function dedupe(points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    if (out.length === 0 || dist(out[out.length - 1], p) > EPS) out.push([p[0], p[1]]);
  }
  return out;
}

/**
 * Centripetal Catmull-Rom spline (Barry-Goldman form) through every control point.
 * `alpha` 0.5 is centripetal (no cusps or self-loops); `segmentsPerSpan` is the
 * number of line segments per span between neighbouring control points.
 * Consecutive duplicate points are collapsed; one point returns itself, none returns [].
 */
export function catmullRomCentripetal(
  points: readonly Pt[],
  alpha = 0.5,
  segmentsPerSpan = 8,
): Pt[] {
  const pts = dedupe(points);
  if (pts.length <= 2) return pts;
  const n = Math.max(1, Math.floor(segmentsPerSpan));
  // Phantom end points by reflection keep the end tangents natural.
  const first: Pt = [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
  const m = pts.length;
  const last: Pt = [2 * pts[m - 1][0] - pts[m - 2][0], 2 * pts[m - 1][1] - pts[m - 2][1]];
  const ext = [first, ...pts, last];
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < m; i++) {
    const p0 = ext[i - 1];
    const p1 = ext[i];
    const p2 = ext[i + 1];
    const p3 = ext[i + 2];
    const t1 = Math.max(Math.pow(dist(p0, p1), alpha), EPS);
    const t2 = Math.max(Math.pow(dist(p1, p2), alpha), EPS);
    const t3 = Math.max(Math.pow(dist(p2, p3), alpha), EPS);
    const k0 = 0;
    const k1 = k0 + t1;
    const k2 = k1 + t2;
    const k3 = k2 + t3;
    for (let s = 1; s <= n; s++) {
      if (s === n) {
        out.push(p2);
        break;
      }
      const t = k1 + ((k2 - k1) * s) / n;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
        const w = (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
      };
      const a1 = lerp(p0, p1, k0, k1);
      const a2 = lerp(p1, p2, k1, k2);
      const a3 = lerp(p2, p3, k2, k3);
      const b1 = lerp(a1, a2, k0, k2);
      const b2 = lerp(a2, a3, k1, k3);
      out.push(lerp(b1, b2, k1, k2));
    }
  }
  return out;
}

/**
 * Resample a polyline to points spaced exactly `step` apart by arc length.
 * Keeps both endpoints; only the final segment may be shorter than `step`.
 */
export function resample(polyline: readonly Pt[], step: number): Pt[] {
  const line = dedupe(polyline);
  if (line.length <= 1 || !(step > 0)) return line;
  const out: Pt[] = [line[0]];
  let carry = 0; // distance already travelled since the last emitted point
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const len = dist(a, b);
    let pos = step - carry;
    while (pos < len - EPS) {
      const w = pos / len;
      out.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]);
      pos += step;
    }
    carry = len - (pos - step);
  }
  const end = line[line.length - 1];
  if (dist(out[out.length - 1], end) > EPS) out.push(end);
  else out[out.length - 1] = end;
  return out;
}

/** Ramer-Douglas-Peucker simplification; keeps endpoints and corners deviating more than `epsilon`. */
export function rdp(points: readonly Pt[], epsilon: number): Pt[] {
  const n = points.length;
  if (n <= 2) return points.map((p) => [p[0], p[1]]);
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = keep[n - 1] = true;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop() as [number, number];
    let worst = -1;
    let worstD = epsilon;
    for (let i = lo + 1; i < hi; i++) {
      const d = distToSegment(points[i], points[lo], points[hi]);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = true;
      stack.push([lo, worst], [worst, hi]);
    }
  }
  return points.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const u = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + dx * u), p[1] - (a[1] + dy * u));
}

/** Distance from `p` to a polyline (0 for an empty one, as `nearestOnPolyline` says). Must agree with `nearestOnPolyline(...).dist` (a test checks), minus its allocations, for hot loops. */
export function distanceToPolyline(polyline: readonly Pt[], p: Pt): number {
  if (polyline.length === 0) return 0;
  if (polyline.length === 1) return dist(p, polyline[0]);
  let best = Infinity;
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const u = len < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len)));
    const d = Math.hypot(p[0] - (a[0] + dx * u), p[1] - (a[1] + dy * u));
    if (d < best) best = d;
  }
  return best;
}

/** Closest point on a polyline to `p`, with its arc-length position, distance and segment tangent. */
export function nearestOnPolyline(polyline: readonly Pt[], p: Pt): NearestOnPolyline {
  if (polyline.length === 0) return { point: [p[0], p[1]], t: 0, dist: 0, tangent: [1, 0] };
  if (polyline.length === 1) {
    const q = polyline[0];
    return { point: [q[0], q[1]], t: 0, dist: dist(p, q), tangent: [1, 0] };
  }
  let best: NearestOnPolyline = { point: polyline[0], t: 0, dist: Infinity, tangent: [1, 0] };
  let acc = 0;
  let lastTangent: Pt = [1, 0];
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1];
    const b = polyline[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len > EPS) lastTangent = [dx / len, dy / len];
    const u = len < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len)));
    const point: Pt = [a[0] + dx * u, a[1] + dy * u];
    const d = dist(p, point);
    if (d < best.dist) best = { point, t: acc + len * u, dist: d, tangent: lastTangent };
    acc += len;
  }
  return best;
}

/** Smooth a control-point path: centripetal Catmull-Rom, then resample every `step`. */
export function samplePath(controlPoints: readonly Pt[], step: number): Pt[] {
  const segs = Math.max(4, Math.ceil(polylineLength(controlPoints) / Math.max(step, 0.05) / Math.max(controlPoints.length - 1, 1)) * 2);
  return resample(catmullRomCentripetal(controlPoints, 0.5, segs), step);
}
