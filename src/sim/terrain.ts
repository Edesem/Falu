import balance from './balance.json';
import { createPerlin, fractalNoise } from './perlin';
import { createRng } from './rng';
import { distanceToPolygon, obbPointDistance, polygonArea } from './geom';
import type { GameMap, Pad, Region, Stream } from './map';
import { carve, outerHillShare, waterSurfaceAt } from './channel';
import { landJoins } from './landmass';
import { blobPolygon } from './regions';
import { streamDistance } from './streams';
import type { Rect } from './villagePlan';
import { distanceToWater, nearRegion } from './world';
import {
  cellsInside,
  clearingDistance,
  copseRoom,
  fallbackLake,
  generateStreams,
  type StreamContext,
  hillClearance,
  placeLake,
  rollWaterPlan,
  type WaterPlan,
  streamField,
  valleyHeight,
  type LakeOptions,
  type LakeSite,
} from './water';

/**
 * World generation from a game's seed, all driven by Perlin noise:
 * how wooded the map is and where, the lake and the clay pit (place, size and ragged shape),
 * the rise and fall of the land, and how high the hills around the map climb.
 */

const M = balance.map;
/** Steps between neighbouring lattice cells, for flood fills over the sampling lattice. */
const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const within = ([lo, hi]: number[], t: number) => lerp(lo, hi, t);
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};
/** Rounded to keep saves small; `+ 0` turns -0 into 0 so a save loads back equal. */
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

/** The map's village clearing; maps from older saves have the old fixed one. */
function clearingOf(map: Pick<GameMap, 'clearing'>): Rect {
  return map.clearing ?? M.clearing;
}

/** Whether a world point lies in the village clearing, which always stays open, level meadow. */
export function inClearing(map: Pick<GameMap, 'clearing'>, x: number, y: number): boolean {
  const C = clearingOf(map);
  return x >= C.x && y >= C.y && x < C.x + C.w && y < C.y + C.h;
}

/** The height of a lattice vertex of the height field, 0 on maps from before heights. */
export function vertexHeight(map: GameMap, x: number, y: number): number {
  if (!map.heights) return 0;
  const cx = Math.min(map.width, Math.max(0, x));
  const cy = Math.min(map.height, Math.max(0, y));
  return map.heights[cy * (map.width + 1) + cx] ?? 0;
}

