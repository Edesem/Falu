import balance from './balance.json';
import { cellCentresInside, distanceToPolygon, pointInPolygon, polygonArea } from './geom';
import type { Stream } from './map';
import type { Noise2 } from './perlin';
import { chaikin, maskToPolygons, type Point } from './regions';
import { rdp } from './spline';
import { nearestOnStream, streamBox, streamDistance } from './streams';
import { valleyCap } from './channel';
import type { Rect } from './villagePlan';

/**
 * The map's water, laid out from its seed with a random stream of its own: a lake of any size and shape (or none), and
 * rivers and creeks that cross the map, flow into the lake, leave it, or join one another. Everything is continuous:
 * the lake is a polygon, a stream is a centreline with widths and levels. The lattices here are only for sampling.
 */

const M = balance.map;
const L = M.lake;
const S = M.streams;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const within = ([lo, hi]: number[], t: number) => lerp(lo, hi, t);
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Distance from a point to a clearing's rectangle (0 inside). */
export function clearingDistance(C: Rect, x: number, y: number): number {
  const dx = Math.max(0, C.x - x, x - (C.x + C.w));
  const dy = Math.max(0, C.y - y, y - (C.y + C.h));
  return Math.hypot(dx, dy);
}

/** How many lattice cells near the clearing could still carry the starting copse, given what `blocked` rules out. */
export function copseRoom(C: Rect, W: number, H: number, blocked: (cx: number, cy: number) => boolean): number {
  const r = M.forest.startWood.radius;
  let n = 0;
  for (let y = Math.max(0, Math.floor(C.y - r)); y < Math.min(H, Math.ceil(C.y + C.h + r)); y++)
    for (let x = Math.max(0, Math.floor(C.x - r)); x < Math.min(W, Math.ceil(C.x + C.w + r)); x++) {
      const d = clearingDistance(C, x + 0.5, y + 0.5);
      if (d > 0 && d <= r && !blocked(x + 0.5, y + 0.5)) n++;
    }
  return n;
}

/** Index into a list of weights from a roll in [0, 1). */
function pickWeighted(weights: number[], t: number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = t * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

/** What the seed rolled for the map's water before any of it is placed. */
export interface WaterPlan {
  /** Index into `map.lake.classes`; 0 is no lake. */
  lakeClass: number;
  rivers: number;
  creeks: number;
}

const SMALL_CLASS = L.classes.findIndex((c) => c.name === 'small');

/** Whether a map of this size is big enough for two rivers. */
export const roomForTwoRivers = (W: number, H: number) => W * H >= S.rivers.minAreaForTwo;

/**
 * Rolls the lake's size class and how many rivers and creeks to try for. `wanted` replaces parts of the roll; `asked` is
 * what of it the player chose (the rest comes from the location). A map never has no water at all unless the player asked
 * for none of each.
 */
export function rollWaterPlan(rng: () => number, W: number, H: number, wanted: Partial<WaterPlan> = {}, asked: Partial<WaterPlan> = wanted): WaterPlan {
  // The seed's rolls are all drawn first, so a choice only replaces what was rolled and never shifts the rest of the map.
  const plan = rollPlan(rng, W, H);
  const most: WaterPlan = { lakeClass: L.classes.length - 1, rivers: S.rivers.weights.length - 1, creeks: S.creeks.weights.length - 1 };
  for (const key of ['lakeClass', 'rivers', 'creeks'] as const) {
    const value = wanted[key];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < 0 || value > most[key]) throw new Error(`Water ${key} must be a whole number from 0 to ${most[key]}, not ${value}`);
    plan[key] = value;
  }
  if (plan.rivers > 1 && !roomForTwoRivers(W, H)) plan.rivers = 1;
  // Choices and location can add up to nothing: then a part the player left open brings the water.
  if (plan.lakeClass === 0 && plan.rivers === 0 && plan.creeks === 0) {
    if (asked.creeks === undefined) plan.creeks = 1;
    else if (asked.rivers === undefined) plan.rivers = 1;
    else if (asked.lakeClass === undefined) plan.lakeClass = SMALL_CLASS;
  }
  return plan;
}

