import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { aabbOfObb, distanceToPolygon, pointInObb } from '../sim/geom';
import { hillColor, meadowColor, mix, rgb, weightAtDistance, type RGB } from './groundColor';
import { dirtyRect, type Feature } from './dirtyRect';
import { densityAt, forestDensity } from './forestDensity';
import { buildHillGeometry } from './hillMesh';
import { groundFeatures } from './groundFeatures';
import { fbm, hash2, noise2 } from './noise';
import { freeze } from './staticMatrix';
import { createKeyedMemo, createScratch, fillRect, treeSignature } from './paintCache';
import { coverage, splatPaths } from './pathSplat';
import { pathSamples } from '../sim/paths';
import balance from '../sim/balance.json';

/** Pixels per world unit in the painted ground texture. */
const PX = 40;

interface NoiseCache {
  W: number;
  H: number;
  /** Domain-warped coordinates, so the borders between kinds of ground wander instead of running straight. */
  wu: Float32Array;
  wv: Float32Array;
  /** Fine clumps of grass and soil, a few per unit. */
  clump: Float32Array;
  /** Per-pixel grain. */
  fine: Float32Array;
  /** Medium detail for ruts, rows and litter. */
  mid: Float32Array;
  crack: Uint8Array;
}
let cache: NoiseCache | null = null;
/** What each canvas was last painted with, so a repaint can redo only what changed. */
const painted = new WeakMap<HTMLCanvasElement, { season: Season; features: Feature[] }>();
const meadowCache = new Map<string, Float32Array>();
/** Buffers and grids reused between repaints, so a repaint allocates no full-canvas arrays and rebuilds the forest only when trees change. */
const pathDistScratch = createScratch();
const pathAlongScratch = createScratch();
const densityMemo = createKeyedMemo<ReturnType<typeof forestDensity>>();

/** Noise fields that never change for a map size, computed once. */
function noiseFor(W: number, H: number): NoiseCache {
  if (cache && cache.W === W && cache.H === H) return cache;
  const N = W * H;
  const c: NoiseCache = {
    W, H,
    wu: new Float32Array(N), wv: new Float32Array(N), clump: new Float32Array(N),
    fine: new Float32Array(N), mid: new Float32Array(N), crack: new Uint8Array(N),
  };
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const u = px / PX;
      const v = py / PX;
      // Two octaves of warp: broad wobble plus a ragged fringe.
      c.wu[i] = u + (noise2(u * 1.6, v * 1.6, 3) - 0.5) * 0.42 + (noise2(u * 7, v * 7, 13) - 0.5) * 0.16;
      c.wv[i] = v + (noise2(u * 1.6, v * 1.6, 9) - 0.5) * 0.42 + (noise2(u * 7, v * 7, 19) - 0.5) * 0.16;
      c.clump[i] = fbm(u * 5, v * 5, 3, 61);
      c.mid[i] = noise2(u * 14, v * 14, 62);
      c.fine[i] = hash2(px, py, 5);
      const cr = Math.abs(noise2(u * 5, v * 5, 4) - 0.5);
      const cr2 = Math.abs(noise2(u * 11, v * 11, 14) - 0.5);
      c.crack[i] = cr < 0.02 || cr2 < 0.012 ? 1 : 0;
    }
  cache = c;
  return c;
}

/** The meadow colour of every pixel for a season (it never changes within a season). */
function meadowFor(W: number, H: number, season: Season): Float32Array {
  const key = `${W}x${H}${season}`;
  let m = meadowCache.get(key);
  if (m) return m;
  // Only the current season is kept: each entry is several megabytes.
  meadowCache.clear();
  m = new Float32Array(W * H * 3);
  // Sample every 4 pixels and interpolate: the field is smooth at that scale.
  const S = 4;
  const gw = Math.ceil(W / S) + 1;
  const gh = Math.ceil(H / S) + 1;
  const grid = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      const c = meadowColor((gx * S) / PX, (gy * S) / PX, season);
      grid.set(c, (gy * gw + gx) * 3);
    }
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const gx = px / S;
      const gy = py / S;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      const o = (py * W + px) * 3;
      for (let k = 0; k < 3; k++) {
        const a = grid[(y0 * gw + x0) * 3 + k];
        const b = grid[(y0 * gw + x0 + 1) * 3 + k];
        const cc = grid[((y0 + 1) * gw + x0) * 3 + k];
        const d = grid[((y0 + 1) * gw + x0 + 1) * 3 + k];
        m[o + k] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy;
      }
    }
  meadowCache.set(key, m);
  return m;
}

