import balance from './balance.json';
import { distanceToPolygon } from './geom';
import type { GameMap, Region, Stream } from './map';

/**
 * How the water sinks into the land. The height lattice only knows the broad valley round the water (its points are a
 * unit apart, wider than a creek); the channel itself, its banks and bed, is worked out at any point from the stream's
 * centreline or the lake's shore, so it is as fine as whoever asks and needs nothing in the save.
 */

const M = balance.map;
const S = M.streams;
const C = S.channel;

type Pt = [number, number];
type Watered = Pick<GameMap, 'width' | 'height' | 'streams' | 'regions' | 'waterLevel'>;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** One water near a point: a stream's nearest stretch, or the lake. */
export interface WaterNear {
  /** How far the point is outside the water's edge; negative in the water. */
  rel: number;
  /** The water's surface height there. */
  level: number;
  /** How deep the bed gets, and how far in from the edge it takes to get there. */
  depth: number;
  shelf: number;
  /** The stream, with the stretch nearest the point and how far along that (0..1); absent for the lake. */
  on?: { stream: Stream; index: number; t: number };
}

/** How far from the water's edge the channel shapes the land. */
const REACH = C.bank + C.levee;
/** How far from a stream the hills beyond the map stand aside for it. */
const VALLEY = C.outerValley;
const CELL = 4;

interface StretchGrid {
  pad: number;
  cells: Map<number, number[]>;
}
const grids = new WeakMap<Stream, StretchGrid>();
const key = (i: number, j: number) => (i + 1000) * 100_000 + (j + 1000);

/** The stretches of a stream (by their first point) that can lie within `pad` of the water's edge from a point. Cached per stream object. */
function stretchesNear(s: Stream, x: number, y: number, pad: number): readonly number[] | undefined {
  let g = grids.get(s);
  if (!g || g.pad < pad) {
    g = { pad, cells: new Map() };
    for (let i = 0; i + 1 < s.points.length; i++) {
      const [a, b] = [s.points[i], s.points[i + 1]];
      const r = Math.max(channelHalf(s.widths[i]), channelHalf(s.widths[i + 1])) + pad;
      for (let cx = Math.floor((Math.min(a[0], b[0]) - r) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + r) / CELL); cx++)
        for (let cy = Math.floor((Math.min(a[1], b[1]) - r) / CELL); cy <= Math.floor((Math.max(a[1], b[1]) + r) / CELL); cy++) {
          const list = g.cells.get(key(cx, cy));
          if (list) list.push(i);
          else g.cells.set(key(cx, cy), [i]);
        }
    }
    grids.set(s, g);
  }
  return g.cells.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
}

/** Half the width a stream is dug: creeks of older saves are narrower than the ground can show, so they get this much at least. */
const channelHalf = (width: number) => Math.max(width / 2, C.minHalf);

function nearStream(s: Stream, x: number, y: number, reach: number): WaterNear | undefined {
  let best: WaterNear | undefined;
  for (const i of stretchesNear(s, x, y, reach) ?? []) {
    const [ax, ay] = s.points[i];
    const dx = s.points[i + 1][0] - ax;
    const dy = s.points[i + 1][1] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const half = channelHalf(lerp(s.widths[i], s.widths[i + 1], t));
    const rel = Math.hypot(x - ax - dx * t, y - ay - dy * t) - half;
    if (rel >= reach || (best && rel >= best.rel)) continue;
    // A narrow stream cannot be as deep as a wide one: its banks would be walls.
    const depth = Math.min(s.kind === 'river' ? S.rivers.depth : S.creeks.depth, half * C.steepest);
    best = { rel, level: lerp(s.levels[i], s.levels[i + 1], t), depth, shelf: half, on: { stream: s, index: i, t } };
  }
  return best;
}

const lakeBoxes = new WeakMap<Region, [number, number, number, number]>();

/** Distance to the lake's shore (negative inside), or Infinity further out than `limit`. */
function lakeDistance(r: Region, x: number, y: number, limit: number): number {
  let b = lakeBoxes.get(r);
  if (!b) {
    const xs = r.points.map((p) => p[0]);
    const ys = r.points.map((p) => p[1]);
    lakeBoxes.set(r, (b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]));
  }
  return x < b[0] - limit || x > b[2] + limit || y < b[1] - limit || y > b[3] + limit ? Infinity : distanceToPolygon([x, y], r.points);
}

const tailCache = new WeakMap<Stream[], Stream[]>();
const NONE: Stream[] = [];

/**
 * What a stream does beyond the map: from where it crosses the edge it runs on through the hills (or comes out of them),
 * swinging round to head straight away from the map. Worked out from the stream, never saved; nobody can go there.
 */