function rollPlan(rng: () => number, W: number, H: number): WaterPlan {
  const lakeClass = pickWeighted(
    L.classes.map((c) => c.weight),
    rng(),
  );
  let rivers = pickWeighted(S.rivers.weights, rng());
  if (rivers > 1 && !roomForTwoRivers(W, H)) rivers = 1;
  let creeks = pickWeighted(S.creeks.weights, rng());
  const forced = rng();
  if (lakeClass === 0 && rivers === 0 && creeks === 0) {
    if (forced < 0.5) creeks = 1;
    else return { lakeClass: SMALL_CLASS, rivers, creeks };
  }
  return { lakeClass, rivers, creeks };
}

// ---------------------------------------------------------------------------------------------------------------------
// The lake
// ---------------------------------------------------------------------------------------------------------------------

interface Lobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
}

export interface LakeSite {
  polygon: Point[];
  /** The whole-unit lattice cells whose centre lies inside. */
  cells: [number, number][];
}

/** The lattice cells whose centre lies inside a polygon. */
export function cellsInside(poly: Point[], W: number, H: number): [number, number][] {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return cellCentresInside(poly, Math.max(0, Math.floor(Math.min(...xs))), Math.min(W - 1, Math.floor(Math.max(...xs))), Math.max(0, Math.floor(Math.min(...ys))), Math.min(H - 1, Math.floor(Math.max(...ys))));
}

/** A lake made of overlapping ragged lobes, rasterised on a fine sampling lattice and traced back into one smooth polygon. */
function lakePolygon(lobes: Lobe[], noise: Noise2): Point[] | null {
  const wob = M.pond.wobble;
  const ext = lobes.map((l) => Math.max(l.rx, l.ry) * (1 + wob));
  const minX = Math.min(...lobes.map((l, i) => l.cx - ext[i]));
  const minY = Math.min(...lobes.map((l, i) => l.cy - ext[i]));
  const maxX = Math.max(...lobes.map((l, i) => l.cx + ext[i]));
  const maxY = Math.max(...lobes.map((l, i) => l.cy + ext[i]));
  const k = L.samples;
  const cols = Math.ceil((maxX - minX) * k);
  const rows = Math.ceil((maxY - minY) * k);
  const mask: boolean[] = new Array(cols * rows).fill(false);
  const inner = (1 - wob) * (1 - wob);
  const outer = (1 + wob) * (1 + wob);
  // Each lobe's turn, worked out once rather than for every sample.
  const turns = lobes.map((l) => [Math.cos(l.rot), Math.sin(l.rot)]);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const px = minX + (i + 0.5) / k;
      const py = minY + (j + 0.5) / k;
      for (let li = 0; li < lobes.length; li++) {
        const l = lobes[li];
        const dx = px - l.cx;
        const dy = py - l.cy;
        const [c, s] = turns[li];
        const nx = (dx * c + dy * s) / l.rx;
        const ny = (-dx * s + dy * c) / l.ry;
        const d2 = nx * nx + ny * ny;
        if (d2 > outer) continue;
        if (d2 <= inner) {
          mask[j * cols + i] = true;
          break;
        }
        const a = Math.atan2(ny, nx);
        const r = 1 + wob * noise((l.cx + Math.cos(a) * l.rx) * M.pond.rimNoise, (l.cy + Math.sin(a) * l.ry) * M.pond.rimNoise);
        if (d2 <= r * r) {
          mask[j * cols + i] = true;
          break;
        }
      }
    }
  const groups = maskToPolygons(mask, cols, rows).filter((p) => p.length >= 3);
  if (!groups.length) return null;
  const biggest = groups.reduce((a, b) => (polygonArea(b) > polygonArea(a) ? b : a));
  const world = biggest.map(([x, y]): Point => [minX + x / k, minY + y / k]);
  const smooth = chaikin(world, L.smoothing);
  const ring = rdp([...smooth, smooth[0]], L.simplify);
  ring.pop();
  if (ring.length < 3) return null;
  return ring.map(([x, y]): Point => [round3(x), round3(y)]);
}

