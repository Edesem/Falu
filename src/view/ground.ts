import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { distanceToPolygon } from '../sim/geom';
import { hillColor, meadowColor, mix, rgb, weightAtDistance, type RGB } from './groundColor';
import { dirtyTileBox } from './dirtyBox';
import { fbm, hash2, noise2 } from './noise';
import { pathKey, pathTileKeys } from './pathKeys';
import { coverage, splatPaths } from './pathSplat';
import { pathSamples } from '../sim/paths';
import balance from '../sim/balance.json';

/** Pixels per map tile in the painted ground texture. */
const PX = 40;

interface NoiseCache {
  W: number;
  H: number;
  /** Domain-warped coordinates: tile borders wander instead of running straight. */
  wu: Float32Array;
  wv: Float32Array;
  /** Fine clumps of grass and soil, a few per tile. */
  clump: Float32Array;
  /** Per-pixel grain. */
  fine: Float32Array;
  /** Medium detail for ruts, rows and litter. */
  mid: Float32Array;
  crack: Uint8Array;
}
let cache: NoiseCache | null = null;
/** What each canvas was last painted with, so a repaint can redo only what changed. */
const painted = new WeakMap<HTMLCanvasElement, { season: Season; keys: string[] }>();
const meadowCache = new Map<string, Float32Array>();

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

type Kind = 'meadow' | 'forest' | 'pond' | 'clay' | 'plot';

function tileKind(s: GameState, x: number, y: number): Kind | undefined {
  if (x < 0 || y < 0 || x >= s.map.width || y >= s.map.height) return undefined;
  const t = s.map.tiles[y * s.map.width + x];
  if (t.plotId !== undefined) return 'plot';
  return t.terrain;
}

