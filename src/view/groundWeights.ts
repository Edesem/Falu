/**
 * The ground's material weights: a low-resolution map (8 texels per world unit) of how much of each ground material
 * lies at every point, which the ground shader blends the three tiling textures by (see `groundMaterial.ts`).
 *
 * Two RGBA8 maps share the texel grid (row j is world y = j / WEIGHT_PX, so a texture over the map needs no flip):
 *  - `w1`: R dirt (paths, and the packed earth under gardens, shore and clay), G forest floor,
 *          B garden tint, A shore tint. All linear weights 0..1.
 *  - `w2`: RGB the season's meadow colour (sRGB, so the map is sampled as an sRGB texture), A clay tint (linear).
 *  - `w3`: R the direction of the garden rows under each texel (the plot's rotation modulo a half turn, 0..255 for
 *          0..pi), G the furrow weight (garden under no path). Sampled without filtering, so angles never blend.
 * Borders are kept clean here; the shader roughens them with noise.
 */
import { plotUnbuilt } from '../sim/sites';
import type { Season } from '../sim/calendar';
import type { GameMap, Stream } from '../sim/map';
import type { GameState } from '../sim/state';
import { distanceToPolygon, type Obb } from '../sim/geom';
import { foundLayouts } from '../sim/neighbourLayout';
import { laidSamples } from '../sim/paths';
import { wearCells, wearGrid } from '../sim/wear';
import balance from '../sim/balance.json';
import { dirtyRect, type Feature } from './dirtyRect';
import { densityAt, forestDensity, wildTrees, type DensityGrid } from './forestDensity';
import { greenWorn } from './greenGround';
import { groundFeatures } from './groundFeatures';
import { meadowColor, weightAtDistance } from './groundColor';
import { createKeyedMemo, createScratch, fillRect, treeSignature } from './paintCache';
import { coverage, splatPaths } from './pathSplat';

/** Texels per world unit in the weight maps. */
export const WEIGHT_PX = 8;
/** The meadow colour is smooth, so it is sampled every few texels and interpolated. */
const MEADOW_STEP = 4;

export interface GroundWeights {
  /** Size in texels. */
  width: number;
  height: number;
  w1: Uint8Array;
  w2: Uint8Array;
  w3: Uint8Array;
  /** What was last written, so a sync can redo only what changed. */
  painted?: { season: Season; features: Feature[] };
  /** The world box where the last sync found the land changed (null when it did not), for what stands on the ground to follow. */
  changed?: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export function createGroundWeights(map: Pick<GameMap, 'width' | 'height'>): GroundWeights {
  const width = map.width * WEIGHT_PX;
  const height = map.height * WEIGHT_PX;
  return { width, height, w1: new Uint8Array(width * height * 4), w2: new Uint8Array(width * height * 4), w3: new Uint8Array(width * height * 4) };
}

/** How far past a stream's water edge its bank is bare earth, like the lake's shore. */
const BANK_SOFT = balance.map.streams.look.bankSoft;

const bankMemo = new WeakMap<Stream[], Float32Array>();

/**
 * The shore weight of every texel from the map's streams: 1 in the water, falling off over the bank. Streams do not change after a map is made,
 * so it is built once, texel by texel only around each stream's segments, and kept.
 */
export function streamBanks(streams: Stream[], width: number, height: number): Float32Array {
  let out = bankMemo.get(streams);
  if (out && out.length === width * height) return out;
  out = new Float32Array(width * height);
  for (const s of streams)
    for (let i = 0; i + 1 < s.points.length; i++) {
      const [ax, ay] = s.points[i];
      const [bx, by] = s.points[i + 1];
      const half = Math.max(s.widths[i], s.widths[i + 1]) / 2;
      const r = half + BANK_SOFT;
      const tx0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) * WEIGHT_PX));
      const tx1 = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + r) * WEIGHT_PX));
      const ty0 = Math.max(0, Math.floor((Math.min(ay, by) - r) * WEIGHT_PX));
      const ty1 = Math.min(height - 1, Math.ceil((Math.max(ay, by) + r) * WEIGHT_PX));
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++) {
          const x = (tx + 0.5) / WEIGHT_PX;
          const y = (ty + 0.5) / WEIGHT_PX;
          const t = clamp01(((x - ax) * dx + (y - ay) * dy) / len2);
          const w = (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t) / 2;
          const d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - w;
          const k = weightAtDistance(d, BANK_SOFT);
          if (k > out[ty * width + tx]) out[ty * width + tx] = k;
        }
    }
  bankMemo.set(streams, out);
  return out;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const byte = (v: number) => Math.round(clamp01(v) * 255);

