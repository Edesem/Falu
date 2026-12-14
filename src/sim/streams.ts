import type { Stream } from './map';

/** Queries about rivers and creeks: a stream is a centreline with a width at every point, so its water is a ribbon around it. */

type Pt = [number, number];

export interface StreamBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** The widest half-width along the stream. */
  half: number;
}

const boxes = new WeakMap<Stream, StreamBox>();

/** The box around a stream's centreline, grown by its widest half-width. Cached per stream object. */
export function streamBox(s: Stream): StreamBox {
  let b = boxes.get(s);
  if (!b) {
    b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, half: 0 };
    s.points.forEach(([x, y], i) => {
      b!.minX = Math.min(b!.minX, x);
      b!.minY = Math.min(b!.minY, y);
      b!.maxX = Math.max(b!.maxX, x);
      b!.maxY = Math.max(b!.maxY, y);
      b!.half = Math.max(b!.half, (s.widths[i] ?? 0) / 2);
    });
    boxes.set(s, b);
  }
  return b;
}

/** Whether a point is further than `r` outside the stream's box (and so further than `r` from its water). */
export function farFromStream(s: Stream, x: number, y: number, r: number): boolean {
  const b = streamBox(s);
  const m = b.half + r;
  return x < b.minX - m || x > b.maxX + m || y < b.minY - m || y > b.maxY + m;
}

export interface NearestStream {
  /** Distance from the point to the centreline. */
  dist: number;
  /** Index of the first point of the nearest segment, and how far along it (0..1) the nearest point is. */
  index: number;
  t: number;
  /** The nearest centreline point, and the half-width and water level there. */
  point: Pt;
  half: number;
  level: number;
}

/** The nearest point of a stream's centreline to (x, y), with the half-width and water level there. */
export function nearestOnStream(s: Stream, x: number, y: number): NearestStream {
  const pts = s.points;
  let best: NearestStream = { dist: Infinity, index: 0, t: 0, point: pts[0], half: (s.widths[0] ?? 0) / 2, level: s.levels[0] ?? 0 };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i];
    const dx = pts[i + 1][0] - ax;
    const dy = pts[i + 1][1] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d = Math.hypot(x - px, y - py);
    if (d < best.dist) {
      best = {
        dist: d,
        index: i,
        t,
        point: [px, py],
        half: (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t) / 2,
        level: s.levels[i] + (s.levels[i + 1] - s.levels[i]) * t,
      };
    }
  }
  return best;
}

/**
 * Signed distance from a point to a stream's water edge: negative in the water, positive on the banks.
 * Exact up to `limit`; further out it may return any larger value (Infinity, usually) without searching.
 */
export function streamDistance(s: Stream, x: number, y: number, limit = Infinity): number {
  if (farFromStream(s, x, y, limit)) return Infinity;
  const pts = s.points;
  const w = s.widths;
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0];
    const ay = pts[i][1];
    const dx = pts[i + 1][0] - ax;
    const dy = pts[i + 1][1] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - (w[i] + (w[i + 1] - w[i]) * t) / 2;
    if (d < best) best = d;
  }
  return best;
}

/** The point of a stream's centreline at index `i`, clamped to the stream's ends. */
export function streamPoint(s: Stream, i: number): Pt {
  return s.points[Math.max(0, Math.min(s.points.length - 1, i))];
}

/** Whether the segment a to b cuts across a stream's centreline (touching an end counts). */
export function segmentCrossesStream(s: Stream, a: Pt, b: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i + 1 < s.points.length; i++) {
    const c = s.points[i];
    const d = s.points[i + 1];
    if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) return true;
  }
  return false;
}
