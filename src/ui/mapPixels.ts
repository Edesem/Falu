import { createRng } from '../sim/rng';
import { GRID_H, GRID_W, RIVERS, TERRAIN, toGrid } from './transylvaniaMap';

/** The retro fantasy-map palette. Nothing outside it (and DASH_SHADES) is ever drawn. */
export const PALETTE = {
  parchment: '#efe2bc',
  parchmentShadow: '#e2d2a4',
  ink: '#6b1a1a',
  lowland: '#5f9a62',
  plain: '#93bf86',
  forest: '#3f7a4a',
  upland: '#e3d18a',
  foothill: '#e0a464',
  mountain: '#b4552f',
  mountainShadow: '#7e2f1c',
  snow: '#f4f1f6',
  snowShade: '#b9b8de',
  river: '#4f78c8',
  red: '#d62a1e',
  redHighlight: '#ff8a6a',
} as const;

/** Slightly darker shades of the plains base colours, for the dash hatching (keyed by terrain class). */
export const DASH_SHADES: Record<1 | 2 | 3, string> = { 1: '#548c57', 2: '#86b179', 3: '#d4c27b' };

export const SCALE = 2;
export const MAP_W = GRID_W * SCALE;
export const MAP_H = GRID_H * SCALE;

export interface MapImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

const BASE: Record<number, string> = {
  1: PALETTE.lowland,
  2: PALETTE.plain,
  3: PALETTE.upland,
  4: PALETTE.foothill,
  5: PALETTE.mountain,
  6: PALETTE.mountain,
};

/** Terrain class at a pixel (0 outside the map or off the image). */
function classAt(x: number, y: number): number {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 0;
  return TERRAIN[Math.floor(y / SCALE) * GRID_W + Math.floor(x / SCALE)];
}

/** Smooth value noise on a coarse random lattice, for clustering the woods. */
function makeNoise(rng: () => number, spacing: number) {
  const nx = Math.ceil(MAP_W / spacing) + 2;
  const ny = Math.ceil(MAP_H / spacing) + 2;
  const lat = Array.from({ length: nx * ny }, () => rng());
  return (x: number, y: number) => {
    const fx = x / spacing, fy = y / spacing;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const v = (i: number, j: number) => lat[(iy + j) * nx + ix + i];
    const top = v(0, 0) * (1 - tx) + v(1, 0) * tx;
    const bot = v(0, 1) * (1 - tx) + v(1, 1) * tx;
    return top * (1 - ty) + bot * ty;
  };
}