/** How much forest floor a tree density makes: nothing in the open, all of it in the heart of a wood. */
export function forestWeight(density: number): number {
  const t = clamp01((density - 0.2) / 0.5);
  return t * t * (3 - 2 * t);
}

/** The dirt weight of worn ground: nothing under `visibleFrom`, rising smoothly to `dirtMax` at `fullAt`. */
export function wearDirt(wear: number): number {
  const t = clamp01((wear - balance.wear.visibleFrom) / (balance.wear.fullAt - balance.wear.visibleFrom));
  return t * t * (3 - 2 * t) * balance.wear.dirtMax;
}

const pathDistScratch = createScratch();
const pathAlongScratch = createScratch();
const gardenScratch = createScratch();
const rowScratch = createScratch();
const wearScratch = createScratch();
const densityMemo = createKeyedMemo<DensityGrid>();

/** Distance from a point to an oriented box (negative inside, by how far in from the nearest side). */
function obbSignedDistance(o: Obb, x: number, y: number): number {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = x - o.x;
  const dy = y - o.y;
  const lx = Math.abs(dx * c + dy * s) - o.w / 2;
  const ly = Math.abs(-dx * s + dy * c) - o.h / 2;
  return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) + Math.min(Math.max(lx, ly), 0);
}

/** Writes the season's meadow colour (`w2` RGB) for the texels in `box`: the only part of the maps a season changes. */
function paintMeadow({ width: W, w2 }: GroundWeights, season: Season, { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): void {
  // On a coarse lattice anchored at texel 0 so a partial update reads the same lattice as a full one.
  const gx0 = Math.floor(x0 / MEADOW_STEP);
  const gy0 = Math.floor(y0 / MEADOW_STEP);
  const gw = Math.ceil(x1 / MEADOW_STEP) - gx0 + 1;
  const gh = Math.ceil(y1 / MEADOW_STEP) - gy0 + 1;
  const grid = new Float32Array(gw * gh * 3);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++)
      grid.set(meadowColor(((gx0 + i) * MEADOW_STEP + 0.5) / WEIGHT_PX, ((gy0 + j) * MEADOW_STEP + 0.5) / WEIGHT_PX, season), (j * gw + i) * 3);
  for (let ty = y0; ty < y1; ty++)
    for (let tx = x0; tx < x1; tx++) {
      const o = (ty * W + tx) * 4;
      // Bilinear from the coarse lattice.
      const fx = (tx - gx0 * MEADOW_STEP) / MEADOW_STEP;
      const fy = (ty - gy0 * MEADOW_STEP) / MEADOW_STEP;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const ax = fx - ix;
      const ay = fy - iy;
      for (let k = 0; k < 3; k++) {
        const a = grid[(iy * gw + ix) * 3 + k];
        const b = grid[(iy * gw + ix + 1) * 3 + k];
        const c = grid[((iy + 1) * gw + ix) * 3 + k];
        const d = grid[((iy + 1) * gw + ix + 1) * 3 + k];
        w2[o + k] = byte((a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay);
      }
    }
}

/** Writes the weights for the texels inside `rect` (world units; the whole map when omitted). */
export function updateGroundWeights(
  out: GroundWeights,
  s: GameState,
  season: Season,
  rect: { minX: number; minY: number; maxX: number; maxY: number } = { minX: 0, minY: 0, maxX: s.map.width, maxY: s.map.height },
): void {
  const { width: W, height: H, w1, w2, w3 } = out;
  const x0 = Math.max(0, Math.floor(rect.minX * WEIGHT_PX));
  const y0 = Math.max(0, Math.floor(rect.minY * WEIGHT_PX));
  const x1 = Math.min(W, Math.ceil(rect.maxX * WEIGHT_PX));
  const y1 = Math.min(H, Math.ceil(rect.maxY * WEIGHT_PX));
  if (x1 <= x0 || y1 <= y0) return;

  // Distance to the nearest path for the texels in the rect. A texel's centre is the point it samples, so the
  // polylines are shifted by half a texel to suit `splatPaths`, which samples texel corners.
  const half = 0.5 / WEIGHT_PX;
  const pathDist = pathDistScratch.get(W * H);
  const pathAlong = pathAlongScratch.get(W * H);
  const box = { x0, y0, x1, y1 };
  fillRect(pathDist, W, box, Infinity);
  fillRect(pathAlong, W, box, 0);
  // The found neighbouring villages' lanes and gardens are painted as yours are.
  const around = foundLayouts(s).map(({ layout }) => layout);
  const paths = [...s.map.paths, ...around.flatMap((l) => l.lanes)];
  if (paths.length)
    splatPaths(
      {
        polylines: paths.map(laidSamples).filter((line) => line.length > 1).map((line) => line.map(([x, y]): [number, number] => [x - half, y - half])),
        halfWidth: balance.paths.width / 2,
        soft: balance.paths.softEdge,
        px: WEIGHT_PX,
        rect: box,
        width: W,
        height: H,
      },
      { dist: pathDist, along: pathAlong },
    );

  const wild = wildTrees(s.nodes);
  const density = densityMemo.get(`${s.map.width}x${s.map.height}:${treeSignature(wild)}`, () => forestDensity(wild, s.map.width, s.map.height));
  const banks = s.map.streams?.length ? streamBanks(s.map.streams, W, H) : undefined;
  const lake = s.map.regions.find((r) => r.kind === 'pond')?.points;
  const pit = s.map.regions.find((r) => r.kind === 'clay')?.points;
  const reach = 0.6;
  const near = (poly: [number, number][] | undefined) =>
    poly && {
      poly,
      minX: Math.min(...poly.map((p) => p[0])) - reach,
      maxX: Math.max(...poly.map((p) => p[0])) + reach,
      minY: Math.min(...poly.map((p) => p[1])) - reach,
      maxY: Math.max(...poly.map((p) => p[1])) + reach,
    };
  const lakeNear = near(lake);
  const pitNear = near(pit);
  const regionWeight = (r: ReturnType<typeof near>, x: number, y: number) =>
    r && x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY ? weightAtDistance(distanceToPolygon([x, y], r.poly)) : 0;
  // Garden weight per texel, splatted plot by plot over each plot's own texel box (widened by the soft edge), so a
  // texel costs nothing for the plots far from it.
  const GARDEN_EDGE = 0.3;
  const garden = gardenScratch.get(W * H);
  const rowAngle = rowScratch.get(W * H);
  fillRect(garden, W, box, 0);
  fillRect(rowAngle, W, box, 0);
  for (const p of [...s.plots, ...around.flatMap((l) => l.plots)]) {
    if (plotUnbuilt(p)) continue;
    const r = Math.hypot(p.w, p.h) / 2 + GARDEN_EDGE;
    const px0 = Math.max(x0, Math.floor((p.x - r) * WEIGHT_PX));
    const px1 = Math.min(x1, Math.ceil((p.x + r) * WEIGHT_PX));
    const py0 = Math.max(y0, Math.floor((p.y - r) * WEIGHT_PX));
    const py1 = Math.min(y1, Math.ceil((p.y + r) * WEIGHT_PX));
    for (let ty = py0; ty < py1; ty++)
      for (let tx = px0; tx < px1; tx++) {
        const d = obbSignedDistance(p, (tx + 0.5) / WEIGHT_PX, (ty + 0.5) / WEIGHT_PX);
        if (d < GARDEN_EDGE) {
          const i = ty * W + tx;
          const g = weightAtDistance(d, GARDEN_EDGE);
          if (g >= garden[i]) {
            garden[i] = g;
            rowAngle[i] = ((p.rot % Math.PI) + Math.PI) % Math.PI;
          }
        }
      }
  }
  // Foot-path wear: each worn cell spreads over the texels within one cell of its centre (a tent, so neighbours blend
  // smoothly), only for the cells that touch the rect.
  const worn = wearScratch.get(W * H);
  fillRect(worn, W, box, 0);
  const { cell: wc } = wearGrid(s.map);
  const reachTx = Math.ceil(wc * WEIGHT_PX);
  for (const c of wearCells(s)) {
    const tcx = c.x * WEIGHT_PX;
    const tcy = c.y * WEIGHT_PX;
    const tx0 = Math.max(x0, Math.floor(tcx) - reachTx);
    const tx1 = Math.min(x1, Math.ceil(tcx) + reachTx);
    const ty0 = Math.max(y0, Math.floor(tcy) - reachTx);
    const ty1 = Math.min(y1, Math.ceil(tcy) + reachTx);
    for (let ty = ty0; ty < ty1; ty++) {
      const ky = 1 - Math.abs(ty + 0.5 - tcy) / (wc * WEIGHT_PX);
      if (ky <= 0) continue;
      for (let tx = tx0; tx < tx1; tx++) {
        const kx = 1 - Math.abs(tx + 0.5 - tcx) / (wc * WEIGHT_PX);
        if (kx > 0) worn[ty * W + tx] += c.level * kx * ky;
      }
    }
  }
  // The greens near the rect, for the earth they dance on.
  const greens = s.buildings.filter((b) => b.kind === 'green' && b.done);
  const pathHalf = balance.paths.width / 2;
  const pathSoft = balance.paths.softEdge;

  for (let ty = y0; ty < y1; ty++) {
    const y = (ty + 0.5) / WEIGHT_PX;
    for (let tx = x0; tx < x1; tx++) {
      const x = (tx + 0.5) / WEIGHT_PX;
      const i = ty * W + tx;
      const pd = pathDist[i];
      const made = pd < pathHalf + pathSoft ? coverage(pd, pathHalf, pathSoft) : 0;
      // Worn ground is a weaker, softer path: it shows once the wear passes `visibleFrom` and never gets past `dirtMax`.
      let path = Math.max(made, wearDirt(worn[i]));
      for (const b of greens) if (Math.abs(x - b.x) < b.w && Math.abs(y - b.y) < b.h) path = Math.max(path, greenWorn(b, x, y));
      const lakeW = Math.max(regionWeight(lakeNear, x, y), banks ? banks[i] : 0);
      const pitW = lakeW > 0.999 ? 0 : regionWeight(pitNear, x, y);
      const gardenW = garden[i];
      const ground = Math.max(gardenW, lakeW, pitW);
      // A path lies over everything; the tints under it give way.
      const keep = 1 - path;
      const forest = forestWeight(densityAt(density, x, y)) * (1 - ground);
      const o = i * 4;
      w1[o] = byte(Math.max(path, ground));
      w1[o + 1] = byte(forest * keep);
      w1[o + 2] = byte(gardenW * keep);
      w1[o + 3] = byte(lakeW * keep);
      w2[o + 3] = byte(pitW * keep);
      w3[o] = byte(rowAngle[i] / Math.PI);
      w3[o + 1] = byte(gardenW * keep);
    }
  }
  paintMeadow(out, season, box);
}

/**
 * Brings the weights up to date with the state, rewriting only the area around what changed since the last sync
 * (the whole map for a first sync). A new season repaints only the meadow colour, over the whole map. Returns whether anything was
 * written; `out.changed` is where the land itself was repainted.
 *
 * The weights and their textures are sized once for a map: the view is rebuilt for every game (`VillageView` is keyed
 * by the game id), so a state with a map of another size is a bug, and throws rather than mis-indexing the buffers.
 */
export function syncGroundWeights(out: GroundWeights, s: GameState, season: Season): boolean {
  if (out.width !== s.map.width * WEIGHT_PX || out.height !== s.map.height * WEIGHT_PX)
    throw new Error(`ground weights are ${out.width}x${out.height} texels but the map needs another size: rebuild the view for a new map`);
  const features = groundFeatures(s);
  const prev = out.painted;
  const rect = prev ? dirtyRect(prev.features, features) : { minX: 0, minY: 0, maxX: s.map.width, maxY: s.map.height };
  const turned = !!prev && prev.season !== season;
  out.painted = { season, features };
  out.changed = rect;
  if (turned) paintMeadow(out, season, { x0: 0, y0: 0, x1: out.width, y1: out.height });
  if (rect) updateGroundWeights(out, s, season, rect);
  return turned || !!rect;
}

/** The weights at a world point (nearest texel), as 0..1 numbers; the meadow colour is sRGB 0..1. */
export function weightsAt(
  w: GroundWeights,
  x: number,
  y: number,
): { dirt: number; forest: number; garden: number; shore: number; clay: number; furrow: number; rowAngle: number; meadow: [number, number, number] } {
  const tx = Math.min(w.width - 1, Math.max(0, Math.floor(x * WEIGHT_PX)));
  const ty = Math.min(w.height - 1, Math.max(0, Math.floor(y * WEIGHT_PX)));
  const o = (ty * w.width + tx) * 4;
  return {
    dirt: w.w1[o] / 255,
    forest: w.w1[o + 1] / 255,
    garden: w.w1[o + 2] / 255,
    shore: w.w1[o + 3] / 255,
    clay: w.w2[o + 3] / 255,
    furrow: w.w3[o + 1] / 255,
    rowAngle: (w.w3[o] / 255) * Math.PI,
    meadow: [w.w2[o] / 255, w.w2[o + 1] / 255, w.w2[o + 2] / 255],
  };
}
