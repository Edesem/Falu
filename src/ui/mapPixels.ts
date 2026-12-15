import { createRng } from '../sim/rng';
import { GRID_H, GRID_W, RIVERS, TERRAIN, toGrid } from './transylvaniaMap';

/** The retro fantasy-map palette. Nothing outside it (and DASH_SHADES) is ever drawn. */
export const PALETTE = {
  parchment: '#efe2bc',
  parchmentShadow: '#e2d2a4',
  ink: '#6b1a1a',
  lowland: '#5f9a62',
  plain: '#93bf86',
  meadow: '#c3cf86',
  forest: '#3f7a4a',
  forestLight: '#62a064',
  forestShade: '#2b5638',
  upland: '#e3d18a',
  foothill: '#e0a464',
  mountain: '#b4552f',
  peakLight: '#e0894f',
  mountainShadow: '#7e2f1c',
  snow: '#f4f1f6',
  snowShade: '#b9b8de',
  river: '#4f78c8',
  red: '#d62a1e',
  redHighlight: '#ff8a6a',
} as const;

/** Slightly darker shades of the flat ground colours, for the dash hatching (keyed by the base colour). */
export const DASH_SHADES: Record<string, string> = {
  [PALETTE.lowland]: '#548c57',
  [PALETTE.plain]: '#86b179',
  [PALETTE.meadow]: '#b3bf76',
  [PALETTE.upland]: '#d4c27b',
};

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

/** Ground colours from low to high, with the height each starts at; blends between neighbours are ordered-dithered. */
const RAMP: { at: number; colour: string }[] = [
  { at: 0, colour: PALETTE.lowland },
  { at: 0.2, colour: PALETTE.plain },
  { at: 0.36, colour: PALETTE.meadow },
  { at: 0.48, colour: PALETTE.upland },
  { at: 0.62, colour: PALETTE.foothill },
  { at: 0.78, colour: PALETTE.mountain },
];

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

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
  const nForestBig = makeNoise(rng, 15);
  const nForestFine = makeNoise(rng, 5);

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
  const heightAt = (x: number, y: number) => height[y * MAP_W + x];

  // 1. parchment
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) set(x, y, PALETTE.parchment);

  // 2. ground: colour bands by height, dithered where one band melts into the next
  const ground = new Array<string>(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      let i = RAMP.length - 1;
      while (i > 0 && e < RAMP[i].at) i--;
      let colour = RAMP[i].colour;
      if (i < RAMP.length - 1) {
        const t = (e - RAMP[i].at) / (RAMP[i + 1].at - RAMP[i].at);
        const mix = Math.min(1, Math.max(0, (t - 0.3) / 0.4));
        if (mix > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16) colour = RAMP[i + 1].colour;
      } else {
        // the summits darken towards shadow
        const mix = Math.min(1, Math.max(0, (e - RAMP[i].at) / 0.22));
        if (mix > (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16) colour = PALETTE.mountainShadow;
      }
      ground[y * MAP_W + x] = colour;
      set(x, y, colour);
    }

  // 3. hatching: short horizontal dashes on every 4th row of flat ground, staggered
  for (let y = 0; y < MAP_H; y += 4) {
    const off = (y >> 2) % 2 === 0 ? 0 : 5;
    for (let x0 = off; x0 < MAP_W; x0 += 10) {
      if (rng() < 0.25) continue;
      const base = isLand(x0, y) ? ground[y * MAP_W + x0] : undefined;
      const dash = base ? DASH_SHADES[base] : undefined;
      if (!dash) continue;
      for (let i = 0; i < 4; i++) if (isLand(x0 + i, y) && ground[y * MAP_W + x0 + i] === base) set(x0 + i, y, dash);
    }
  }

  // 4. woods: clustered masses with a lit top edge and a shaded underside
  const wood = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      if (e > 0.76) continue;
      const density = e < 0.3 ? 0.69 : e < 0.7 ? 0.6 : 0.64;
      if (nForestBig(x, y) * 0.62 + nForestFine(x, y) * 0.38 > density) wood[y * MAP_W + x] = 1;
    }
  const isWood = (x: number, y: number) => inside(x, y) && wood[y * MAP_W + x] === 1;
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isWood(x, y)) continue;
      let colour: string = !isWood(x, y - 1) ? PALETTE.forestLight : !isWood(x, y + 1) || !isWood(x + 1, y + 1) ? PALETTE.forestShade : PALETTE.forest;
      // tree tufts: a lit pixel with a shaded one below it, scattered through the mass
      const tuft = rng();
      if (colour === PALETTE.forest && tuft < 0.07) {
        colour = PALETTE.forestLight;
        if (isWood(x, y + 1)) set(x, y + 1, PALETTE.forestShade);
      }
      set(x, y, colour);
    }

  // 5. hill marks: little maroon arcs on the uplands, clear of the woods
  for (let gy = 6; gy < MAP_H; gy += 12)
    for (let gx = 6; gx < MAP_W; gx += 12) {
      const x = gx + Math.floor(rng() * 7) - 3, y = gy + Math.floor(rng() * 7) - 3;
      const keep = rng() < 0.45;
      if (!keep || !isLand(x, y) || isWood(x, y)) continue;
      const e = heightAt(x, y);
      if (e < 0.4 || e > 0.74) continue;
      for (const [dx, dy] of [[1, 0], [2, 0], [3, 0], [0, 1], [4, 1]]) if (isLand(x + dx, y + dy) && !isWood(x + dx, y + dy)) set(x + dx, y + dy, PALETTE.ink);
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
        if (isLand(x0, y0)) set(x0, y0, PALETTE.river);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
  }

  // 7. mountains: crag sprites, big on the high ground, drawn back to front
  const peaks: { x: number; y: number; e: number; snowy: boolean }[] = [];
  for (let gy = 4; gy < MAP_H; gy += 9)
    for (let gx = 4; gx < MAP_W; gx += 9) {
      const x = gx + Math.floor(rng() * 7) - 3, y = gy + Math.floor(rng() * 7) - 3;
      const roll = rng(), snowRoll = rng();
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      if (e < 0.66 || roll > Math.min(1, (e - 0.62) * 3.2)) continue;
      peaks.push({ x, y, e, snowy: e > 0.88 || snowRoll < (e - 0.66) * 3.4 });
    }
  // High peaks are rare: any high-peak cell without a sprite nearby gets one, so the snow caps always show.
  for (let gy = 0; gy < GRID_H; gy++)
    for (let gx = 0; gx < GRID_W; gx++) {
      if (TERRAIN[gy * GRID_W + gx] !== 6) continue;
      const x = gx * SCALE + 1, y = gy * SCALE + 1;
      if (!peaks.some((p) => p.snowy && Math.abs(p.x - x) < 7 && Math.abs(p.y - y) < 5)) peaks.push({ x, y, e: 1, snowy: true });
    }
  peaks.sort((a, b) => a.y - b.y);
  for (const p of peaks) drawPeak(set, rng, p.x, p.y, p.e, p.snowy);

  // 8. coastline: a maroon outline on land next to parchment, and a two pixel drop shadow below and to the right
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

  // 9. compass rose, bottom right
  drawCompass(set, MAP_W - 4 - COMPASS, MAP_H - 4 - COMPASS);

  return { width: MAP_W, height: MAP_H, data };
}