/** A stretch (long side over short side, below or above 1) drawn evenly on a log scale, so long and round lakes are equally likely. */
function stretchFrom(t: number): number {
  const [lo, hi] = M.pond.stretch;
  return Math.exp(lerp(Math.log(lo), Math.log(hi), t));
}

export interface LakeOptions {
  W: number;
  H: number;
  clearing: Rect;
  noise: Noise2;
  /** Whether a lattice cell may not be lake. */
  blocked: (cx: number, cy: number) => boolean;
  /** Lower is better: of the valid placements the lowest-scoring wins. */
  score: (cells: [number, number][]) => number;
  /** Whether the lake leaves room for the starting copse. */
  roomOk: (polygon: Point[]) => boolean;
}

function tryLake(rng: () => number, cls: (typeof L.classes)[number], o: LakeOptions): LakeSite | null {
  const { W, H } = o;
  const scale = cls.scales ? Math.sqrt((W * H) / (M.width * M.height)) : 1;
  const margin = 1;
  let best: LakeSite | null = null;
  let bestScore = Infinity;
  let found = 0;
  for (let tries = 0; tries < L.tries && found < M.pond.candidates; tries++) {
    const n = Math.round(within(cls.lobes!, rng()));
    const r0 = within(cls.radius!, rng()) * scale;
    const first: Lobe = {
      cx: 0,
      cy: 0,
      rx: r0 * Math.sqrt(stretchFrom(rng())),
      ry: 0,
      rot: rng() * Math.PI,
    };
    first.ry = (r0 * r0) / first.rx;
    const e0 = Math.max(first.rx, first.ry) * (1 + M.pond.wobble);
    if (W - 2 * (margin + e0) <= 0 || H - 2 * (margin + e0) <= 0) {
      // Too big to centre anywhere on this map: draw a position anyway so the roll sequence stays the same, then reject.
      rng();
      rng();
      continue;
    }
    first.cx = margin + e0 + rng() * (W - 2 * (margin + e0));
    first.cy = margin + e0 + rng() * (H - 2 * (margin + e0));
    const lobes: Lobe[] = [first];
    for (let i = 1; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const off = r0 * within(L.lobeOffset, rng());
      const r = r0 * within(L.lobeSize, rng());
      const rx = r * Math.sqrt(stretchFrom(rng()));
      lobes.push({ cx: first.cx + Math.cos(a) * off, cy: first.cy + Math.sin(a) * off, rx, ry: (r * r) / rx, rot: rng() * Math.PI });
    }
    // A lobe that certainly reaches the clearing (or the map's edge) is no use: skip the costly drawing.
    if (
      lobes.some((l) => {
        const innerR = Math.min(l.rx, l.ry) * (1 - M.pond.wobble);
        const e = Math.max(l.rx, l.ry) * (1 + M.pond.wobble);
        return clearingDistance(o.clearing, l.cx, l.cy) < innerR + 1.5 || l.cx - e < margin || l.cy - e < margin || l.cx + e > W - margin || l.cy + e > H - margin;
      })
    )
      continue;
    const polygon = lakePolygon(lobes, o.noise);
    if (!polygon) continue;
    if (polygon.some(([x, y]) => x < margin || y < margin || x > W - margin || y > H - margin)) continue;
    if (polygonArea(polygon) < cls.minArea!) continue;
    const cells = cellsInside(polygon, W, H);
    if (!cells.length || !cells.every(([x, y]) => !o.blocked(x + 0.5, y + 0.5))) continue;
    if (!o.roomOk(polygon)) continue;
    found++;
    const score = o.score(cells);
    if (score < bestScore) {
      best = { polygon, cells };
      bestScore = score;
    }
  }
  return best;
}

/**
 * Places a lake of the rolled size class: the first class that fits, stepping down to a smaller one when the map has no room
 * (a huge lake on the small map, say). Returns null only when not even a tiny pond fits.
 */