/** Height of the playable ground at a world point inside the map, interpolated between the lattice vertices. */
function insideHeight(map: GameMap, x: number, z: number): number {
  if (!map.heights) return 0;
  const cx = Math.min(map.width, Math.max(0, x));
  const cz = Math.min(map.height, Math.max(0, z));
  const x0 = Math.min(map.width - 1, Math.floor(cx));
  const z0 = Math.min(map.height - 1, Math.floor(cz));
  const fx = cx - x0;
  const fz = cz - z0;
  const a = vertexHeight(map, x0, z0);
  const b = vertexHeight(map, x0 + 1, z0);
  const c = vertexHeight(map, x0, z0 + 1);
  const d = vertexHeight(map, x0 + 1, z0 + 1);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

const outerNoise = new Map<number, ReturnType<typeof createPerlin>>();

/** How strongly a pad holds the ground at a point: 1 inside its rectangle, easing to 0 over its blend outside, and 0 over the water. */
function padWeight(map: GameMap, pad: Pad, x: number, z: number): number {
  const d = obbPointDistance(pad, [x, z]);
  if (d >= pad.blend) return 0;
  const w = d <= 0 ? 1 : smoothstep(1 - d / pad.blend);
  // The water is never touched: the pull fades out over `lakeHold` before the shore.
  return w * smoothstep(distanceToWater(map, x, z, balance.placement.pad.lakeHold) / balance.placement.pad.lakeHold);
}

/**
 * Height of the land at any world point (x along the map's width, z along its height):
 * the map's own rolling ground inside, and hills climbing away from its edge outside, as high as the map's seed made them;
 * pulled toward the level of every building pad it is near.
 */
export function terrainHeight(map: GameMap, x: number, z: number): number {
  let h = naturalHeight(map, x, z);
  for (const pad of map.pads ?? []) {
    const w = padWeight(map, pad, x, z);
    if (w > 0) h = lerp(h, pad.level, w);
  }
  return h;
}

/** The height of what is seen at a point: the land, or the water's surface where there is water over it. */
export function surfaceHeight(map: GameMap, x: number, z: number): number {
  return waterSurfaceAt(map, x, z) ?? terrainHeight(map, x, z);
}

/** The land before any building pad levels it, with the beds and banks of the water cut into it. */
export function naturalHeight(map: GameMap, x: number, z: number): number {
  return carve(map, x, z, uncutHeight(map, x, z));
}

/** The land without the water's channels: the height lattice inside the map, and the hills beyond it. */
function uncutHeight(map: GameMap, x: number, z: number): number {
  const inside = insideHeight(map, x, z);
  const dx = Math.max(0, -x, x - map.width);
  const dz = Math.max(0, -z, z - map.height);
  const dist = Math.hypot(dx, dz);
  if (dist <= 0) return inside;
  const seed = map.seed ?? 0;
  let noise = outerNoise.get(seed);
  if (!noise) outerNoise.set(seed, (noise = createPerlin(seed ^ 0x4111)));
  const O = M.terrain.outer;
  const hills = fractalNoise(noise, x * O.noiseScale, z * O.noiseScale, 4) * 0.5 + 0.5;
  const ramp = Math.min(1, dist / O.reach);
  // Where a river comes in or leaves, the hills open into a valley for it.
  return inside + (ramp * ramp * (1 + hills * O.hillHeight) * (map.hills ?? 1) + dist * O.slope) * outerHillShare(map, x, z);
}

/** The 4-connected part of the sampling lattice cells `cells` that contains `start`. */
function patchFrom(cells: [number, number][], start: [number, number]): [number, number][] {
  const key = (x: number, y: number) => y * 10000 + x;
  const all = new Set(cells.map(([x, y]) => key(x, y)));
  if (!all.has(key(...start))) return [];
  const seen = new Set([key(...start)]);
  const out: [number, number][] = [start];
  for (let i = 0; i < out.length; i++) {
    const [x, y] = out[i];
    for (const [dx, dy] of STEPS) {
      const k = key(x + dx, y + dy);
      if (all.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push([x + dx, y + dy]);
      }
    }
  }
  return out;
}

/** Lattice cells within `r` cells (square) of any of `cells`, as `y * W + x`. */
function ring(cells: [number, number][], r: number, W: number): Set<number> {
  const out = new Set<number>();
  for (const [x, y] of cells) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.add((y + dy) * W + (x + dx));
  return out;
}

interface BlobSpec {
  radius: number[];
  stretch: number[];
  wobble: number;
  rimNoise: number;
}

/**
 * Places a ragged blob somewhere on the map, at least `margin` units from the map's edge and never over a lattice cell `blocked` rejects.
 * The blob is a polygon (a noisy ellipse); its cells are those whose centre lies inside. Of `candidates` good placements,
 * the one with the lowest `score` wins.
 */
function placeBlob(
  rng: () => number,
  W: number,
  H: number,
  spec: BlobSpec,
  noise: (x: number, y: number) => number,
  blocked: (x: number, y: number) => boolean,
  opts: {
    margin: number;
    minArea: number;
    /** Side of the square the fallback uses when nothing else fits. */
    core: number;
    candidates?: number;
    score?: (cells: [number, number][]) => number;
    /** What the fallback core square must still avoid when nothing else fits (default: `blocked`). */
    mustAvoid?: (x: number, y: number) => boolean;
  },
): { polygon: [number, number][]; cells: [number, number][] } {
  const ok = (x: number, y: number) => x >= opts.margin && y >= opts.margin && x < W - opts.margin && y < H - opts.margin && !blocked(x, y);
  let best: { polygon: [number, number][]; cells: [number, number][] } | undefined;
  let bestScore = Infinity;
  let found = 0;
  for (let tries = 0; tries < 400 && found < (opts.candidates ?? 1); tries++) {
    const r = within(spec.radius, rng());
    const stretch = within(spec.stretch, rng());
    const rx = r * Math.sqrt(stretch);
    const ry = r / Math.sqrt(stretch);
    const cx = opts.margin + rx + rng() * (W - 2 * (opts.margin + rx));
    const cy = opts.margin + ry + rng() * (H - 2 * (opts.margin + ry));
    const polygon = blobPolygon(
      { cx, cy, rx, ry, wobble: spec.wobble },
      (a) => noise((cx + Math.cos(a) * rx) * spec.rimNoise, (cy + Math.sin(a) * ry) * spec.rimNoise),
      M.regionVertices,
    ).map(([x, y]) => [round3(x), round3(y)] as [number, number]);
    if (polygon.some(([x, y]) => x < 0 || y < 0 || x > W || y > H)) continue;
    if (polygonArea(polygon) < opts.minArea) continue;
    const cells = cellsInside(polygon, W, H);
    if (!cells.length || !cells.every(([x, y]) => ok(x, y))) continue;
    if (patchFrom(cells, cells[0]).length !== cells.length) continue;
    found++;
    const score = opts.score?.(cells) ?? 0;
    if (score < bestScore) {
      best = { polygon, cells };
      bestScore = score;
    }
  }
  if (best) return best;
  // Nowhere fits a full blob: fall back to the first square clear of what it must avoid, so a new game never fails.
  const avoid = opts.mustAvoid ?? blocked;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const core: [number, number][] = [];
      for (let dy = 0; dy < opts.core; dy++) for (let dx = 0; dx < opts.core; dx++) core.push([x + dx, y + dy]);
      if (core.every(([cx, cy]) => cx < W && cy < H && !avoid(cx, cy))) {
        const n = opts.core;
        return {
          polygon: [
            [x, y],
            [x + n, y],
            [x + n, y + n],
            [x, y + n],
          ],
          cells: core,
        };
      }
    }
  throw new Error('No room on the map for the lake or the clay pit');
}

