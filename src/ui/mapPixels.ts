import { createRng } from '../sim/rng';
import { GRID_H, GRID_W, RIVERS, TERRAIN, toGrid } from './transylvaniaMap';

/** The retro fantasy-map palette. Nothing outside it is ever drawn. */
export const PALETTE = {
  parchment: '#efe2bc',
  parchmentShadow: '#e2d2a4',
  ink: '#6b1a1a',
  lowland: '#5f9a62',
  lowlandTick: '#4e8a55',
  plain: '#93bf86',
  plainTick: '#7fae76',
  meadow: '#c3cf86',
  forest: '#3f7a4a',
  forestLight: '#62a064',
  forestShade: '#2b5638',
  upland: '#e3d18a',
  foothill: '#dcaa6c',
  mountain: '#a8553a',
  peakLight: '#e0894f',
  mountainShadow: '#7e2f1c',
  snow: '#f4f1f6',
  snowShade: '#b9b8de',
  river: '#4f78c8',
  red: '#d62a1e',
  redHighlight: '#ff8a6a',
} as const;

/** Logical pixels per grid cell. */
export const SCALE = 3;
export const MAP_W = GRID_W * SCALE;
export const MAP_H = GRID_H * SCALE;

export interface MapImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Height of each terrain class, 0..1. */
const CLASS_HEIGHT = [0, 0.1, 0.27, 0.44, 0.6, 0.8, 1];

/** Flat ground bands from low to high, with the height each starts at. Hard edges, hatched where one meets the next. */
const BANDS: { at: number; colour: string }[] = [
  { at: 0, colour: PALETTE.lowland },
  { at: 0.2, colour: PALETTE.plain },
  { at: 0.36, colour: PALETTE.meadow },
  { at: 0.48, colour: PALETTE.upland },
  { at: 0.62, colour: PALETTE.foothill },
  { at: 0.74, colour: PALETTE.mountain },
];

/** Smooth value noise on a coarse random lattice. */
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

