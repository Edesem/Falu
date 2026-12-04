/**
 * Tiny Glade-style drag smoothing for path drawing (pure, deterministic).
 * Lazy-brush leash -> spacing filter -> RDP -> end snapping. The geometry
 * helpers (rdp, nearest point) are private and meant to be deduped with
 * sim/spline.ts later.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface PathStrokeOptions {
  /** Distance the pen trails behind the cursor. */
  leash: number;
  /** Minimum distance between recorded trail points. */
  minSpacing: number;
  /** Ramer-Douglas-Peucker tolerance for control points. */
  simplifyEpsilon: number;
  /** Radius within which path ends snap to existing polylines. */
  snapRadius: number;
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  return dist(p, closestOnSegment(p, a, b));
}

function closestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return { x: a.x, y: a.y };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/** Ramer-Douglas-Peucker simplification; always keeps first and last point. */
function rdp(pts: readonly Pt[], eps: number): Pt[] {
  if (pts.length <= 2) return pts.map((p) => ({ ...p }));
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let worst = -1;
    let at = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = distToSegment(pts[i], pts[lo], pts[hi]);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at >= 0 && worst > eps) {
      keep[at] = true;
      stack.push([lo, at], [at, hi]);
    }
  }
  return pts.filter((_, i) => keep[i]).map((p) => ({ ...p }));
}

/** Nearest point on a polyline, with its distance. */
function nearestOnPolyline(p: Pt, line: readonly Pt[]): { point: Pt; distance: number } | null {
  let best: { point: Pt; distance: number } | null = null;
  if (line.length === 1) return { point: { ...line[0] }, distance: dist(p, line[0]) };
  for (let i = 0; i + 1 < line.length; i++) {
    const q = closestOnSegment(p, line[i], line[i + 1]);
    const d = dist(p, q);
    if (!best || d < best.distance) best = { point: q, distance: d };
  }
  return best;
}

/** Stateful drag recorder: feed it pointer positions, read smoothed control points. */
export class PathStroke {
  /** Current pen position (lazy brush). */
  pen: Pt = { x: 0, y: 0 };
  /** Recorded trail points, spaced at least minSpacing apart. */
  trail: Pt[] = [];
  private straight = false;
  private started = false;

  constructor(private readonly opts: PathStrokeOptions) {}

  /** Feed a cursor position. The pen only moves once the cursor is beyond the leash. */
  pointer(p: Pt): void {
    if (!this.started) {
      this.started = true;
      this.pen = { x: p.x, y: p.y };
      this.trail = [{ x: p.x, y: p.y }];
      return;
    }
    const d = dist(this.pen, p);
    if (d <= this.opts.leash) return;
    const k = (d - this.opts.leash) / d;
    this.pen = {
      x: this.pen.x + (p.x - this.pen.x) * k,
      y: this.pen.y + (p.y - this.pen.y) * k,
    };
    const last = this.trail[this.trail.length - 1];
    if (dist(last, this.pen) >= this.opts.minSpacing) this.trail.push({ ...this.pen });
  }

  /** Shift held: the path is a single straight segment from start to pen. */
  setShiftStraight(on: boolean): void {
    this.straight = on;
  }

  /** Simplified control points (trail plus pen), or just the two ends in straight mode. */
  control(): Pt[] {
    if (!this.started) return [];
    const all = [...this.trail];
    const last = all[all.length - 1];
    if (last.x !== this.pen.x || last.y !== this.pen.y) all.push({ ...this.pen });
    if (this.straight) return all.length < 2 ? all : [all[0], all[all.length - 1]];
    return rdp(all, this.opts.simplifyEpsilon);
  }

  /** End the stroke and return its control points. */
  finish(): Pt[] {
    const c = this.control();
    this.cancel();
    return c;
  }

  /** Drop the stroke (Esc). */
  cancel(): void {
    this.started = false;
    this.trail = [];
    this.pen = { x: 0, y: 0 };
    this.straight = false;
  }
}

/**
 * Move the first and last control point onto the nearest point of any target
 * polyline within snapRadius. Returns a new array; the input is untouched.
 */
export function snapEnds(
  control: readonly Pt[],
  targetPolylines: readonly (readonly Pt[])[],
  snapRadius: number,
): Pt[] {
  const out = control.map((p) => ({ ...p }));
  const snap = (i: number): void => {
    let best: { point: Pt; distance: number } | null = null;
    for (const line of targetPolylines) {
      if (line.length === 0) continue;
      const n = nearestOnPolyline(out[i], line);
      if (n && (!best || n.distance < best.distance)) best = n;
    }
    if (best && best.distance <= snapRadius) out[i] = best.point;
  };
  if (out.length === 0) return out;
  snap(0);
  if (out.length > 1) snap(out.length - 1);
  return out;
}

/** Cut control points at an arc length from the start; the cut point is interpolated. */
export function truncateAt(control: readonly Pt[], cutArcLength: number): Pt[] {
  if (control.length === 0) return [];
  const out: Pt[] = [{ ...control[0] }];
  let acc = 0;
  for (let i = 1; i < control.length; i++) {
    const seg = dist(control[i - 1], control[i]);
    if (acc + seg >= cutArcLength) {
      const t = seg === 0 ? 0 : Math.max(0, (cutArcLength - acc) / seg);
      out.push({
        x: control[i - 1].x + (control[i].x - control[i - 1].x) * t,
        y: control[i - 1].y + (control[i].y - control[i - 1].y) * t,
      });
      return out;
    }
    acc += seg;
    out.push({ ...control[i] });
  }
  return out;
}