export function placeLake(rng: () => number, o: LakeOptions, classIndex: number): LakeSite | null {
  for (let c = classIndex; c >= 1; c--) {
    const site = tryLake(rng, L.classes[c], o);
    if (site) return site;
  }
  return null;
}

/** The last resort when nothing else fits: a small square of water, so a new game is never without a lake it was promised. */
export function fallbackLake(o: LakeOptions): LakeSite {
  const n = 2;
  for (let y = 1; y + n < o.H; y++)
    for (let x = 1; x + n < o.W; x++) {
      const cells: [number, number][] = [];
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) cells.push([x + dx, y + dy]);
      if (cells.every(([cx, cy]) => !o.blocked(cx + 0.5, cy + 0.5)))
        return {
          polygon: [
            [x, y],
            [x + n, y],
            [x + n, y + n],
            [x, y + n],
          ],
          cells,
        };
    }
  throw new Error('No room on the map for the lake');
}

// ---------------------------------------------------------------------------------------------------------------------
// Rivers and creeks
// ---------------------------------------------------------------------------------------------------------------------

export interface StreamContext {
  W: number;
  H: number;
  clearing: Rect;
  /** Height of the ground at a world point, as it will stand before the water is carved. */
  ground: (x: number, y: number) => number;
  /** How far the distinct hills lift the ground at a world point (0 on the flat). Streams keep off the high ground, which their channels would hollow out. */
  hill?: (x: number, y: number) => number;
  /** How high `hill` may lift the ground under a stream; `map.streams.hillLimit` when unset. */
  hillLimit?: number;
  noise: Noise2;
  lake?: { points: Point[]; level: number };
  /** Whether the starting copse still has room with these streams on the map. */
  roomOk: (streams: Stream[]) => boolean;
}

type Pt = [number, number];

/** How a stream ends: at the map's edge, in the lake, or in another stream (the index of it). */
type End = { type: 'edge' } | { type: 'lake' } | { type: 'stream'; index: number };

const pathLength = (pts: readonly Pt[]) => pts.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** A point on the map's edge: side 0 top, 1 right, 2 bottom, 3 left, `pos` along it. */
function edgePoint(side: number, pos: number, W: number, H: number): Pt {
  return side === 0 ? [pos, 0] : side === 1 ? [W, pos] : side === 2 ? [pos, H] : [0, pos];
}

/** The direction pointing into the map from a side. */
function inward(side: number): Pt {
  return side === 0 ? [0, 1] : side === 1 ? [-1, 0] : side === 2 ? [0, -1] : [1, 0];
}

function randomEdge(rng: () => number, ctx: StreamContext, side = Math.floor(rng() * 4)): { side: number; point: Pt } {
  const len = side % 2 === 0 ? ctx.W : ctx.H;
  return { side, point: edgePoint(side, round3(12 + rng() * (len - 24)), ctx.W, ctx.H) };
}

/** A point just inside the lake near the shore vertex `v`, where a stream meets the lake. */
function lakeMouth(lake: Point[], v: Point): Pt {
  const cx = lake.reduce((t, p) => t + p[0], 0) / lake.length;
  const cy = lake.reduce((t, p) => t + p[1], 0) / lake.length;
  const len = Math.hypot(cx - v[0], cy - v[1]) || 1;
  for (let d = S.mouthDepth; d > 0.05; d *= 0.6) {
    const p: Pt = [v[0] + ((cx - v[0]) / len) * d, v[1] + ((cy - v[1]) / len) * d];
    if (pointInPolygon(p, lake)) return [round3(p[0]), round3(p[1])];
  }
  return [round3(cx), round3(cy)];
}

/** The turn from one heading to another, the short way round. */
const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * The centreline from `a` to `b`, drawn by a Perlin worm: it crawls a step at a time, and its heading is the way to `b` swung
 * to and fro by Perlin noise along its length. It leans away from rising ground and from the clearing, turns only
 * so fast, and settles as it nears its end. Null if it never gets there.
 */