const polygonBoxes = new WeakMap<object, [number, number, number, number]>();

/** Distance from a point to a polygon (negative inside), exact up to `limit` and Infinity for points beyond the polygon's box grown by it. */
function nearPolygon(poly: [number, number][], x: number, y: number, limit: number): number {
  let box = polygonBoxes.get(poly);
  if (!box) {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    polygonBoxes.set(poly, box);
  }
  if (x < box[0] - limit || x > box[2] + limit || y < box[1] - limit || y > box[3] + limit) return Infinity;
  return distanceToPolygon([x, y], poly);
}

/** A distinct hill of the playable land: a broad, thick mound, wider than it is tall, that a village can climb onto. */
export interface Hill {
  x: number;
  y: number;
  /** Half-extents along the hill's own axes. */
  rx: number;
  ry: number;
  /** Turn of the hill's long axis, in radians. */
  rot: number;
  /** The summit's height above the rolling ground. */
  height: number;
  /** Seed of the noise that roughens its outline. */
  noise: number;
}

/** The outline wobble is kept within this range, so a hill never reaches further than `1 / MIN_WOBBLE` times its radius. */
const MIN_WOBBLE = 0.85;
const MAX_WOBBLE = 1.15;

const hillNoise = new Map<number, ReturnType<typeof createPerlin>>();

/** How high the hills of `hills` lift the land at a world point: the highest one there, 0 beyond all their feet. */
export function hillHeightAt(hills: Hill[], x: number, y: number): number {
  let best = 0;
  for (const h of hills) {
    const dx = x - h.x;
    const dy = y - h.y;
    const c = Math.cos(h.rot);
    const s = Math.sin(h.rot);
    const u = (dx * c + dy * s) / h.rx;
    const v = (-dx * s + dy * c) / h.ry;
    const reach = Math.hypot(u, v);
    // The wobble never exceeds MAX_WOBBLE, so a point that far out is beyond the foot whatever the noise says: skip drawing it.
    if (reach >= MAX_WOBBLE) continue;
    // The outline wobbles with the angle, so no hill is a clean ellipse.
    let noise = hillNoise.get(h.noise);
    if (!noise) {
      if (hillNoise.size > 64) hillNoise.clear();
      hillNoise.set(h.noise, (noise = createPerlin(h.noise)));
    }
    const a = Math.atan2(v, u);
    const wobble = Math.min(MAX_WOBBLE, Math.max(MIN_WOBBLE, 1 + fractalNoise(noise, Math.cos(a) * 1.3, Math.sin(a) * 1.3) * M.hills.edgeWobble));
    const r = reach / wobble;
    if (r >= 1) continue;
    // A rounded crown that falls away over the whole flank: (1 - r²)² keeps the summit flat and the foot feathered.
    const k = 1 - r * r;
    best = Math.max(best, h.height * k * k);
  }
  return best;
}