/** The hex colour currently at a pixel. */
function data_colour(data: Uint8ClampedArray, x: number, y: number): string {
  const o = (y * MAP_W + x) * 4;
  return '#' + [data[o], data[o + 1], data[o + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Renders the Transylvania map as RGBA pixels (432 x 360), deterministic for a seed. */
export function renderMapPixels(seed = 1): MapImage {
  const rng = createRng(seed);
  const data = new Uint8ClampedArray(MAP_W * MAP_H * 4);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  const set = (x: number, y: number, hex: string) => {
    if (!inside(x, y)) return;
    const [r, g, b] = rgb(hex);
    const o = (y * MAP_W + x) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  };

  const nCoast = makeNoise(rng, 4);
  const nElev = makeNoise(rng, 11);

  // Land mask and height per pixel: the grid is smoothed bilinearly (land cells only for the height), and a little
  // noise roughens the coast without moving it more than a pixel or so.
  const land = new Uint8Array(MAP_W * MAP_H);
  const height = new Float32Array(MAP_W * MAP_H);
  const cellClass = (gx: number, gy: number) => (gx < 0 || gy < 0 || gx >= GRID_W || gy >= GRID_H ? 0 : TERRAIN[gy * GRID_W + gx]);
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      const fx = (x + 0.5) / SCALE - 0.5, fy = (y + 0.5) / SCALE - 0.5;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy;
      let cover = 0, h = 0;
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 2; i++) {
          const c = cellClass(ix + i, iy + j);
          const w = (i ? tx : 1 - tx) * (j ? ty : 1 - ty);
          if (c > 0) { cover += w; h += w * CLASS_HEIGHT[c]; }
        }
      const o = y * MAP_W + x;
      if (cover + (nCoast(x, y) - 0.5) * 0.2 > 0.5) {
        land[o] = 1;
        height[o] = Math.min(1, Math.max(0.02, (cover > 0 ? h / cover : 0.1) + (nElev(x, y) - 0.5) * 0.2));
      }
    }
  const isLand = (x: number, y: number) => inside(x, y) && land[y * MAP_W + x] === 1;
  /** Paints only on land, so crags never spill into the parchment margin. */
  const setLand = (x: number, y: number, hex: string) => {
    if (isLand(x, y)) set(x, y, hex);
  };
  const heightAt = (x: number, y: number) => height[y * MAP_W + x];

  // 1. parchment
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) set(x, y, PALETTE.parchment);

  // 2. ground: flat bands by height; where two bands meet, 2-3 pixels of horizontal dashes of the next band melt one into the other
  const bandOf = (e: number) => {
    let i = BANDS.length - 1;
    while (i > 0 && e < BANDS[i].at) i--;
    return i;
  };
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      const i = bandOf(e);
      let colour = BANDS[i].colour;
      const dash = y % 2 === 0 && (x + (y >> 1) * 2) % 5 < 3;
      if (dash && i < BANDS.length - 1 && BANDS[i + 1].at - e < 0.05) colour = BANDS[i + 1].colour; // the next band reaches down in dashes
      else if (y % 2 === 1 && (x + (y >> 1) * 3) % 6 < 2 && i > 0 && e - BANDS[i].at < 0.03) colour = BANDS[i - 1].colour; // and this one reaches up
      set(x, y, colour);
    }
  // grass ticks scattered through the lowlands and plains
  for (let y = 3; y < MAP_H; y += 5)
    for (let x = 3; x < MAP_W; x += 5) {
      const tx = x + Math.floor(rng() * 4), ty = y + Math.floor(rng() * 3);
      if (rng() > 0.55 || !isLand(tx, ty) || !isLand(tx + 2, ty)) continue;
      const i = bandOf(heightAt(tx, ty));
      const tick = i === 0 ? PALETTE.lowlandTick : i === 1 ? PALETTE.plainTick : null;
      if (!tick || BANDS[i].colour !== data_colour(data, tx, ty)) continue;
      set(tx, ty, tick); set(tx + 1, ty - 1, tick); set(tx + 2, ty, tick);
    }

  // 3. mountains: chains of crags along the crest lines, overlapping into one range over the flat rust base
  const nCragA = makeNoise(rng, 13);
  const nWarp = makeNoise(rng, 5);
  const crestAt = (x: number, y: number) => 1 - Math.abs(2 * nCragA(x + (nWarp(x, y) - 0.5) * 9, y + (nWarp(y, x) - 0.5) * 9) - 1);
  const mountainous = new Uint8Array(MAP_W * MAP_H);
  const peaks: { x: number; y: number; e: number; snowy: boolean }[] = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      if (e < BANDS[BANDS.length - 1].at) continue;
      mountainous[y * MAP_W + x] = 1;
      if (y % 2 || x % 2 || crestAt(x, y) < 0.8 || rng() > 0.9) continue;
      if (peaks.some((p) => Math.abs(p.x - x) < 7 && Math.abs(p.y - y) < 5)) continue;
      peaks.push({ x, y, e, snowy: e + (crestAt(x + 3, y) - 0.5) * 0.3 > 0.9 });
    }
  // High peaks are rare: any high-peak cell without a crag nearby gets one, so the snow caps always show.
  for (let gy = 0; gy < GRID_H; gy++)
    for (let gx = 0; gx < GRID_W; gx++) {
      if (TERRAIN[gy * GRID_W + gx] !== 6) continue;
      const x = gx * SCALE + 1, y = gy * SCALE + 1;
      if (!peaks.some((p) => p.snowy && Math.abs(p.x - x) < 9 && Math.abs(p.y - y) < 7)) peaks.push({ x, y, e: 1, snowy: true });
    }
  peaks.sort((p, q) => p.y - q.y || p.x - q.x);
  // small dark crags at the foot of the ranges, in the foothill band
  for (let gy = 4; gy < MAP_H; gy += 7)
    for (let gx = 4; gx < MAP_W; gx += 8) {
      const x = gx + Math.floor(rng() * 5) - 2, y = gy + Math.floor(rng() * 5) - 2;
      if (rng() < 0.5 || !isLand(x, y) || !isLand(x + 3, y) || !isLand(x - 3, y) || bandOf(heightAt(x, y)) !== 4) continue;
      drawPeak(setLand, rng, x, y, 0.7, false);
    }
  for (const p of peaks) drawPeak(setLand, rng, p.x, p.y, p.e, p.snowy);
  // broken maroon crest lines joining neighbouring crags, so a range reads as one chain
  for (const p of peaks)
    for (const q of peaks) {
      if (q.y < p.y || (q.y === p.y && q.x <= p.x)) continue;
      const dx = q.x - p.x, dy = q.y - p.y;
      if (Math.hypot(dx, dy) > 15) continue;
      const n = Math.max(Math.abs(dx), Math.abs(dy));
      for (let k = 1; k < n; k++) if (k % 4 !== 3) {
        const x = Math.round(p.x + (dx * k) / n), y = Math.round(p.y + (dy * k) / n) - 2;
        if (isLand(x, y)) set(x, y, PALETTE.ink);
      }
    }

  // 4. woods: crown lobes unioned into one mass (scalloped edge), a dark rim, and bright clumps on the lit side
  const wood = new Uint8Array(MAP_W * MAP_H);
  const lobes: { x: number; y: number; r: number }[] = [];
  const nForestBig = makeNoise(rng, 17);
  const nForestFine = makeNoise(rng, 6);
  const nClear = makeNoise(rng, 9);
  for (let gy = 1; gy < MAP_H; gy += 2)
    for (let gx = 1; gx < MAP_W; gx += 2) {
      const x = gx + Math.floor(rng() * 3), y = gy + Math.floor(rng() * 3);
      const roll = rng(), size = rng();
      if (!isLand(x, y)) continue;
      const o = y * MAP_W + x;
      const e = height[o];
      if (e > 0.7 || mountainous[o]) continue;
      const density = nForestBig(x, y) * 0.75 + nForestFine(x, y) * 0.25;
      const limit = e < 0.3 ? 0.7 : e < 0.62 ? 0.62 : 0.67;
      if (density < limit || nClear(x, y) > 0.66 || roll > 0.4 + (density - limit) * 5) continue;
      lobes.push({ x, y, r: 2 + Math.floor(size * 3) });
    }
  for (const l of lobes)
    for (let dy = -l.r; dy <= l.r; dy++)
      for (let dx = -l.r; dx <= l.r; dx++) {
        if (dx * dx + dy * dy > l.r * l.r + 1) continue;
        const x = l.x + dx, y = l.y + dy;
        if (isLand(x, y) && !mountainous[y * MAP_W + x]) wood[y * MAP_W + x] = 1;
      }
  const isWood = (x: number, y: number) => inside(x, y) && wood[y * MAP_W + x] === 1;
  const rim = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isWood(x, y)) continue;
      const edge = !isWood(x - 1, y) || !isWood(x + 1, y) || !isWood(x, y - 1) || !isWood(x, y + 1);
      if (edge || !isWood(x, y + 2)) rim[y * MAP_W + x] = 1;
      const under = !isWood(x, y + 1) || !isWood(x, y + 2);
      set(x, y, edge || under ? PALETTE.forestShade : PALETTE.forest);
    }
  for (const l of lobes) {
    const hr = Math.max(1, Math.floor(l.r / 2));
    for (let dy = -hr; dy <= hr; dy++)
      for (let dx = -hr; dx <= hr; dx++) {
        if (dx * dx + dy * dy > hr * hr + 1) continue;
        const x = l.x - 1 + dx, y = l.y - 1 + dy;
        if (isWood(x, y) && !rim[y * MAP_W + x]) set(x, y, PALETTE.forestLight);
      }
  }

  // 5. rivers: Bresenham lines, one pixel wide, clipped to land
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
        if (isLand(x0, y0)) set(x0, y0, PALETTE.river);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
  }

  // 7. coastline: a maroon outline on land next to parchment, and a two pixel drop shadow below and to the right
  const outline: [number, number][] = [];
  const shadow: [number, number][] = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (isLand(x, y)) {
        const open = (nx: number, ny: number) => inside(nx, ny) && !isLand(nx, ny);
        if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1)) outline.push([x, y]);
      } else if (isLand(x - 1, y) || isLand(x, y - 1) || isLand(x - 1, y - 1) || isLand(x - 2, y - 1) || isLand(x - 1, y - 2)) shadow.push([x, y]);
    }
  for (const [x, y] of shadow) set(x, y, PALETTE.parchmentShadow);
  for (const [x, y] of outline) set(x, y, PALETTE.ink);

  // 8. compass rose, bottom right
  drawCompass(set, MAP_W - 4 - COMPASS, MAP_H - 4 - COMPASS);

  return { width: MAP_W, height: MAP_H, data };
}

