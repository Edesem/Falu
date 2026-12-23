import balance from './balance.json';
import { cellCentresInside, distanceToPolygon, pointInPolygon, polygonArea } from './geom';
import type { Stream } from './map';
import type { Noise2 } from './perlin';
import { chaikin, maskToPolygons, type Point } from './regions';
import { rdp, samplePath } from './spline';
import { nearestOnStream, streamDistance } from './streams';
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
  return { side, point: edgePoint(side, round3(5 + rng() * (len - 10)), ctx.W, ctx.H) };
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

/** The centreline from `a` to `b`: waypoints pulled toward lower ground and meandering sideways, smoothed into a curve and resampled. */
function course(rng: () => number, ctx: StreamContext, a: Pt, b: Pt): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(2, Math.round(len / S.controlSpacing));
  const nx = -(b[1] - a[1]) / (len || 1);
  const ny = (b[0] - a[0]) / (len || 1);
  const amp = Math.min(S.meanderMax, S.meander * len);
  const phase = rng() * 100;
  const controls: Pt[] = [a];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    let x = lerp(a[0], b[0], t);
    let y = lerp(a[1], b[1], t);
    const env = Math.sin(Math.PI * t);
    let side = ctx.noise(phase + t * len * 0.11, phase * 0.37) * amp * 1.6 * env;
    // Toward lower ground: slide across the line to where the land falls away.
    const probe = Math.min(3, len / 6);
    const hl = ctx.ground(x + nx * (side + probe), y + ny * (side + probe));
    const hr = ctx.ground(x + nx * (side - probe), y + ny * (side - probe));
    side += Math.max(-S.pullMax, Math.min(S.pullMax, (hr - hl) * S.lowGroundPull)) * env;
    x += nx * side;
    y += ny * side;
    controls.push([Math.min(ctx.W - 1, Math.max(1, x)), Math.min(ctx.H - 1, Math.max(1, y))]);
  }
  controls.push(b);
  const pts = samplePath(controls, S.step).map(([x, y]): Pt => [round3(x), round3(y)]);
  pts[0] = a;
  pts[pts.length - 1] = b;
  return pts;
}

/**
 * Water surface heights along a course: the running minimum of the ground from the source down, capped at where the stream
 * starts (a lake's level for an outflow), and brought down to where it ends (the lake or the stream it joins) over the last stretch.
 */