function course(rng: () => number, ctx: StreamContext, kind: Stream['kind'], a: Pt, b: Pt): Pt[] | null {
  const W = S.worm;
  const phase = rng() * 1000;
  const straight = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const swing = (s: number) => (ctx.noise(phase + s / W.wavelength[kind], phase * 0.37) + ctx.noise(phase + (s * 2.3) / W.wavelength[kind], phase * 0.71) * 0.4) * 2 * W.wander;
  /** How little a course wants to go a way: up a slope, into a hill, or at the village. */
  const dislike = (x: number, y: number) =>
    ctx.ground(x, y) + (ctx.hill ? ctx.hill(x, y) * 2 : 0) + Math.max(0, 8 - clearingDistance(ctx.clearing, x, y)) * 0.6;
  let [x, y] = a;
  let heading = Math.atan2(b[1] - y, b[0] - x);
  const pts: Pt[] = [a];
  for (let i = 1; i * S.step < straight * 3 + 10; i++) {
    const left = Math.hypot(b[0] - x, b[1] - y);
    if (left < S.step * 1.5) {
      pts.push(b);
      return pts;
    }
    const calm = smoothstep(left / W.settle) * smoothstep((i * S.step) / 4);
    let want = Math.atan2(b[1] - y, b[0] - x) + swing(i * S.step) * calm;
    const [l, r] = [want + 0.6, want - 0.6].map((h) => dislike(x + Math.cos(h) * W.look, y + Math.sin(h) * W.look));
    want += Math.max(-1, Math.min(1, (r - l) * W.steer)) * 0.8 * calm;
    // Close to the end it may turn harder, so it does not circle round it.
    const turn = W.turn[kind] + (left < 5 ? 0.25 : 0);
    heading += Math.max(-turn, Math.min(turn, turnBetween(heading, want)));
    x += Math.cos(heading) * S.step;
    y += Math.sin(heading) * S.step;
    if (x < 0 || y < 0 || x > ctx.W || y > ctx.H) return null;
    pts.push([round3(x), round3(y)]);
  }
  return null;
}

/**
 * Water surface heights along a course: a little below the lowest ground across the channel and its banks, never rising from
 * the source down, capped at where the stream starts (a lake's level for an outflow), and brought down to where it ends. The last
 * `flat` units already lie inside the water it joins, so there it runs level with that.
 */
function levelsAlong(pts: Pt[], widths: number[], incision: number, ground: (x: number, y: number) => number, startCap?: number, endLevel?: number, flat = 0): number[] {
  let run = startCap ?? Infinity;
  const lv = pts.map(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (const off of [0, widths[i] / 2, widths[i] / 2 + S.channel.bank])
      for (const side of [1, -1]) run = Math.min(run, ground(x - ((b[1] - a[1]) / len) * off * side, y + ((b[0] - a[0]) / len) * off * side) - incision);
    return run;
  });
  if (endLevel !== undefined) {
    const total = pathLength(pts);
    let acc = 0;
    let atTaper: number | undefined;
    for (let i = 0; i < pts.length; i++) {
      if (i) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const rest = Math.max(0, total - acc - flat);
      if (rest < S.levelTaper) {
        atTaper ??= lv[i];
        lv[i] = Math.min(lv[i], endLevel + (atTaper - endLevel) * (rest / S.levelTaper));
      }
    }
    for (let i = 0; i < lv.length; i++) lv[i] = Math.max(lv[i], endLevel);
    lv[lv.length - 1] = endLevel;
  }
  for (let i = 1; i < lv.length; i++) lv[i] = Math.min(lv[i], lv[i - 1]);
  return lv.map(round3);
}