/**
 * One crag: a jagged triangle with a lit left face and a shadowed right face (maroon edge on the right),
 * and, when snowy, a white cap with lavender shade on the shadow side. Bigger for higher ground.
 */
function drawPeak(set: (x: number, y: number, hex: string) => void, rng: () => number, cx: number, baseY: number, e: number, snowy: boolean) {
  const h = 6 + Math.round((e - 0.6) * 12); // 6..11
  const half = Math.round(h * 0.75);
  const top = baseY - h + 1;
  for (let r = 0; r < h; r++) {
    const reach = Math.round((half * (r + 0.5)) / h);
    const jl = r > 1 && rng() < 0.3 ? -1 : 0;
    const jr = r > 1 && rng() < 0.3 ? 1 : 0;
    const ridge = cx + (r % 3 === 0 ? 0 : r % 3 === 1 ? 1 : 0);
    const capRows = snowy ? Math.ceil(h * 0.45) : 0;
    for (let x = cx - reach - jl; x <= cx + reach + jr; x++) {
      const right = x > ridge;
      let colour: string = right ? PALETTE.mountainShadow : PALETTE.peakLight;
      if (x === cx + reach + jr) colour = PALETTE.ink;
      else if (r < capRows) colour = right ? PALETTE.snowShade : PALETTE.snow;
      else if (r === h - 1) colour = PALETTE.mountainShadow;
      set(x, top + r, colour);
    }
  }
}

const COMPASS = 41;

/** A 41 x 41 pixel compass rose: a ring, four long pointed arms (the right/lower half of each in shadow), four short diagonal arms and a hub. */
function drawCompass(set: (x: number, y: number, hex: string) => void, ox: number, oy: number) {
  const c = 20;
  const put = (dx: number, dy: number, hex: string) => set(ox + c + dx, oy + c + dy, hex);
  // ring and dotted inner ring
  for (let dy = -19; dy <= 19; dy++)
    for (let dx = -19; dx <= 19; dx++) {
      const r = Math.round(Math.hypot(dx, dy));
      if (r === 18) put(dx, dy, PALETTE.ink);
      else if (r === 14 && (dx + dy) % 2 === 0) put(dx, dy, PALETTE.ink);
    }
  // diagonal arms
  for (let d = 4; d <= 12; d++)
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      put(sx * d, sy * d, PALETTE.ink);
      if (d < 9) put(sx * d - sx, sy * d, PALETTE.parchmentShadow);
    }
  // long arms, width tapering to a point
  for (let t = 0; t < 4; t++)
    for (let d = 3; d <= 20; d++) {
      const w = Math.floor((20 - d) / 3);
      for (let s = -w; s <= w; s++) {
        const colour = Math.abs(s) === w || d === 3 ? PALETTE.ink : s > 0 ? PALETTE.parchmentShadow : PALETTE.ink;
        if (t === 0) put(s, -d, colour);
        else if (t === 1) put(d, s, colour);
        else if (t === 2) put(s, d, colour);
        else put(-d, s, colour);
      }
    }
  // hub
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(dx, dy, Math.max(Math.abs(dx), Math.abs(dy)) === 2 ? PALETTE.ink : PALETTE.parchment);
  put(0, 0, PALETTE.ink);
}