export { LOOKS, type SeasonLook } from './looks';
import { LOOKS } from './looks';

type Kind = 'ground' | 'pond' | 'clay' | 'plot';

export { groundSignature } from './groundFeatures';

/** How much forest floor a tree density makes: nothing in the open, all of it in the heart of a wood. */
function forestWeight(density: number): number {
  const t = Math.min(1, Math.max(0, (density - 0.2) / 0.5));
  return t * t * (3 - 2 * t);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Paints the whole map (terrain, paths, gardens) into a canvas used as the ground texture. */
export function paintGround(canvas: HTMLCanvasElement, s: GameState, season: Season): void {
  const { width, height } = s.map;
  const W = width * PX;
  const H = height * PX;
  const look = LOOKS[season];
  const winter = season === 'winter';
  const forest = rgb(look.forestFloor);
  const litter = rgb(winter ? '#cfd8de' : season === 'autumn' ? '#9a6a34' : '#4a5a30');
  const shore = rgb(look.shore);
  const clay = rgb(look.clay);
  const street = rgb(look.street);
  const pathHalf = balance.paths.width / 2;
  const pathSoft = balance.paths.softEdge;
  const streetDark = mix(street, [0.36, 0.3, 0.24], 0.45);
  const pebble = rgb(winter ? '#d8d6d2' : '#cfc6b4');
  const garden = rgb(look.garden);
  const soil = rgb(winter ? '#e8eef2' : '#6e5236');
  const nc = noiseFor(W, H);
  const meadow = meadowFor(W, H, season);
  // Repaint only what changed since this canvas was last painted: the union of the changed features' boxes (see `dirtyRect`),
  // snapped out to whole units. The first paint, a new season or a new size repaints everything.
  const features = groundFeatures(s);
  const prev = painted.get(canvas);
  const fresh = !prev || prev.season !== season || canvas.width !== W || canvas.height !== H;
  const rect = fresh ? { minX: 0, minY: 0, maxX: width, maxY: height } : dirtyRect(prev.features, features);
  painted.set(canvas, { season, features });
  if (!rect) return;
  const box = {
    x0: Math.max(0, Math.floor(rect.minX)),
    y0: Math.max(0, Math.floor(rect.minY)),
    x1: Math.min(width, Math.ceil(rect.maxX)),
    y1: Math.min(height, Math.ceil(rect.maxY)),
  };
  if (box.x1 <= box.x0 || box.y1 <= box.y0) return;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pX0 = box.x0 * PX;
  const pY0 = box.y0 * PX;
  const bw = (box.x1 - box.x0) * PX;
  const bh = (box.y1 - box.y0) * PX;
  // How far every pixel lies from the nearest path, and how far along that path: the ground is painted from these.
  // The box is a unit wider all round, so the grass blades drawn at its edge know about the paths too.
  // The buffers are reused, so only the repainted box (and its margin) is reset: nothing else is read this paint.
  const pathDist = pathDistScratch.get(W * H);
  const pathAlong = pathAlongScratch.get(W * H);
  const splatRect = { x0: pX0 - PX, y0: pY0 - PX, x1: pX0 + bw + PX, y1: pY0 + bh + PX };
  fillRect(pathDist, W, splatRect, Infinity);
  fillRect(pathAlong, W, splatRect, 0);
  if (s.map.paths.length)
    splatPaths(
      {
        polylines: s.map.paths.map(pathSamples),
        halfWidth: pathHalf,
        soft: pathSoft,
        px: PX,
        rect: splatRect,
        width: W,
        height: H,
      },
      { dist: pathDist, along: pathAlong },
    );
  // Where trees stand thick: the forest floor, litter and shade follow this, not a grid. Rebuilt only when the trees change.
  const density = densityMemo.get(`${width}x${height}:${treeSignature(s.nodes)}`, () =>
    forestDensity(
      s.nodes.filter((n) => n.kind === 'tree'),
      width,
      height,
    ),
  );
  // Which pixels are a house plot's garden (1 plain, 2 with rows) and how far across the plot each lies, from the plot boxes.
  // The border wanders a little with the noise, less than meadow and forest do.
  const gardenKind = new Uint8Array(bw * bh);
  const gardenAcross = new Float32Array(bw * bh);
  for (const p of s.plots) {
    const bb = aabbOfObb(p);
    const cos = Math.cos(p.rot);
    const sin = Math.sin(p.rot);
    for (let py = Math.max(pY0, Math.floor((bb.minY - 0.4) * PX)); py < Math.min(pY0 + bh, Math.ceil((bb.maxY + 0.4) * PX)); py++)
      for (let px = Math.max(pX0, Math.floor((bb.minX - 0.4) * PX)); px < Math.min(pX0 + bw, Math.ceil((bb.maxX + 0.4) * PX)); px++) {
        const i = py * W + px;
        const dx = px / PX + (nc.wu[i] - px / PX) * 0.35 - p.x;
        const dy = py / PX + (nc.wv[i] - py / PX) * 0.35 - p.y;
        // Along the depth axis, from the front edge: the front unit is the house's, the rest is garden.
        const depth = -dx * sin + dy * cos + p.h / 2;
        const across = dx * cos + dy * sin;
        if (depth < 0 || depth > p.h || Math.abs(across) > p.w / 2) continue;
        const k = (py - pY0) * bw + (px - pX0);
        gardenKind[k] = depth >= 1 ? 2 : 1;
        gardenAcross[k] = across;
      }
  }
  // The lake and clay pit polygons, with the box within which a point can be near them.
  // The signed distance to each is sampled once on a fine grid over its bounding box, then read back bilinearly per pixel.
  const STEP = 1 / 8;
  const regionOf = (kind: 'pond' | 'clay') => {
    const poly = s.map.regions.find((r) => r.kind === kind)?.points;
    if (!poly) return undefined;
    const x0 = Math.min(...poly.map((p) => p[0])) - 0.6;
    const y0 = Math.min(...poly.map((p) => p[1])) - 0.6;
    const nx = Math.ceil((Math.max(...poly.map((p) => p[0])) + 0.6 - x0) / STEP) + 1;
    const ny = Math.ceil((Math.max(...poly.map((p) => p[1])) + 0.6 - y0) / STEP) + 1;
    const dist = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) dist[j * nx + k] = distanceToPolygon([x0 + k * STEP, y0 + j * STEP], poly);
    return { x0, y0, nx, ny, dist };
  };
  const lake = regionOf('pond');
  const pit = regionOf('clay');
  const weightIn = (reg: ReturnType<typeof regionOf>, x: number, y: number) => {
    if (!reg) return 0;
    const gx = (x - reg.x0) / STEP;
    const gy = (y - reg.y0) / STEP;
    if (gx < 0 || gy < 0 || gx >= reg.nx - 1 || gy >= reg.ny - 1) return 0;
    const k = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - k;
    const fy = gy - j;
    const o = j * reg.nx + k;
    const d = (reg.dist[o] * (1 - fx) + reg.dist[o + 1] * fx) * (1 - fy) + (reg.dist[o + reg.nx] * (1 - fx) + reg.dist[o + reg.nx + 1] * fx) * fy;
    return weightAtDistance(d);
  };
  const img = ctx.createImageData(bw, bh);
  const d = img.data;
  // The hot loop works on three scalars, never allocating, so a repaint stays quick.
  let r = 0;
  let g = 0;
  let bl = 0;
  const toward = (c: RGB, t: number) => {
    r += (c[0] - r) * t;
    g += (c[1] - g) * t;
    bl += (c[2] - bl) * t;
  };
  const towardMeadow = (o: number, k: number, t: number) => {
    r += (meadow[o] * k - r) * t;
    g += (meadow[o + 1] * k - g) * t;
    bl += (meadow[o + 2] * k - bl) * t;
  };
  const DIRT: RGB = [0.32, 0.3, 0.28];
  const DARK_FOREST: RGB = [0.2, 0.22, 0.12];
  const MUD: RGB = [0.35, 0.32, 0.22];
  const CLAY_DARK: RGB = [0.55, 0.38, 0.24];
  const SOIL_DARK: RGB = [0.3, 0.22, 0.15];
  for (let py = pY0; py < pY0 + bh; py++) {
    for (let px = pX0; px < pX0 + bw; px++) {
      const i = py * W + px;
      const plotCell = gardenKind[(py - pY0) * bw + (px - pX0)];
      let kind: Kind = plotCell ? 'plot' : 'ground';
      // How far into the lake or the clay pit this (noise-warped) point is; open ground only.
      let lakeW = 0;
      let pitW = 0;
      let wood = 0;
      if (kind === 'ground') {
        lakeW = weightIn(lake, nc.wu[i], nc.wv[i]);
        if (lakeW === 0) pitW = weightIn(pit, nc.wu[i], nc.wv[i]);
        if (lakeW >= 0.999) kind = 'pond';
        else if (pitW >= 0.999) kind = 'clay';
        else wood = forestWeight(densityAt(density, nc.wu[i], nc.wv[i]));
      }
      const fine = nc.fine[i];
      const clump = nc.clump[i];
      const mid = nc.mid[i];
      const o3 = i * 3;
      if (kind === 'ground') {
        // Clumps of taller, darker grass and lighter bare spots a few to a unit.
        const k = 1 + (clump - 0.5) * 0.3 + (mid - 0.5) * 0.08;
        r = meadow[o3] * k;
        g = meadow[o3 + 1] * k;
        bl = meadow[o3 + 2] * k;
        if (wood > 0.002) {
          // Under the trees the meadow gives way to forest floor and litter, as far as the trees stand thick.
          const r0 = r;
          const g0 = g;
          const b0 = bl;
          [r, g, bl] = forest;
          toward(litter, clamp01((clump - 0.45) * 2.5) * 0.6);
          if (mid > 0.75) toward(DARK_FOREST, 0.25);
          r = r0 + (r - r0) * wood;
          g = g0 + (g - g0) * wood;
          bl = b0 + (bl - b0) * wood;
        }
      } else if (kind === 'pond') {
        [r, g, bl] = shore;
        toward(MUD, clamp01((mid - 0.5) * 2) * 0.4);
      } else if (kind === 'clay') {
        [r, g, bl] = clay;
        toward(CLAY_DARK, clamp01((clump - 0.4) * 2) * 0.5);
        if (nc.crack[i]) {
          r *= 0.75;
          g *= 0.73;
          bl *= 0.72;
        }
      } else {
        // Kitchen gardens: dark soil in rows with greens on the ridges.
        if (!winter && plotCell === 2) {
          // Rows run away from the path, so the furrows are spaced across the plot.
          const wave = Math.sin((gardenAcross[(py - pY0) * bw + (px - pX0)] + (mid - 0.5) * 0.05) * Math.PI * 9);
          [r, g, bl] = soil;
          if (wave > 0.25) toward(garden, clamp01(clump * 1.3) * (0.6 + fine * 0.4));
          else toward(SOIL_DARK, 0.3);
        } else {
          [r, g, bl] = garden;
          toward(soil, 0.35);
          toward(soil, clamp01(clump - 0.3));
        }
      }
      // A path: packed earth with two wobbling wheel ruts, a grassy hump between them, pebbles and puddle stains,
      // fading out through a soft, noise-broken edge over whatever lies beneath.
      const pd = pathDist[i];
      const cov = pd < pathHalf + pathSoft ? coverage(pd, pathHalf, pathSoft, mid) : 0;
      if (cov > 0.002) {
        const r0 = r;
        const g0 = g;
        const b0 = bl;
        const across = pd / (pathHalf * 2);
        const along = pathAlong[i];
        // 0.5 on the centre line, 1 at the edge of the path: both ruts fold onto the one at 0.67.
        const a = 0.5 + across + (noise2(along * 2.2, 0.5, 71) - 0.5) * 0.08;
        const rut = Math.exp(-((a - 0.67) ** 2) / 0.0025);
        [r, g, bl] = street;
        toward(streetDark, clamp01((clump - 0.5) * 1.6) * 0.35 + rut * (winter ? 0.2 : 0.4));
        if (!winter) {
          const hump = Math.exp(-((a - 0.5) ** 2) / 0.004) * clamp01((noise2(along * 3, 1, 72) - 0.35) * 2.5);
          towardMeadow(o3, 1, hump * 0.7);
          const edge = 1 - a;
          if (edge < 0.14) towardMeadow(o3, 0.95, clamp01((0.14 - edge) / 0.14) * (0.3 + mid * 0.6));
          if (clump > 0.68) toward(DIRT, (clump - 0.68) * 2.2);
        }
        if (mid > 0.82 && fine > 0.55) toward(pebble, 0.6);
        r = r0 + (r - r0) * cov;
        g = g0 + (g - g0) * cov;
        bl = b0 + (bl - b0) * cov;
      }
      // The soft shore and clay rim, over whatever lies there.
      if (lakeW > 0 && kind !== 'pond') {
        toward(shore, lakeW);
        toward(MUD, clamp01((mid - 0.5) * 2) * 0.4 * lakeW);
      } else if (pitW > 0 && kind !== 'clay') {
        toward(clay, pitW);
        toward(CLAY_DARK, clamp01((clump - 0.4) * 2) * 0.5 * pitW);
      }
      const shade = 255 * (1 + (fine - 0.5) * (winter ? 0.04 : 0.1));
      const o = ((py - pY0) * bw + (px - pX0)) * 4;
      d[o] = Math.min(255, r * shade);
      d[o + 1] = Math.min(255, g * shade);
      d[o + 2] = Math.min(255, bl * shade);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, pX0, pY0);

  // Overlays are clipped to the repainted area; blades and shade from the units beside it reach into it too.
  ctx.save();
  ctx.beginPath();
  ctx.rect(pX0, pY0, bw, bh);
  ctx.clip();
  const ox0 = Math.max(0, box.x0 - 1);
  const oy0 = Math.max(0, box.y0 - 1);
  const ox1 = Math.min(width, box.x1 + 1);
  const oy1 = Math.min(height, box.y1 + 1);
  const inPlot = (x: number, y: number) => s.plots.some((p) => pointInObb([x, y], p));
  const inWater = (x: number, y: number) => weightIn(lake, x, y) > 0.5 || weightIn(pit, x, y) > 0.5;

  // Blades of grass and wildflowers on the meadow, fewer under the trees. Strokes and dots are gathered into one
  // path per colour and drawn once each: tens of thousands of separate draws are slow.
  // As many light blades as dark ones, so the meadow keeps the same average colour as the hills.
  // Every blade is placed from a seed of its own 1-unit sampling cell, whatever is repainted, so a partial repaint
  // draws exactly what a full one would.
  const blades = winter ? [] : ['rgba(46,78,24,0.3)', 'rgba(190,205,120,0.3)', 'rgba(170,190,95,0.28)', 'rgba(40,66,20,0.28)'];
  const bladePaths = blades.map(() => new Path2D());
  const flowerPaths = look.flowers.map(() => new Path2D());
  for (let y = oy0; y < oy1; y++)
    for (let x = ox0; x < ox1; x++) {
      let seed = 1;
      for (let j = 0; j < 70; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        const pick = hash2(x, y, seed++);
        const thin = hash2(x, y, seed++);
        if (!blades.length || pathDist[Math.min(H - 1, Math.floor(fy)) * W + Math.min(W - 1, Math.floor(fx))] < pathHalf) continue;
        const wx = fx / PX;
        const wy = fy / PX;
        // The forest floor keeps about a third of the meadow's blades.
        if (thin < forestWeight(densityAt(density, wx, wy)) * 0.64 || inPlot(wx, wy) || inWater(wx, wy)) continue;
        const path = bladePaths[Math.floor(pick * blades.length)];
        const lean = (noise2(fx * 0.02, fy * 0.02, 81) - 0.5) * 3;
        path.moveTo(fx, fy);
        path.lineTo(fx + lean, fy - 2 - pick * 3);
      }
      if (!look.flowers.length) continue;
      // Flowers grow in drifts, not evenly.
      const drift = fbm(x * 0.35, y * 0.35, 2, 91);
      const count = Math.floor(Math.max(0, drift - 0.42) * 30);
      for (let j = 0; j < count; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        const path = flowerPaths[Math.floor(hash2(x, y, seed++) * look.flowers.length)];
        const rad = 0.7 + hash2(x, y, seed++) * 0.6;
        const wx = fx / PX;
        const wy = fy / PX;
        if (densityAt(density, wx, wy) > 0.2 || inPlot(wx, wy) || inWater(wx, wy)) continue;
        path.moveTo(fx + rad, fy);
        path.arc(fx, fy, rad, 0, Math.PI * 2);
      }
    }
  ctx.lineWidth = 0.8;
  blades.forEach((colour, i) => {
    ctx.strokeStyle = colour;
    ctx.stroke(bladePaths[i]);
  });
  look.flowers.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.fill(flowerPaths[i]);
  });

  // Dappled shade under the forest canopy: three spots per sampling cell, kept where the trees stand thick.
  ctx.fillStyle = winter ? 'rgba(120,140,160,0.10)' : 'rgba(20,35,10,0.16)';
  for (let y = oy0; y < oy1; y++)
    for (let x = ox0; x < ox1; x++)
      for (let j = 0; j < 3; j++) {
        const cx = x + hash2(x, y, 300 + j);
        const cy = y + hash2(y, x, 300 + j);
        if (densityAt(density, cx, cy) < 0.45) continue;
        ctx.beginPath();
        ctx.arc(cx * PX, cy * PX, PX * (0.25 + hash2(x, y, 310 + j) * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
  ctx.restore();
}

/** Value noise that repeats every `period` units, for seamless tiling textures. */
function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const sm = (t: number) => t * t * (3 - 2 * t);
  const fx = sm(x - xi);
  const fy = sm(y - yi);
  const h = (a: number, b: number) => hash2(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * A tiling grey grain of grass blades and soil specks, like the painted map's detail, so the
 * hills just past the edge have the same texture as the meadow inside. Returns its mean in linear light.
 */
function grainTexture(): { texture: THREE.CanvasTexture; mean: number } {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  let mean = 1;
  if (ctx) {
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const n = (periodicNoise((x / S) * 8, (y / S) * 8, 8, 5) + periodicNoise((x / S) * 16, (y / S) * 16, 16, 6)) / 2;
        const v = 205 + (n - 0.5) * 50 + (hash2(x, y, 9) - 0.5) * 24;
        const o = (y * S + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 260; i++) {
      const x = hash2(i, 1, 12) * S;
      const y = hash2(i, 2, 12) * S;
      ctx.strokeStyle = i % 2 ? 'rgba(150,150,150,0.5)' : 'rgba(250,250,250,0.5)';
      // Keep blades off the border so the texture has no seam.
      if (x < 4 || y < 8 || x > S - 4) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (hash2(i, 3, 12) - 0.5) * 3, y - 2 - hash2(i, 4, 12) * 3);
      ctx.stroke();
    }
    const data = ctx.getImageData(0, 0, S, S).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += new THREE.Color().setRGB(data[i] / 255, 0, 0, THREE.SRGBColorSpace).r;
    mean = sum / (S * S);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return { texture, mean: mean || 1 };
}

/** Height of the hills' surface: the land, kept just under the playable ground inside the map. */
export function hillHeight(map: GameMap, x: number, z: number): number {
  const inside = x > 0 && z > 0 && x < map.width && z < map.height;
  return terrainHeight(map, x, z) - (inside ? 0.05 : 0);
}

/** The hills ringing the village, as high as the map's seed made them, and the far Carpathian ridges. */
export function buildSurroundings(map: GameMap): {
  hills: THREE.Mesh;
  mountains: THREE.Mesh;
  recolor: (season: Season) => void;
  /** The baked hill colours and the world rectangle they cover. */
  hillColors: { texture: THREE.DataTexture; origin: [number, number]; size: [number, number] };
} {
  const { width, height } = map;
  const pad = 60;
  const { geometry: geo, lattice } = buildHillGeometry(
    (x, z) => hillHeight(map, x, z),
    { minX: -pad, minZ: -pad, maxX: width + pad, maxZ: height + pad },
    { minX: 0, minZ: 0, maxX: width, maxZ: height },
  );
  // The colour lives in a texture with a texel on every lattice point, so a coarse mesh keeps the old detail.
  const texW = lattice.nx + 1;
  const texH = lattice.nz + 1;
  const colorData = new Uint8Array(texW * texH * 4);
  const colorMap = new THREE.DataTexture(colorData, texW, texH, THREE.RGBAFormat, THREE.UnsignedByteType);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.magFilter = THREE.LinearFilter;
  colorMap.minFilter = THREE.LinearMipmapLinearFilter;
  colorMap.generateMipmaps = true;
  colorMap.wrapS = colorMap.wrapT = THREE.ClampToEdgeWrapping;
  const origin: [number, number] = [lattice.x0 - lattice.dx / 2, lattice.z0 - lattice.dz / 2];
  const size: [number, number] = [texW * lattice.dx, texH * lattice.dz];
  const detail = grainTexture();
  const material = new THREE.MeshStandardMaterial({ roughness: 1, map: detail.texture });
  // Divide out the grain's average so the hills keep the meadow's colour on average.
  material.color.setScalar(1 / detail.mean);
  // The baked colours only live in a shader uniform, which a scan of the material's properties does not find.
  material.userData.ownedTextures = [colorMap];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hillColors = { value: colorMap };
    shader.uniforms.hillOrigin = { value: new THREE.Vector2(...origin) };
    shader.uniforms.hillSize = { value: new THREE.Vector2(...size) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHillXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHillXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHillXZ;\nuniform sampler2D hillColors;\nuniform vec2 hillOrigin;\nuniform vec2 hillSize;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture2D(hillColors, (vHillXZ - hillOrigin) / hillSize).rgb;');
  };
  const hills = new THREE.Mesh(geo, material);
  hills.receiveShadow = true;

  // Far ridges: a ring of jagged peaks.
  const ring = new THREE.CylinderGeometry(115, 115, 1, 240, 24, true);
  const rp = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const z = rp.getZ(i);
    const a = Math.atan2(z, x);
    const frac = rp.getY(i) + 0.5;
    const peak = 14 + fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 5, 21) * 40;
    rp.setY(i, -2 + (peak + 2) * frac);
  }
  ring.computeVertexNormals();
  const mcol = new Float32Array(rp.count * 3);
  ring.setAttribute('color', new THREE.BufferAttribute(mcol, 3));
  const mountains = new THREE.Mesh(ring, new THREE.MeshLambertMaterial({ side: THREE.BackSide, vertexColors: true }));
  mountains.position.set(width / 2, 0, height / 2);

  const recolor = (season: Season) => {
    const look = LOOKS[season];
    for (let j = 0; j < texH; j++)
      for (let i = 0; i < texW; i++) {
        const [r, g, b] = hillColor(lattice.x0 + i * lattice.dx, lattice.z0 + j * lattice.dz, lattice.height(i, j), season, width, height);
        const o = (j * texW + i) * 4;
        colorData[o] = Math.round(r * 255);
        colorData[o + 1] = Math.round(g * 255);
        colorData[o + 2] = Math.round(b * 255);
        colorData[o + 3] = 255;
      }
    colorMap.needsUpdate = true;
    const c = new THREE.Color();
    const rock = new THREE.Color(look.mountains);
    const snow = new THREE.Color(season === 'winter' ? '#f4f7fa' : '#e8eef4');
    // Forest clothes the lower slopes, a little bluer with distance; bare rock and snow above.
    const woods = new THREE.Color(season === 'winter' ? '#c9d3dc' : season === 'autumn' ? '#7d7550' : '#5d7a5a').lerp(rock, 0.35);
    const snowLine = season === 'winter' ? 10 : season === 'summer' ? 36 : 28;
    for (let i = 0; i < rp.count; i++) {
      const y = rp.getY(i);
      const a = Math.atan2(rp.getZ(i), rp.getX(i));
      const n = fbm(Math.cos(a) * 9 + 3, Math.sin(a) * 9 + y * 0.15, 3, 41);
      const treeLine = 12 + n * 10;
      c.copy(woods).lerp(rock, Math.min(1, Math.max(0, (y - treeLine) / 6)));
      c.multiplyScalar(0.9 + n * 0.2);
      c.lerp(snow, Math.min(0.9, Math.max(0, (y - snowLine - (n - 0.5) * 8) / 5)));
      mcol[i * 3] = c.r;
      mcol[i * 3 + 1] = c.g;
      mcol[i * 3 + 2] = c.b;
    }
    ring.attributes.color.needsUpdate = true;
  };
  freeze(hills);
  freeze(mountains);
  return { hills, mountains, recolor, hillColors: { texture: colorMap, origin, size } };
}

/** A vertical sky gradient for the scene background. */
export function skyTexture(season: Season): THREE.CanvasTexture {
  const look = LOOKS[season];
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, look.skyTop);
  g.addColorStop(0.75, look.skyHorizon);
  g.addColorStop(1, look.fog);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