/**
 * One crag, drawn as a chunky triangle with a lit left face and a shadowed right face. Snowy crags have a white cap
 * (lavender on the shadow side); the rest show an orange lit face. A jagged ridge crack runs down the middle, and the
 * right edge is outlined. Neighbours along a crest overlap, so a range reads as one chain.
 */
function drawPeak(set: (x: number, y: number, hex: string) => void, rng: () => number, cx: number, baseY: number, e: number, snowy: boolean) {
  const h = Math.max(6, Math.min(16, 7 + Math.round((e - 0.66) * 26)));
  const half = Math.round(h * 0.85);
  const top = baseY - h + 1;
  const cap = snowy ? Math.ceil(h * 0.5) : 0;
  let ridge = cx;
  for (let r = 0; r < h; r++) {
    const reach = Math.round((half * (r + 0.6)) / h) + (r > 2 && rng() < 0.25 ? 1 : 0);
    if (r > 1) ridge += rng() < 0.5 ? 0 : rng() < 0.5 ? 1 : -1;
    ridge = Math.max(cx - 2, Math.min(cx + 2, ridge));
    for (let x = cx - reach; x <= cx + reach; x++) {
      let colour: string = x > ridge ? PALETTE.mountainShadow : PALETTE.peakLight;
      if (r < cap) colour = x > ridge ? PALETTE.snowShade : PALETTE.snow;
      if (x === ridge && r >= cap && r > 1) colour = PALETTE.ink;
      if (x === cx + reach) colour = PALETTE.ink;
      set(x, top + r, colour);
    }
  }
}

