import balance from './balance.json';
import start from './start.json';
import { obbCorners, obbOverlap, obbPolylineDistance, type Obb } from './geom';
import { SHUTTER_COLOURS, type HouseOptions } from './map';
import { plotCandidates } from './building';
import { createRng } from './rng';
import { polylineLength, samplePath, type Pt } from './spline';
import { pointAtLength } from './paths';

/** Plots in a new village keep `fenceGap` of room between them, so each has its fence; the planner relaxes the candidate spacing no lower than `minCandidateSpacing`. */
const { fenceGap: FENCE_GAP, minCandidateSpacing: MIN_SPACING } = balance.placement.plot;

/** Every place a plot could stand beside the path: square to it, `spacing` apart along it, on either side. */
function plotsAlong(line: Pt[], total: number, spacing: number, need: number): PlotSpec[] {
  const candidates: PlotSpec[] = [];
  for (let s = spacing / 2; s <= total - spacing / 2 + 1e-9; s += spacing) {
    const [px, py] = pointAtLength(line, s);
    const ahead = pointAtLength(line, s + 0.1);
    const behind = pointAtLength(line, s - 0.1);
    const len = Math.hypot(ahead[0] - behind[0], ahead[1] - behind[1]) || 1;
    const tangent: Pt = [(ahead[0] - behind[0]) / len, (ahead[1] - behind[1]) / len];
    for (const side of [1, -1] as const) {
      for (const plot of plotCandidates([px, py], tangent, side, balance.paths.width)) {
        if (obbPolylineDistance(plot, line) < need - 1e-6) continue;
        candidates.push(plot);
        break;
      }
    }
  }
  return candidates;
}

/** A rectangle in world units. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An oriented house plot as the plan lays it out. */
export type PlotSpec = Obb;

/** Where a new game's village goes: its path, the family's plot, the empty plots and the clearing around them. */
export interface VillagePlan {
  /** Control points of the village path, in order along it (world units). */
  path: [number, number][];
  /** The family's plot, where its house stands. */
  home: PlotSpec;
  /** The empty plots waiting for newcomers. */
  emptyPlots: PlotSpec[];
  /** The level, open ground the village sits in. */
  clearing: Rect;
  /** How the family's house is built. */
  house: HouseOptions;
}

const P = start.plan;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Plans the starting village from the seed alone: a gently curved path running any of four ways, sometimes bending
 * further, the family's plot and a few empty plots beside it on either side, all placed somewhere on the map.
 * Plots stand along the path at even arc lengths, on both sides, square to it.
 */
export function planVillage(seed: number, W: number, H: number): VillagePlan {
  const rng = createRng(seed ^ 0x7a11a6e);
  const between = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));
  const range = ([lo, hi]: number[]) => lo + rng() * (hi - lo);

  // The path in its own frame: east along the middle of a row of unit squares, wandering a little, perhaps drifting north or south.
  const length = between(P.streetLength);
  const count = between(P.pathPoints);
  const bend = rng() < P.bendChance;
  const turn = rng() < 0.5 ? 1 : -1;
  const drift = range(P.bendDrift);
  const local: Pt[] = Array.from({ length: count }, (_, i) => {
    const along = i / (count - 1);
    const wobble = i === 0 ? 0 : (rng() - 0.5) * P.pathWobble;
    return [0.5 + (length - 1) * along, 0.5 + wobble + (bend ? turn * drift * Math.max(0, along - 0.4) / 0.6 : 0)];
  });

  // Turn the whole village one of four ways (a quarter turn of the plane, then back onto whole units).
  const quarter = Math.floor(rng() * 4);
  const turned: Pt[] = local.map(([x, y]) => [[x, y], [-y, x], [-x, -y], [y, -x]][quarter] as Pt);
  const dx = -Math.floor(Math.min(...turned.map((p) => p[0])) - 1);
  const dy = -Math.floor(Math.min(...turned.map((p) => p[1])) - 1);
  const path: Pt[] = turned.map(([x, y]) => [round3(x + dx), round3(y + dy)]);
  const line = samplePath(path, balance.paths.sampleStep);
  const total = polylineLength(line);

  // Every place a plot could stand beside the path: square to it, a fixed spacing apart along it, on either side.
  const need = balance.paths.width / 2 + balance.placement.pathClearance;
  // Where the usual spacing leaves nothing (a very short path), the spacing is halved until something fits.
  let candidates: PlotSpec[] = [];
  for (let spacing = balance.placement.plot.spacing; candidates.length === 0 && spacing >= MIN_SPACING; spacing /= 2) {
    candidates = plotsAlong(line, total, spacing, need);
  }
  if (candidates.length === 0) throw new Error(`Village plan: no plot fits beside a path ${total.toFixed(1)} units long`);

  // The family's plot anywhere along the path, then empty plots near it, a gap apart so each keeps its fence.
  const taken: PlotSpec[] = [];
  const fits = (o: PlotSpec) => taken.every((t) => !obbOverlap(o, t, FENCE_GAP));
  const home = candidates[Math.floor(rng() * candidates.length)];
  taken.push(home);
  const wanted = between(P.emptyPlots);
  const order = candidates
    .map((o) => ({ o, d: Math.hypot(o.x - home.x, o.y - home.y) + rng() * 3 }))
    .sort((a, b) => a.d - b.d);
  const empty: PlotSpec[] = [];
  for (const { o } of order) {
    if (empty.length >= wanted) break;
    if (o === home || !fits(o)) continue;
    taken.push(o);
    empty.push(o);
  }

  // Set the village down somewhere on the map, moved by whole units so the shapes stay exactly the same.
  const corners = [...taken.flatMap((o) => obbCorners(o)), ...line];
  const minX = Math.min(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1]));
  const pad = P.clearingPad;
  const w = Math.ceil(Math.max(...corners.map((c) => c[0]))) - Math.floor(minX) + pad * 2;
  const h = Math.ceil(Math.max(...corners.map((c) => c[1]))) - Math.floor(minY) + pad * 2;
  const m = P.edgeMargin;
  // On a big map the clearing's middle lands in the central `centralShare` of it (all of the map when that is 1).
  const spot = (size: number, span: number) => {
    const lo = Math.max(m, Math.ceil((span * (1 - P.centralShare)) / 2 - size / 2));
    const hi = Math.max(lo, Math.min(span - m - size, Math.floor((span * (1 + P.centralShare)) / 2 - size / 2)));
    return lo + Math.floor(rng() * (hi - lo + 1));
  };
  const cx = spot(w, W);
  const cy = spot(h, H);
  const ox = pad + cx - Math.floor(minX);
  const oy = pad + cy - Math.floor(minY);
  const shift = (o: PlotSpec): PlotSpec => ({ ...o, x: round3(o.x + ox), y: round3(o.y + oy) });

  return {
    path: path.map(([x, y]) => [round3(x + ox), round3(y + oy)]),
    home: shift(home),
    emptyPlots: empty.map(shift),
    clearing: { x: cx, y: cy, w, h },
    house: {
      size: 'small',
      roof: rng() < P.shingleChance ? 'shingle' : 'thatch',
      porch: rng() < P.porchChance,
      shutters: SHUTTER_COLOURS[Math.floor(rng() * SHUTTER_COLOURS.length)],
    },
  };
}