/** A key that changes whenever the painted ground would look different. */
export function groundSignature(s: GameState, season: Season): string {
  let k = season;
  for (const t of s.map.tiles) k += t.plotId !== undefined ? 'p' : '.';
  for (const path of s.map.paths) k += `|${path.id}:${pathKey(path.points)}`;
  return k;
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
  // Per tile: which way garden rows run (0 none, 1 along x, 2 along y), behind the house at the plot's front.
  const rows = new Uint8Array(width * height);
  for (const p of s.plots) {
    const alongY = Math.abs(Math.cos(p.rot)) > Math.abs(Math.sin(p.rot));
    const reach = Math.hypot(p.w, p.h) / 2;
    for (let ty = Math.max(0, Math.floor(p.y - reach)); ty <= Math.min(height - 1, Math.floor(p.y + reach)); ty++)
      for (let tx = Math.max(0, Math.floor(p.x - reach)); tx <= Math.min(width - 1, Math.floor(p.x + reach)); tx++) {
        const dx = tx + 0.5 - p.x;
        const dy = ty + 0.5 - p.y;
        // Along the depth axis, from the front edge: the front unit is the house's, the rest is garden.
        const depth = -dx * Math.sin(p.rot) + dy * Math.cos(p.rot) + p.h / 2;
        const across = dx * Math.cos(p.rot) + dy * Math.sin(p.rot);
        if (depth >= 1 && depth <= p.h && Math.abs(across) <= p.w / 2) rows[ty * width + tx] = alongY ? 2 : 1;
      }
  }
  const kinds: Kind[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = tileKind(s, x, y)!;
      // The lake and the clay pit are shaded from their polygons below, not from tiles.
      kinds.push(k === 'pond' || k === 'clay' ? 'meadow' : k);
    }
  // Repaint only the tiles that changed since this canvas was last painted; paths reach into the tiles beside them.
  const near = pathTileKeys(s.map);
  const keys = kinds.map((k, i) => k + rows[i] + near[i]);
  const prev = painted.get(canvas);
  const box = prev?.season === season && canvas.width === W && canvas.height === H ? dirtyTileBox(prev.keys, keys, width, height) : { x0: 0, y0: 0, x1: width, y1: height };
  painted.set(canvas, { season, keys });
  if (!box) return;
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
  // The box is a tile wider all round, so the grass blades drawn at its edge know about the paths too.
  const pathDist = new Float32Array(W * H).fill(Infinity);
  const pathAlong = new Float32Array(W * H);
  if (s.map.paths.length)
    splatPaths(
      {
        polylines: s.map.paths.map(pathSamples),
        halfWidth: pathHalf,
        soft: pathSoft,
        px: PX,
        rect: { x0: pX0 - PX, y0: pY0 - PX, x1: pX0 + bw + PX, y1: pY0 + bh + PX },
        width: W,
        height: H,
      },
      { dist: pathDist, along: pathAlong },
    );
  const kindAt = (u: number, v: number, fallback: Kind): Kind => {
    const x = Math.floor(u);
    const y = Math.floor(v);
    return x >= 0 && y >= 0 && x < width && y < height ? kinds[y * width + x] : fallback;
  };
  // The lake and clay pit polygons, with the box (in tiles) within which a point can be near them.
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
      const u = px / PX;
      const v = py / PX;
      const tx = Math.floor(u);
      const ty = Math.floor(v);
      const exact = kinds[ty * width + tx];
      // Gardens wander less than meadow and forest, but are not straight squares either.
      let kind = kindAt(nc.wu[i], nc.wv[i], exact);
      if (exact === 'plot' || kind === 'plot')
        kind = kindAt(u + (nc.wu[i] - u) * 0.35, v + (nc.wv[i] - v) * 0.35, exact);
      // How far into the lake or the clay pit this (noise-warped) point is; open ground only.
      let lakeW = 0;
      let pitW = 0;
      if (kind === 'meadow' || kind === 'forest') {
        lakeW = weightIn(lake, nc.wu[i], nc.wv[i]);
        if (lakeW === 0) pitW = weightIn(pit, nc.wu[i], nc.wv[i]);
        if (lakeW >= 0.999) kind = 'pond';
        else if (pitW >= 0.999) kind = 'clay';
      }
      const fine = nc.fine[i];
      const clump = nc.clump[i];
      const mid = nc.mid[i];
      const o3 = i * 3;
      if (kind === 'meadow') {
        // Clumps of taller, darker grass and lighter bare spots a few to a tile.
        const k = 1 + (clump - 0.5) * 0.3 + (mid - 0.5) * 0.08;
        r = meadow[o3] * k;
        g = meadow[o3 + 1] * k;
        bl = meadow[o3 + 2] * k;
      } else if (kind === 'forest') {
        [r, g, bl] = forest;
        toward(litter, clamp01((clump - 0.45) * 2.5) * 0.6);
        if (mid > 0.75) toward(DARK_FOREST, 0.25);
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
        const row = rows[ty * width + tx];
        if (!winter && row) {
          const along = row === 2 ? u : v;
          const wave = Math.sin((along + (mid - 0.5) * 0.05) * Math.PI * 9);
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

  // Overlays are clipped to the repainted area; neighbouring tiles' blades and shade reach into it too.
  ctx.save();
  ctx.beginPath();
  ctx.rect(pX0, pY0, bw, bh);
  ctx.clip();
  const ox0 = Math.max(0, box.x0 - 1);
  const oy0 = Math.max(0, box.y0 - 1);
  const ox1 = Math.min(width, box.x1 + 1);
  const oy1 = Math.min(height, box.y1 + 1);

  // Blades of grass and wildflowers on the meadow. Strokes and dots are gathered into one
  // path per colour and drawn once each: tens of thousands of separate draws are slow.
  // As many light blades as dark ones, so the meadow keeps the same average colour as the hills.
  const blades = winter ? [] : ['rgba(46,78,24,0.3)', 'rgba(190,205,120,0.3)', 'rgba(170,190,95,0.28)', 'rgba(40,66,20,0.28)'];
  const bladePaths = blades.map(() => new Path2D());
  const flowerPaths = look.flowers.map(() => new Path2D());
  for (let y = oy0; y < oy1; y++)
    for (let x = ox0; x < ox1; x++) {
      const k = tileKind(s, x, y);
      if (k !== 'meadow' && k !== 'forest') continue;
      // Seeded per tile, so a partial repaint draws exactly what a full one would.
      let seed = 1;
      const n = k === 'meadow' ? 70 : 25;
      for (let j = 0; j < n; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        const pick = hash2(x, y, seed++);
        if (!blades.length || pathDist[Math.min(H - 1, Math.floor(fy)) * W + Math.min(W - 1, Math.floor(fx))] < pathHalf) continue;
        const path = bladePaths[Math.floor(pick * blades.length)];
        const lean = (noise2(fx * 0.02, fy * 0.02, 81) - 0.5) * 3;
        path.moveTo(fx, fy);
        path.lineTo(fx + lean, fy - 2 - pick * 3);
      }
      if (k !== 'meadow' || !look.flowers.length) continue;
      // Flowers grow in drifts, not evenly.
      const drift = fbm(x * 0.35, y * 0.35, 2, 91);
      const count = Math.floor(Math.max(0, drift - 0.42) * 30);
      for (let j = 0; j < count; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        const path = flowerPaths[Math.floor(hash2(x, y, seed++) * look.flowers.length)];
        const rad = 0.7 + hash2(x, y, seed++) * 0.6;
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

  // Dappled shade under the forest canopy.
  ctx.fillStyle = winter ? 'rgba(120,140,160,0.10)' : 'rgba(20,35,10,0.16)';
  for (let y = oy0; y < oy1; y++)
    for (let x = ox0; x < ox1; x++)
      if (tileKind(s, x, y) === 'forest')
        for (let j = 0; j < 3; j++) {
          ctx.beginPath();
          ctx.arc((x + hash2(x, y, 300 + j)) * PX, (y + hash2(y, x, 300 + j)) * PX, PX * (0.25 + hash2(x, y, 310 + j) * 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
  ctx.restore();
}

/** Value noise that repeats every `period` units, for seamless tiling textures. */
function tileNoise(x: number, y: number, period: number, seed: number): number {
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
        const n = (tileNoise((x / S) * 8, (y / S) * 8, 8, 5) + tileNoise((x / S) * 16, (y / S) * 16, 16, 6)) / 2;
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
      // Keep blades off the border so the tile has no seam.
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

/** The hills ringing the village, as high as the map's seed made them, and the far Carpathian ridges. */
export function buildSurroundings(map: GameMap): {
  hills: THREE.Mesh;
  mountains: THREE.Mesh;
  recolor: (season: Season) => void;
} {
  const { width, height } = map;
  const pad = 60;
  const geo = new THREE.PlaneGeometry(width + pad * 2, height + pad * 2, 300, 280);
  geo.rotateX(-Math.PI / 2);
  geo.translate(width / 2, 0, height / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Inside the map the playable ground covers it: keep it just underneath.
    const inside = x > 0 && z > 0 && x < width && z < height;
    pos.setY(i, terrainHeight(map, x, z) - (inside ? 0.05 : 0));
    // World-space UVs: the grain texture repeats every two units.
    uv.setXY(i, pos.getX(i) / 2, pos.getZ(i) / 2);
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const detail = grainTexture();
  const hills = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detail.texture }));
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
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = hillColor(pos.getX(i), pos.getZ(i), pos.getY(i), season, width, height);
      // Divide out the grain's average so the hills keep the meadow's colour on average.
      c.setRGB(r, g, b, THREE.SRGBColorSpace).multiplyScalar(1 / detail.mean);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.attributes.color.needsUpdate = true;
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
  return { hills, mountains, recolor };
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
