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

/** The side of a square of the lattice that stretches are filed under. */
const CELL = 2;
const stretches = new WeakMap<Stream, Map<number, number[]>>();
const cellKey = (i: number, j: number) => i * 100_000 + j;
const NONE: readonly number[] = [];

/** The stretches (by the index of their first point) whose water can cover (x, y): any other is certainly dry there. Cached per stream object. */
export function segmentsNear(s: Stream, x: number, y: number): readonly number[] {
  let cells = stretches.get(s);
  if (!cells) {
    cells = new Map();
    for (let i = 0; i + 1 < s.points.length; i++) {
      const [ax, ay] = s.points[i];
      const [bx, by] = s.points[i + 1];
      const half = Math.max(s.widths[i], s.widths[i + 1]) / 2;
      for (let cx = Math.floor((Math.min(ax, bx) - half) / CELL); cx <= Math.floor((Math.max(ax, bx) + half) / CELL); cx++) {
        for (let cy = Math.floor((Math.min(ay, by) - half) / CELL); cy <= Math.floor((Math.max(ay, by) + half) / CELL); cy++) {
          const key = cellKey(cx, cy);
          const list = cells.get(key);
          if (list) list.push(i);
          else cells.set(key, [i]);
        }
      }
    }
    stretches.set(s, cells);
  }
  return cells.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL))) ?? NONE;
}

/** How far (x, y) is outside the water of one stretch: negative inside it. */
function stretchDistance(s: Stream, i: number, x: number, y: number): number {
  const [ax, ay] = s.points[i];
  const dx = s.points[i + 1][0] - ax;
  const dy = s.points[i + 1][1] - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t) / 2;
}

/** Whether a point is in the stream's water. The same as `streamDistance(s, x, y) < 0`, but quick however long the stream. */
export function inStream(s: Stream, x: number, y: number): boolean {
  return segmentsNear(s, x, y).some((i) => stretchDistance(s, i, x, y) < 0);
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
  let best = Infinity;
  for (let i = 0; i + 1 < s.points.length; i++) {
    const d = stretchDistance(s, i, x, y);
    if (d < best) best = d;
  }
  return best;
}

/** The point of a stream's centreline at index `i`, clamped to the stream's ends. */
export function streamPoint(s: Stream, i: number): Pt {
  return s.points[Math.max(0, Math.min(s.points.length - 1, i))];
}

/** Below this a point counts as lying on a line. */
const IN_LINE = 1e-9;

/**
 * Whether the segment a to b cuts across a stream's centreline (touching an end counts). Lying in line with a stretch is not
 * cutting across it, and neither is a segment or a stretch of no length.
 */
export function segmentCrossesStream(s: Stream, a: Pt, b: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  // Most streams are nowhere near the segment: those are not walked at all.
  const box = streamBox(s);
  if (Math.max(a[0], b[0]) < box.minX || Math.min(a[0], b[0]) > box.maxX || Math.max(a[1], b[1]) < box.minY || Math.min(a[1], b[1]) > box.maxY) return false;
  const inLine = (u: number, v: number) => Math.abs(u) < IN_LINE && Math.abs(v) < IN_LINE;
  for (let i = 0; i + 1 < s.points.length; i++) {
    const c = s.points[i];
    const d = s.points[i + 1];
    const sc = side(a, b, c);
    const sd = side(a, b, d);
    if (inLine(sc, sd)) continue;
    const sa = side(c, d, a);
    const sb = side(c, d, b);
    if (!inLine(sa, sb) && sc * sd <= 0 && sa * sb <= 0) return true;
  }
  return false;
}