function levelsAlong(pts: Pt[], ground: (x: number, y: number) => number, startCap?: number, endLevel?: number): number[] {
  let run = startCap ?? Infinity;
  const lv = pts.map(([x, y]) => (run = Math.min(run, ground(x, y))));
  if (endLevel !== undefined) {
    const total = pathLength(pts);
    let acc = 0;
    let atTaper: number | undefined;
    for (let i = 0; i < pts.length; i++) {
      if (i) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const rest = total - acc;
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

function widthsAlong(rng: () => number, kind: Stream['kind'], n: number): number[] {
  if (kind === 'creek') {
    const w = round3(within(S.creeks.width, rng()));
    return Array.from({ length: n }, (_, i) => round3(lerp(w * 0.8, w, i / Math.max(1, n - 1))));
  }
  const w0 = within(S.rivers.width, rng());
  const w1 = Math.min(S.rivers.maxWidth, w0 * within(S.rivers.widening, rng()));
  return Array.from({ length: n }, (_, i) => round3(lerp(w0, w1, i / Math.max(1, n - 1))));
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
  let acc = 0;
  const arc: number[] = pts.map((p, i) => (acc += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (x < 0 || y < 0 || x > ctx.W || y > ctx.H) return false;
    if (clearingDistance(ctx.clearing, x, y) < S.clearingGap + half) return false;
    if (ctx.hill && ctx.hill(x, y) > (ctx.hillLimit ?? S.hillLimit)) return false;
    const fromEnd = total - arc[i];
    if (ctx.lake) {
      const zone = (att.end.type === 'lake' && fromEnd <= S.joinZone) || (att.startsInLake && arc[i] <= S.joinZone);
      if (!zone && distanceToPolygon([x, y], ctx.lake.points) < half + 0.4) return false;
    }
    for (let oi = 0; oi < others.length; oi++) {
      const joining = att.end.type === 'stream' && att.end.index === oi && fromEnd <= S.joinZone;
      if (!joining && streamDistance(others[oi], x, y, half + S.crossingGap) < half + S.crossingGap) return false;
    }
  }
  // No hairpins: points well apart along the course keep apart.
  const apart = 2 * half + 1.5;
  for (let i = 0; i < pts.length; i += 2)
    for (let j = i + 1; j < pts.length; j += 2) {
      if (arc[j] - arc[i] < 6) continue;
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < apart) return false;
    }
  return true;
}

function build(rng: () => number, kind: Stream['kind'], ctx: StreamContext, others: Stream[], att: Attempt): Stream | null {
  const pts = course(rng, ctx, att.from, att.to);
  if (pts.length < 6 || !courseOk(pts, kind, ctx, others, att)) return null;
  let endLevel: number | undefined;
  if (att.end.type === 'lake') endLevel = ctx.lake!.level;
  else if (att.end.type === 'stream') {
    const parent = others[att.end.index];
    endLevel = nearestOnStream(parent, att.to[0], att.to[1]).level;
  }
  const stream: Stream = {
    kind,
    points: pts,
    widths: widthsAlong(rng, kind, pts.length),
    levels: levelsAlong(pts, ctx.ground, att.startsInLake ? ctx.lake!.level : undefined, endLevel),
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

/** Tries a few times to make one stream of the kind; null if the map has no room for it. */
function tryStream(rng: () => number, kind: Stream['kind'], ctx: StreamContext, others: Stream[]): { stream: Stream; viaLake: boolean } | null {
  const rivers = others.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'river');
  for (let t = 0; t < S.tries; t++) {
    let att: Attempt | null = null;
    let viaLake = false;
    if (kind === 'river') {
      const a = randomEdge(rng, ctx);
      if (ctx.lake && rng() < S.topology.riverIntoLake) {
        // Flowing into the lake: end at the shore vertex nearest the source.
        const v = ctx.lake.points.reduce((best, p) => (Math.hypot(p[0] - a.point[0], p[1] - a.point[1]) < Math.hypot(best[0] - a.point[0], best[1] - a.point[1]) ? p : best));
        att = { from: a.point, to: lakeMouth(ctx.lake.points, v), end: { type: 'lake' } };
        viaLake = true;
      } else {
        const side = rng() < 0.6 ? (a.side + 2) % 4 : (a.side + (rng() < 0.5 ? 1 : 3)) % 4;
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
    if (stream) return { stream, viaLake };
  }
  return null;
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

export interface StreamField {
  /** Distance from each height-lattice vertex to the nearest stream's centreline, minus the channel's half-width; Infinity beyond reach. */
  rel: Float64Array;
  level: Float64Array;
  depth: Float64Array;
  eff: Float64Array;
}

/** For every vertex of the height lattice near a stream: how far it is from the channel, and the level and depth there. */
export function streamField(streams: Stream[], W: number, H: number, reach: number): StreamField {
  const VW = W + 1;
  const n = VW * (H + 1);
  const f: StreamField = { rel: new Float64Array(n).fill(Infinity), level: new Float64Array(n), depth: new Float64Array(n), eff: new Float64Array(n) };
  for (const s of streams) {
    const depth = s.kind === 'river' ? S.rivers.depth : S.creeks.depth;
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
          const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
          const half = (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t) / 2;
          const eff = Math.max(half, S.bedMinHalf);
          const k = y * VW + x;
          if (d - eff < f.rel[k]) {
            f.rel[k] = d - eff;
            f.level[k] = lerp(s.levels[i], s.levels[i + 1], t);
            f.depth[k] = depth;
            f.eff[k] = eff;
          }
        }
    }
  }
  return f;
}

/** How far from a channel's edge the hills keep clear and the banks ease down, for sizing `streamField`. */
export const STREAM_REACH = Math.max(S.hillGap, S.bankWidth) + S.bedMinHalf + 1;

/** The height a stream's channel gives a vertex: below the water in the bed, easing from the land down to the water over the bank. */
export function carvedHeight(f: StreamField, k: number, ground: number): number {
  const rel = f.rel[k];
  if (rel >= S.bankWidth) return ground;
  if (rel > 0) return lerp(f.level[k], ground, smoothstep(rel / S.bankWidth));
  return f.level[k] - f.depth[k] * smoothstep(1 + rel / f.eff[k]);
}

/** How strongly the hills keep clear of the streams at a vertex: 0 on the channel, 1 beyond `hillGap`. */
export function hillClearance(f: StreamField, k: number): number {
  return smoothstep(f.rel[k] / S.hillGap);
}