/**
 * The distinct hills of a map, from its seed alone (a random stream of its own, so the forest and outer hills are unchanged; the lake prefers low ground, so it may sit elsewhere).
 * Each keeps clear of the village clearing and its blend; their height is tied to their size so the flanks stay climbable.
 */
export function generateHills(seed: number, W: number, H: number, clearing: Rect = M.clearing, countScale = 1, heightScale = 1): Hill[] {
  const G = M.hills;
  const rng = createRng(seed ^ 0x8111);
  const want = Math.round(within(G.count, rng()) * countScale);
  const hills: Hill[] = [];
  for (let tries = 0; tries < 200 && hills.length < want; tries++) {
    const r = within(G.radius, rng());
    const stretch = within(G.stretch, rng());
    // Whole hills only: the summit keeps half a radius from the map's border, so none is cut into a wall at the edge.
    const margin = r * 0.5 * Math.max(Math.sqrt(stretch), 1 / Math.sqrt(stretch));
    const hill: Hill = {
      x: round3(margin + rng() * (W - 2 * margin)),
      y: round3(margin + rng() * (H - 2 * margin)),
      rx: round3(r * Math.sqrt(stretch)),
      ry: round3(r / Math.sqrt(stretch)),
      rot: round3(rng() * Math.PI),
      height: round3(r * within(G.heightRatio, rng()) * heightScale),
      noise: Math.floor(rng() * 0x7fffffff),
    };
    const reach = Math.max(hill.rx, hill.ry) / MIN_WOBBLE;
    // Not over the village, and not piled on another hill: hills stand apart, with a valley between.
    if (clearingDistance(clearing, hill.x, hill.y) < reach + G.clearingGap) continue;
    if (hills.some((o) => Math.hypot(o.x - hill.x, o.y - hill.y) < (Math.max(o.rx, o.ry) / MIN_WOBBLE + reach) * 0.8)) continue;
    hills.push(hill);
  }
  return hills;
}

/** How a player's choice bends the map: scales on the seed's own rolls, so a map with no style is unchanged. */
export interface TerrainStyle {
  /** Multiplies the rolling ground and, unless `outerRelief` is set, the outer hills. */
  relief?: number;
  /** Multiplies the outer hills alone, for a flat basin inside a ring of mountains. */
  outerRelief?: number;
  /** Multiplies how many distinct hills there are. */
  hillCount?: number;
  /** The slice of the rolling-ground range to roll in, as fractions of it (0..1). */
  riseRange?: [number, number];
  /** Multiplies how tall the distinct hills stand. */
  hillHeight?: number;
  /** The slice of the forest-cover range to roll in, as fractions of it. Above 1 goes past the usual ceiling, for extreme woods. */
  coverRange?: [number, number];
  /** The land height where oak gives way to spruce (see `treeSpeciesAt`); unset takes `balance.map.treeLine.height`. */
  treeLine?: number;
  /** What the player asked of the water: a lake class index (0 is none) and how many rivers and creeks to try for. */
  water?: Partial<WaterPlan>;
  /** The player's own water choices, where `water` also carries the location's. All of `water` when unset. */
  askedWater?: Partial<WaterPlan>;
}

export interface GeneratedTerrain {
  /** The share of the map that carries trees (see `forestCells`). */
  forestCover: number;
  regions: Region[];
  heights: number[];
  /** The lake's water level; absent when the map has no lake. */
  waterLevel?: number;
  streams?: Stream[];
  hills: number;
}