const COMPASS = 41;

/** A 41 x 41 pixel compass rose: a heavy ring, a dotted inner ring, four filled arms (right/lower half in shadow), a diagonal star and a hub. */
function drawCompass(set: (x: number, y: number, hex: string) => void, ox: number, oy: number) {
  const c = 20;
  const put = (dx: number, dy: number, hex: string) => set(ox + c + dx, oy + c + dy, hex);
  for (let dy = -20; dy <= 20; dy++)
    for (let dx = -20; dx <= 20; dx++) {
      const r = Math.round(Math.hypot(dx, dy));
      if (r >= 18 && r <= 20 && r !== 19) put(dx, dy, PALETTE.ink);
      else if (r === 15) put(dx, dy, PALETTE.ink);
    }
  for (let d = 4; d <= 13; d++)
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      put(sx * d, sy * d, PALETTE.ink);
    }
  for (let t = 0; t < 4; t++)
    for (let d = 3; d <= 18; d++) {
      const w = Math.floor((19 - d) / 1.6);
      for (let s = -w; s <= w; s++) {
        const colour = d > 12 && s > 0 ? PALETTE.parchmentShadow : PALETTE.ink;
        if (t === 0) put(s, -d, colour);
        else if (t === 1) put(d, s, colour);
        else if (t === 2) put(s, d, colour);
        else put(-d, s, colour);
      }
    }
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) put(dx, dy, Math.max(Math.abs(dx), Math.abs(dy)) === 3 ? PALETTE.ink : PALETTE.parchment);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(dx, dy, PALETTE.ink);
}