/** How wide the water is along a course: widening downstream, and swelling and narrowing on the way with the noise. */
function widthsAlong(rng: () => number, kind: Stream['kind'], n: number, noise: Noise2): number[] {
  const phase = rng() * 1000;
  let w0: number;
  let w1: number;
  if (kind === 'creek') {
    w1 = within(S.creeks.width, rng());
    w0 = w1 * 0.8;
  } else {
    w0 = within(S.rivers.width, rng());
    w1 = Math.min(S.rivers.maxWidth, w0 * within(S.rivers.widening, rng()));
  }
  const most = kind === 'river' ? S.rivers.maxWidth : S.creeks.width[1];
  const least = (kind === 'river' ? S.rivers.width[0] : S.creeks.width[0]) * 0.8;
  return Array.from({ length: n }, (_, i) => {
    const t = i / Math.max(1, n - 1);
    // Both ends keep their plain width, so a river is always wider at its mouth than at its source.
    const wobble = noise(phase + i * S.step * 0.13, phase * 0.53) * S.widthWobble * 1.5 * smoothstep(Math.min(t, 1 - t) * 6);
    return round3(Math.min(most, Math.max(least, lerp(w0, w1, t) * (1 + wobble))));
  });
}

interface Attempt {
  from: Pt;
  to: Pt;
  end: End;
  /** Whether the stream starts in the lake (an outflow). */
  startsInLake?: boolean;
}

/** Whether a course keeps clear of the map's border, the village, itself, the lake and the other streams, apart from where it joins one. */
function courseOk(pts: Pt[], kind: Stream['kind'], ctx: StreamContext, others: Stream[], att: Attempt): boolean {
  const half = (kind === 'river' ? S.rivers.maxWidth : S.creeks.width[1]) / 2;
  const total = pathLength(pts);
  // Where it joins the lake or another stream it is let near for as long as its own width, and the other's, need.
  const lakeZone = S.joinZone + 2 * half;
  let acc = 0;
  const arc: number[] = pts.map((p, i) => (acc += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (x < 0 || y < 0 || x > ctx.W || y > ctx.H) return false;
    if (clearingDistance(ctx.clearing, x, y) < S.clearingGap + half) return false;
    if (ctx.hill && ctx.hill(x, y) > (ctx.hillLimit ?? S.hillLimit)) return false;
    const fromEnd = total - arc[i];
    if (ctx.lake) {
      const zone = (att.end.type === 'lake' && fromEnd <= lakeZone) || (att.startsInLake && arc[i] <= lakeZone);
      if (!zone && distanceToPolygon([x, y], ctx.lake.points) < half + 0.4) return false;
    }
    for (let oi = 0; oi < others.length; oi++) {
      const joining = att.end.type === 'stream' && att.end.index === oi && fromEnd <= S.joinZone + 2 * half + streamBox(others[oi]).half * 1.5;
      if (!joining && streamDistance(others[oi], x, y, half + S.crossingGap) < half + S.crossingGap) return false;
    }
  }
  // No hairpins: points well apart along the course keep apart.
  const apart = 2 * half + 1.5;
  for (let i = 0; i < pts.length; i += 2)
    for (let j = i + 1; j < pts.length; j += 2) {
      if (arc[j] - arc[i] < apart * 1.6) continue;
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < apart) return false;
    }
  return true;
}

function build(rng: () => number, kind: Stream['kind'], ctx: StreamContext, others: Stream[], att: Attempt): Stream | null {
  const pts = course(rng, ctx, kind, att.from, att.to);
  if (!pts || pts.length < 6 || !courseOk(pts, kind, ctx, others, att)) return null;
  let endLevel: number | undefined;
  let flat = 0;
  const widths = widthsAlong(rng, kind, pts.length, ctx.noise);
  if (att.end.type === 'lake') {
    endLevel = ctx.lake!.level;
    flat = S.mouthDepth + 1;
  } else if (att.end.type === 'stream') {
    const joined = nearestOnStream(others[att.end.index], att.to[0], att.to[1]);
    endLevel = joined.level;
    flat = joined.half + 1;
  }
  const stream: Stream = {
    kind,
    points: pts,
    widths,
    levels: levelsAlong(pts, widths, S.channel.incision[kind], ctx.ground, att.startsInLake ? ctx.lake!.level : undefined, endLevel, flat),
  };
  return ctx.roomOk([...others, stream]) ? stream : null;
}