/** Lays out the map's land from the seed alone, around a village clearing that stays open and level. */
export function generateTerrain(seed: number, W: number, H: number, clearing: Rect = M.clearing, style: TerrainStyle = {}): GeneratedTerrain {
  const C = clearing;
  const relief = style.relief ?? 1;
  const rng = createRng(seed);

  // The rise and fall of the land: gentle on some maps, hilly on others.
  const heightNoise = createPerlin(seed ^ 0x1ee7);
  const [riseLo, riseHi] = style.riseRange ?? [0, 1];
  const rise = within([within(M.terrain.rise, riseLo), within(M.terrain.rise, riseHi)], rng()) * relief;
  const VW = W + 1;
  const heights: number[] = [];
  const clearingLevel = fractalNoise(heightNoise, (C.x + C.w / 2) * M.terrain.scale, (C.y + C.h / 2) * M.terrain.scale) * rise;
  for (let y = 0; y <= H; y++)
    for (let x = 0; x <= W; x++) {
      const raw = fractalNoise(heightNoise, x * M.terrain.scale, y * M.terrain.scale, 4) * rise;
      // The village sits on a level floor that blends into the slopes around it.
      const t = smoothstep(clearingDistance(C, x, y) / M.terrain.clearingBlend);
      heights.push(round3(lerp(clearingLevel, raw, t)));
    }
  // Distinct hills on top of the rolling ground, kept off the village clearing's level floor.
  const hills = generateHills(seed, W, H, C, (style.hillCount ?? 1) * ((W * H) / (M.width * M.height)), style.hillHeight ?? 1);
  const hillField: number[] = [];
  for (let y = 0; y <= H; y++)
    for (let x = 0; x <= W; x++) hillField.push(hillHeightAt(hills, x, y) * smoothstep(clearingDistance(C, x, y) / M.hills.clearingGap));
  const cornerMean = (cells: [number, number][]) => {
    let sum = 0;
    for (const [x, y] of cells) sum +=
        heights[y * VW + x] + hillField[y * VW + x] + heights[y * VW + x + 1] + hillField[y * VW + x + 1] +
        heights[(y + 1) * VW + x] + hillField[(y + 1) * VW + x] + heights[(y + 1) * VW + x + 1] + hillField[(y + 1) * VW + x + 1];
    return sum / (cells.length * 4);
  };

  const clearingGap = (x: number, y: number) => clearingDistance(C, x + 0.5, y + 0.5) < 1.5;
  const lakeFadeOf = (poly: [number, number][] | undefined, i: number) => (poly ? smoothstep(nearPolygon(poly, i % VW, Math.floor(i / VW), M.hills.lakeGap) / M.hills.lakeGap) : 1);

  // The water's roll comes first and has a random stream of its own, so the forest and outer hills are drawn as before.
  const waterRng = createRng(seed ^ 0x3a7e1);
  const asked = style.askedWater ?? style.water ?? {};
  const plan = rollWaterPlan(waterRng, W, H, style.water, asked);
  const lakeNoise = createPerlin(seed ^ 0x90d);
  const roomWith = (lake: [number, number][] | undefined, streams: Stream[]) =>
    copseRoom(C, W, H, (cx, cy) => (lake ? nearPolygon(lake, cx, cy, M.pond.shoreWidth + 0.5) <= M.pond.shoreWidth + 0.5 : false) || streams.some((st) => streamDistance(st, cx, cy, 3) <= shoreOf(st) + 0.5)) >=
    M.forest.startWood.minCells + M.lake.copseSlack;
  const lakeOptions = (streams: Stream[]): LakeOptions => ({
    W,
    H,
    clearing: C,
    noise: lakeNoise,
    blocked: (cx, cy) => clearingGap(cx - 0.5, cy - 0.5) || streams.some((st) => streamDistance(st, cx, cy, 4) < 3),
    score: cornerMean,
    roomOk: (poly) => roomWith(poly, streams),
  });
  let lake: LakeSite | null = plan.lakeClass > 0 ? (placeLake(waterRng, lakeOptions([]), plan.lakeClass) ?? fallbackLake(lakeOptions([]))) : null;

  // The lake lies in a hollow: its water level is a little below the lowest ground near it, and its bed is cut from there (`channel.ts`).
  // The hills fade out toward the lake, so none of them is cut through by its shore.
  const lakeGround = (poly: [number, number][] | undefined): { ground: number[]; level: number | undefined } => {
    const ground = heights.map((h, i) => round3(h + hillField[i] * lakeFadeOf(poly, i)));
    let level: number | undefined;
    if (poly) {
      level = Infinity;
      for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) if (nearPolygon(poly, x, y, 3) < 3) level = Math.min(level, ground[y * VW + x]);
      level = round3(level - M.streams.channel.incision.lake);
    }
    return { ground, level };
  };
  let { ground, level: waterLevel } = lakeGround(lake?.polygon);

  // Rivers and creeks, across the map, into and out of the lake, and into one another.
  const sampleGround = (x: number, y: number) => {
    const cx = Math.min(W, Math.max(0, x));
    const cy = Math.min(H, Math.max(0, y));
    const x0 = Math.min(W - 1, Math.floor(cx));
    const y0 = Math.min(H - 1, Math.floor(cy));
    const fx = cx - x0;
    const fy = cy - y0;
    return lerp(lerp(ground[y0 * VW + x0], ground[y0 * VW + x0 + 1], fx), lerp(ground[(y0 + 1) * VW + x0], ground[(y0 + 1) * VW + x0 + 1], fx), fy);
  };
  const streamContext: StreamContext = {
    W,
    H,
    clearing: C,
    ground: sampleGround,
    hill: (x, y) => hillHeightAt(hills, x, y),
    noise: createPerlin(seed ^ 0x57e3),
    lake: lake && waterLevel !== undefined ? { points: lake.polygon, level: waterLevel } : undefined,
    roomOk: (list) => roomWith(lake?.polygon, list),
  };
  let streams = generateStreams(waterRng, streamContext, plan);
  // Very hilly land can refuse every course under the hill limit. Where that leaves out a kind of stream the player asked
  // for, or leaves the map without the water planned for it, the limit is loosened until it can be laid.
  const lacking = (list: Stream[]) =>
    Number(!!asked.rivers && !list.some((s) => s.kind === 'river')) +
    Number(!!asked.creeks && !list.some((s) => s.kind === 'creek')) +
    Number(!lake && !list.length && plan.rivers + plan.creeks > 0);
  for (const hillLimit of M.streams.hillLimitRetries) {
    if (!lacking(streams)) break;
    const looser = generateStreams(waterRng, { ...streamContext, hillLimit }, plan);
    if (lacking(looser) < lacking(streams)) streams = looser;
  }
  // Unless the player asked for none, a map has water however the dice fall: if no stream could be laid, a small lake takes the place of the one that was not rolled.
  // (A player who asked for no lake gets no lake.)
  if (!lake && !streams.length && asked.lakeClass !== 0) {
    lake = placeLake(waterRng, lakeOptions([]), 2) ?? fallbackLake(lakeOptions([]));
    ({ ground, level: waterLevel } = lakeGround(lake.polygon));
  }
  const pondPolygon = lake?.polygon;
  const pondCells = new Set((lake?.cells ?? []).map(([x, y]) => y * W + x));
  // Meadow along the shore, for reed beds and the fishers' path.
  const shore = ring(lake?.cells ?? [], M.pond.shoreWidth, W);

  // The clay pit: on its own, off the clearing, the shore and the streams, and on the village's side of any river: houses need
  // clay from the start, before there is a bridge.
  const watered = { width: W, height: H, streams, regions: pondPolygon ? [{ kind: 'pond' as const, points: pondPolygon }] : [] } as unknown as GameMap;
  const farBank = (x: number, y: number) => !landJoins(watered, [], [C.x + C.w / 2, C.y + C.h / 2], [x + 0.5, y + 0.5]);
  const nearStream = (x: number, y: number, r: number) => streams.some((st) => streamDistance(st, x + 0.5, y + 0.5, r) < r);
  const { polygon: clayPolygon } = placeBlob(
    rng,
    W,
    H,
    M.clay,
    createPerlin(seed ^ 0xc1a7),
    (x, y) => clearingGap(x, y) || shore.has(y * W + x) || pondCells.has(y * W + x) || nearStream(x, y, M.streams.clayGap) || farBank(x, y),
    { margin: 1, minArea: M.clay.minArea, core: 2, mustAvoid: (x, y) => clearingGap(x, y) || pondCells.has(y * W + x) || nearStream(x, y, 0.5) || farBank(x, y) },
  );

  // How wooded the map is, from a bare plain with a copse to thick woods; `forestCells` plants it.
  const [coverLo, coverHi] = style.coverRange ?? [0, 1];
  const forestCover = round3(within([within([M.forest.minCover, M.forest.maxCover], coverLo), within([M.forest.minCover, M.forest.maxCover], coverHi)], rng()));

  // The hills keep clear of the streams too, and the land falls to the water in a valley. The channel itself is finer than this
  // lattice: `carve` in `channel.ts` cuts it whenever a height is asked for.
  const field = streamField(streams, W, H);
  for (let y = 0; y <= H; y++)
    for (let x = 0; x <= W; x++) {
      const i = y * VW + x;
      const land = heights[i] + hillField[i] * lakeFadeOf(pondPolygon, i) * (streams.length ? hillClearance(field, i) : 1);
      let low = valleyHeight(land, field.level[i], field.rel[i]);
      if (pondPolygon && waterLevel !== undefined) low = Math.min(low, valleyHeight(land, waterLevel, nearPolygon(pondPolygon, x, y, M.streams.channel.valleyReach)));
      // The village clearing stays level whatever the water does near it.
      heights[i] = round3(lerp(land, low, smoothstep(clearingDistance(C, x, y) / M.streams.clearingGap)));
    }

  return {
    regions: [...(pondPolygon ? [{ kind: 'pond' as const, points: pondPolygon }] : []), { kind: 'clay' as const, points: clayPolygon }],
    streams: streams.length ? streams : undefined,
    heights,
    waterLevel,
    forestCover,
    hills: round3(within(M.terrain.outerHills, rng()) * (style.outerRelief ?? relief)),
  };
}