/** Renders the Transylvania map as RGBA pixels (288 x 240), deterministic for a seed. */
export function renderMapPixels(seed = 1): MapImage {
  const rng = createRng(seed);
  const data = new Uint8ClampedArray(MAP_W * MAP_H * 4);
  const set = (x: number, y: number, hex: string) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return;
    const [r, g, b] = rgb(hex);
    const o = (y * MAP_W + x) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  };
  /** Paints only on land, so sprites never spill into the parchment margin. */
  const setLand = (x: number, y: number, hex: string) => {
    if (classAt(x, y) > 0) set(x, y, hex);
  };

  // 1. parchment with a sparse speckle
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) set(x, y, rng() < 0.015 ? PALETTE.parchmentShadow : PALETTE.parchment);

  // 2. terrain base colours
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      const c = classAt(x, y);
      if (c > 0) set(x, y, BASE[c]);
    }

  // 3. plains texture: short horizontal dashes on every 4th row, staggered
  for (let y = 0; y < MAP_H; y += 4) {
    const off = (y >> 2) % 2 === 0 ? 0 : 4;
    for (let x0 = off; x0 < MAP_W; x0 += 8) {
      if (rng() < 0.2) continue;
      const c = classAt(x0, y);
      if (c < 1 || c > 3) continue;
      for (let i = 0; i < 3; i++) if (classAt(x0 + i, y) === c) set(x0 + i, y, DASH_SHADES[c as 1 | 2 | 3]);
    }
  }

  // 4. woods: clustered 3x3 tree blobs with a one-pixel trunk
  const noise = makeNoise(rng, 14);
  for (let y = 2; y < MAP_H - 2; y += 4)
    for (let x = 2; x < MAP_W - 2; x += 4) {
      const jx = x + Math.floor(rng() * 3) - 1;
      const jy = y + Math.floor(rng() * 3) - 1;
      const c = classAt(jx, jy);
      const threshold = c === 2 || c === 4 ? 0.55 : c === 3 ? 0.72 : 2;
      if (noise(jx, jy) < threshold || rng() > 0.75) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setLand(jx + dx, jy + dy - 1, PALETTE.forest);
      setLand(jx, jy + 1, PALETTE.mountainShadow);
    }

  // 5. mountains: jittered grid of peak sprites, drawn back to front
  const peaks: { x: number; y: number; high: boolean }[] = [];
  for (let gy = 3; gy < MAP_H; gy += 7)
    for (let gx = 3; gx < MAP_W; gx += 7) {
      const x = gx + Math.floor(rng() * 4) - 1;
      const y = gy + Math.floor(rng() * 4) - 1;
      const c = classAt(x, y);
      if (c >= 5) peaks.push({ x, y, high: c === 6 });
    }
  // High peaks are rare: any high-peak cell without a sprite nearby gets one, so the snow caps always show.
  for (let gy = 0; gy < GRID_H; gy++)
    for (let gx = 0; gx < GRID_W; gx++) {
      if (TERRAIN[gy * GRID_W + gx] !== 6) continue;
      const x = gx * SCALE + 1, y = gy * SCALE + 1;
      if (!peaks.some((p) => p.high && Math.abs(p.x - x) < 5 && Math.abs(p.y - y) < 4)) peaks.push({ x, y, high: true });
    }
  peaks.sort((a, b) => a.y - b.y);
  const HALF = [0, 1, 2, 3, 3];
  for (const p of peaks) {
    const top = p.y - 2;
    HALF.forEach((half, r) => {
      const y = top + r;
      for (let x = p.x - half; x <= p.x + half; x++) {
        const edge = x === p.x - half || x === p.x + half || r === 0 || r === HALF.length - 1;
        const right = x > p.x;
        let colour: string = edge ? PALETTE.ink : right ? PALETTE.mountainShadow : PALETTE.mountain;
        if (!edge && p.high && r <= 2) colour = right ? PALETTE.snowShade : PALETTE.snow;
        setLand(x, y, colour);
      }
    });
  }

  // 6. rivers: Bresenham lines, one pixel wide, clipped to land
  for (const river of RIVERS) {
    const pts = river.map(([lat, lon]) => {
      const [gx, gy] = toGrid(lat, lon);
      return [Math.round(gx * SCALE), Math.round(gy * SCALE)];
    });
    for (let i = 1; i < pts.length; i++) {
      let [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        setLand(x0, y0, PALETTE.river);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
  }

  // 7. coastline outline on land next to parchment, and a drop shadow below and to the right of the land
  const outline: [number, number][] = [];
  const shadow: [number, number][] = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (classAt(x, y) > 0) {
        const open = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MAP_W && ny < MAP_H && classAt(nx, ny) === 0;
        if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1)) outline.push([x, y]);
      } else if (classAt(x - 1, y) > 0 || classAt(x, y - 1) > 0 || classAt(x - 1, y - 1) > 0) shadow.push([x, y]);
    }
  for (const [x, y] of shadow) set(x, y, PALETTE.parchmentShadow);
  for (const [x, y] of outline) set(x, y, PALETTE.ink);

  // 8. compass rose, bottom right
  drawCompass(set, MAP_W - 4 - 21, MAP_H - 4 - 21);

  return { width: MAP_W, height: MAP_H, data };
}

/** A 21 x 21 pixel compass rose: four pointed arms (the right/lower half of each in shadow) around a small ring. */
function drawCompass(set: (x: number, y: number, hex: string) => void, ox: number, oy: number) {
  const c = 10;
  const put = (dx: number, dy: number, hex: string) => set(ox + c + dx, oy + c + dy, hex);
  for (let t = 0; t < 4; t++)
    for (let d = 4; d <= 10; d++) {
      const w = Math.floor((10 - d) / 2);
      for (let s = -w; s <= w; s++) {
        const shade = s > 0 ? PALETTE.parchmentShadow : PALETTE.ink;
        const edge = Math.abs(s) === w;
        const col = edge ? PALETTE.ink : shade;
        if (t === 0) put(s, -d, col);
        else if (t === 1) put(d, s, col);
        else if (t === 2) put(s, d, col);
        else put(-d, s, col);
      }
    }
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (Math.round(Math.hypot(x, y)) === 3) put(x, y, PALETTE.ink);
  for (const k of [4, 5]) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(sx * k, sy * k, PALETTE.ink);
}