export function streamTails(map: Pick<GameMap, 'width' | 'height' | 'streams'>): Stream[] {
  if (!map.streams?.length) return NONE;
  let out = tailCache.get(map.streams);
  if (out) return out;
  out = [];
  for (const s of map.streams) {
    const n = s.points.length;
    for (const [i, before] of [[0, 1], [n - 1, n - 2]]) {
      const [x, y] = s.points[i];
      const side = y <= 0.001 ? -Math.PI / 2 : y >= map.height - 0.001 ? Math.PI / 2 : x <= 0.001 ? Math.PI : x >= map.width - 0.001 ? 0 : undefined;
      if (side === undefined || n < 2) continue;
      const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
      let heading = Math.atan2(y - s.points[before][1], x - s.points[before][0]);
      const points: Pt[] = [[x, y]];
      const steps = Math.round(C.tailLength / C.tailStep);
      for (let k = 0; k < steps; k++) {
        // It sways as it goes, a little differently for every stream.
        const want = side + Math.sin(k * 0.21 + x * 1.7 + y * 2.3) * 0.45;
        heading += Math.max(-0.12, Math.min(0.12, turnTo(heading, want)));
        const [px, py] = points[k];
        points.push([px + Math.cos(heading) * C.tailStep, py + Math.sin(heading) * C.tailStep]);
      }
      // Downstream order, like every stream.
      if (i === 0) points.reverse();
      out.push({ kind: s.kind, points, widths: points.map(() => s.widths[i]), levels: points.map(() => s.levels[i]) });
    }
  }
  tailCache.set(map.streams, out);
  return out;
}

/** The waters whose banks or bed reach a point, up to `reach` from their edge. */
export function watersNear(map: Watered, x: number, y: number, reach = REACH): WaterNear[] {
  const out: WaterNear[] = [];
  for (const r of map.regions) {
    if (r.kind !== 'pond') continue;
    const rel = lakeDistance(r, x, y, reach);
    if (rel < reach) out.push({ rel, level: map.waterLevel ?? 0, depth: M.pond.depth, shelf: M.pond.shelf });
  }
  const add = (s: Stream) => {
    const w = nearStream(s, x, y, reach);
    if (w) out.push(w);
  };
  map.streams?.forEach(add);
  // The tails lie outside, but the first of them starts on the edge and its banks reach back in.
  if (map.streams?.length && (x < reach || y < reach || x > map.width - reach || y > map.height - reach)) streamTails(map).forEach(add);
  return out;
}

/** The land at a point with the water's channel cut into it: a bed under the water, and a bank from the water's edge up to `land`. */
export function carve(map: Watered, x: number, y: number, land: number): number {
  const near = watersNear(map, x, y);
  if (!near.length) return land;
  // Water never stands proud of the land beside it: where the land lies lower, it is raised to a low bank that fades out.
  let base = land;
  for (const w of near) base = Math.max(base, land + Math.max(0, w.level + C.freeboard - land) * (1 - smoothstep((w.rel - C.bank) / C.levee)));
  let h = base;
  for (const w of near) {
    if (w.rel >= C.bank) continue;
    if (w.rel >= 0) {
      // Steep at the water and rounded off at the top, like a bank the water has cut.
      const t = w.rel / C.bank;
      h = Math.min(h, lerp(w.level, base, t * (2 - t)));
    } else {
      const t = Math.min(1, -w.rel / w.shelf);
      h = Math.min(h, w.level - w.depth * t * (2 - t));
    }
  }
  return h;
}

/** The height of the water's surface at a point, or undefined on dry land. */
export function waterSurfaceAt(map: Watered, x: number, y: number): number | undefined {
  let best: WaterNear | undefined;
  for (const w of watersNear(map, x, y, 0.01)) if (w.rel <= 0 && (!best || w.rel < best.rel)) best = w;
  return best?.level;
}

/** How much of the hills beyond the map stands at a point: 0 where a stream runs on through them, 1 away from it. */
export function outerHillShare(map: Pick<GameMap, 'width' | 'height' | 'streams'>, x: number, y: number): number {
  let share = 1;
  for (const s of streamTails(map)) {
    const w = nearStream(s, x, y, VALLEY);
    if (w) share = Math.min(share, smoothstep(w.rel / VALLEY));
  }
  return share;
}

/** The highest the land may stand `rel` from the water's edge on a map being made: a valley that opens out from the bank. */
export function valleyCap(level: number, rel: number): number {
  const r = Math.max(0, rel);
  return level + C.freeboard + C.valleySlope * r + C.valleyCurve * r * r;
}