/** The highest of a few candidate springs, so creeks rise on hillsides; each is at a creek's length from where it ends. */
function spring(rng: () => number, ctx: StreamContext, end: Pt, away: number | undefined): Pt | null {
  let best: Pt | null = null;
  let bestH = -Infinity;
  for (let i = 0; i < S.springCandidates; i++) {
    const dist = within(S.creeks.length, rng());
    const ang = (away ?? rng() * Math.PI * 2) + (away === undefined ? 0 : (rng() - 0.5) * 2.2);
    const p: Pt = [round3(end[0] + Math.cos(ang) * dist), round3(end[1] + Math.sin(ang) * dist)];
    if (p[0] < 3 || p[1] < 3 || p[0] > ctx.W - 3 || p[1] > ctx.H - 3) continue;
    if (ctx.hill && ctx.hill(p[0], p[1]) > (ctx.hillLimit ?? S.hillLimit)) continue;
    const h = ctx.ground(p[0], p[1]);
    if (h > bestH) {
      best = p;
      bestH = h;
    }
  }
  return best;
}

/** How deep a stream has to be dug through the land on average: a course through natural low ground beats one through a rise. */
function digging(s: Stream, ground: StreamContext['ground']): number {
  return s.points.reduce((t, [x, y], i) => t + ground(x, y) - s.levels[i], 0) / s.points.length;
}

/** Tries a few times to make one stream of the kind, taking the best lying of the first few that fit; null if the map has no room for it. */
function tryStream(rng: () => number, kind: Stream['kind'], ctx: StreamContext, others: Stream[]): { stream: Stream; viaLake: boolean } | null {
  const rivers = others.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'river');
  let best: { stream: Stream; viaLake: boolean } | null = null;
  let least = Infinity;
  let found = 0;
  for (let t = 0; t < S.tries && found < (kind === 'river' ? S.rivers.candidates : 1); t++) {
    let att: Attempt | null = null;
    let viaLake = false;
    if (kind === 'river') {
      const a = randomEdge(rng, ctx);
      if (rng() < S.topology.riverIntoLake && ctx.lake && polygonArea(ctx.lake.points) >= S.rivers.minLakeArea) {
        // Flowing into the lake: end at the shore vertex nearest the source.
        const v = ctx.lake.points.reduce((best, p) => (Math.hypot(p[0] - a.point[0], p[1] - a.point[1]) < Math.hypot(best[0] - a.point[0], best[1] - a.point[1]) ? p : best));
        att = { from: a.point, to: lakeMouth(ctx.lake.points, v), end: { type: 'lake' } };
        viaLake = true;
      } else {
        const side = rng() < 0.75 ? (a.side + 2) % 4 : (a.side + (rng() < 0.5 ? 1 : 3)) % 4;
        att = { from: a.point, to: randomEdge(rng, ctx, side).point, end: { type: 'edge' } };
      }
    } else {
      const r = rng();
      if (ctx.lake && r < S.topology.creekToLake) {
        const v = ctx.lake.points[Math.floor(rng() * ctx.lake.points.length)];
        const mouth = lakeMouth(ctx.lake.points, v);
        const cx = ctx.lake.points.reduce((t2, p) => t2 + p[0], 0) / ctx.lake.points.length;
        const cy = ctx.lake.points.reduce((t2, p) => t2 + p[1], 0) / ctx.lake.points.length;
        const from = spring(rng, ctx, mouth, Math.atan2(v[1] - cy, v[0] - cx));
        if (from) att = { from, to: mouth, end: { type: 'lake' } };
      } else if (rivers.length && r < S.topology.creekToLake + S.topology.creekToRiver) {
        const parent = rivers[Math.floor(rng() * rivers.length)];
        const k = Math.floor(lerp(0.15, 0.9, rng()) * (parent.s.points.length - 1));
        const to = parent.s.points[k];
        const from = spring(rng, ctx, to, undefined);
        if (from) att = { from, to, end: { type: 'stream', index: parent.i } };
      } else {
        const e = randomEdge(rng, ctx);
        const n = inward(e.side);
        const from = spring(rng, ctx, e.point, Math.atan2(n[1], n[0]));
        if (from) att = { from, to: e.point, end: { type: 'edge' } };
      }
    }
    if (!att) continue;
    const stream = build(rng, kind, ctx, others, att);
    if (!stream) continue;
    found++;
    const dug = digging(stream, ctx.ground);
    if (dug < least) [best, least] = [{ stream, viaLake }, dug];
  }
  return best;
}