/** How far from a stream's water the trees keep clear: wider for a river than for a creek. */
function shoreOf(s: Stream): number {
  return s.kind === 'river' ? M.streams.rivers.shoreWidth : M.streams.creeks.shoreWidth;
}

/**
 * The lattice cells (whole-unit squares, by their corner) that carry a tree when a map is laid out: forest from a bare plain
 * with a copse to thick woods, growing where a Perlin field is highest and leaning to the map's edges, and keeping clear of
 * the village clearing, the lake and its shore, and the clay pit and its rim. A pure function of the seed and the map's regions;
 * the forest itself is the tree nodes made from these.
 */
export function forestCells(map: Pick<GameMap, 'width' | 'height' | 'regions' | 'clearing' | 'forestCover' | 'streams'>, seed: number): [number, number][] {
  const { width: W, height: H } = map;
  const F = M.forest;
  const cover = map.forestCover ?? within([F.minCover, F.maxCover], createRng(seed ^ 0xc07e2)());
  const forestNoise = createPerlin(seed ^ 0xf0e57);
  const streams = map.streams ?? [];
  const eligible: { x: number; y: number; v: number }[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (inClearing(map, cx, cy) || nearRegion(map, 'pond', cx, cy, M.pond.shoreWidth + 0.5) || nearRegion(map, 'clay', cx, cy, M.clay.rimWidth + 0.5)) continue;
      if (streams.some((st) => streamDistance(st, cx, cy, 2) <= shoreOf(st) + 0.5)) continue;
      const edge = 1 - Math.min(cx, W - cx, cy, H - cy) / (Math.min(W, H) / 2);
      eligible.push({ x, y, v: fractalNoise(forestNoise, x * F.scale, y * F.scale, 3) + edge * F.edgeBias });
    }
  eligible.sort((a, b) => b.v - a.v || a.y - b.y || a.x - b.x);
  const target = Math.max(F.minTrees, Math.round(cover * W * H));
  const picked = eligible.slice(0, target);
  // However thin the woods, a copse always stands close to the village clearing, so the first woodcutter is never short of wood:
  // the best-ranked cells near it take the place of the lowest-ranked far ones, and the tree count stays the same.
  const C = clearingOf(map);
  const isNear = (c: { x: number; y: number }) => clearingDistance(C, c.x + 0.5, c.y + 0.5) <= F.startWood.radius;
  const have = picked.filter(isNear).length;
  const missing = Math.min(F.startWood.minCells - have, target - have);
  if (missing > 0) {
    const chosen = new Set(picked);
    const extra = eligible.filter((c) => !chosen.has(c) && isNear(c)).slice(0, missing);
    const keep = picked.filter(isNear);
    const far = picked.filter((c) => !isNear(c)).slice(0, Math.max(0, picked.length - keep.length - extra.length));
    return [...keep, ...extra, ...far].map(({ x, y }) => [x, y]);
  }
  return picked.map(({ x, y }) => [x, y]);
}