/** The map's rivers and creeks for a plan. Rivers that flow into the lake sometimes get an outflow river leaving it. */
export function generateStreams(rng: () => number, ctx: StreamContext, plan: Pick<WaterPlan, 'rivers' | 'creeks'>): Stream[] {
  const streams: Stream[] = [];
  for (let i = 0; i < plan.rivers; i++) {
    const made = tryStream(rng, 'river', ctx, streams);
    if (!made) continue;
    streams.push(made.stream);
    if (made.viaLake && ctx.lake && rng() < S.topology.outflow) {
      // Out the other side: from the shore vertex furthest from the inflow, to the nearest part of the map's edge.
      const mouth = made.stream.points[made.stream.points.length - 1];
      for (let t = 0; t < S.tries; t++) {
        const v = ctx.lake.points.reduce((best, p) => (Math.hypot(p[0] - mouth[0], p[1] - mouth[1]) * (0.8 + 0.4 * rng()) > Math.hypot(best[0] - mouth[0], best[1] - mouth[1]) ? p : best));
        const from = lakeMouth(ctx.lake.points, v);
        const side = Math.floor(rng() * 4);
        const out = build(rng, 'river', ctx, streams, { from, to: randomEdge(rng, ctx, side).point, end: { type: 'edge' }, startsInLake: true });
        if (out) {
          streams.push(out);
          break;
        }
      }
    }
  }
  for (let i = 0; i < plan.creeks; i++) {
    const made = tryStream(rng, 'creek', ctx, streams);
    if (made) streams.push(made.stream);
  }
  return streams;
}

// ---------------------------------------------------------------------------------------------------------------------
// Carving the ground
// ---------------------------------------------------------------------------------------------------------------------

export interface WaterField {
  /** Distance from each height-lattice vertex to the nearest water's edge, negative in the water; Infinity beyond reach. */
  rel: Float64Array;
  /** The level of that water. */
  level: Float64Array;
}

/** For every vertex of the height lattice within `reach` of a stream's water: how far it is from it, and its level there. */
export function streamField(streams: Stream[], W: number, H: number, reach = S.channel.valleyReach): WaterField {
  const VW = W + 1;
  const n = VW * (H + 1);
  const f: WaterField = { rel: new Float64Array(n).fill(Infinity), level: new Float64Array(n) };
  for (const s of streams)
    for (let i = 0; i + 1 < s.points.length; i++) {
      const [ax, ay] = s.points[i];
      const [bx, by] = s.points[i + 1];
      const r = reach + Math.max(s.widths[i], s.widths[i + 1]) / 2;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r));
      const x1 = Math.min(W, Math.ceil(Math.max(ax, bx) + r));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
      const y1 = Math.min(H, Math.ceil(Math.max(ay, by) + r));
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
          const rel = Math.hypot(x - ax - dx * t, y - ay - dy * t) - lerp(s.widths[i], s.widths[i + 1], t) / 2;
          const k = y * VW + x;
          if (rel < f.rel[k]) {
            f.rel[k] = rel;
            f.level[k] = lerp(s.levels[i], s.levels[i + 1], t);
          }
        }
    }
  return f;
}

/** Lowers land that stands too high for the valley `rel` from a water of this level, rounding off where the valley meets it. */
export function valleyHeight(ground: number, level: number, rel: number): number {
  if (rel >= S.channel.valleyReach) return ground;
  const cap = valleyCap(level, rel);
  const round = 0.4;
  const k = Math.max(0, round - Math.abs(ground - cap)) / round;
  return Math.min(ground, cap) - (k * k * round) / 4;
}

/** How strongly the hills keep clear of the streams at a vertex: 0 on the channel, 1 beyond `hillGap`. */
export function hillClearance(f: WaterField, k: number): number {
  return smoothstep(f.rel[k] / S.hillGap);
}
