import { createRng } from '../sim/rng';
import { GRID_H, GRID_W, RIVERS, TERRAIN, toGrid } from './transylvaniaMap';

/** The retro fantasy-map palette. Nothing outside it is ever drawn. */
export const PALETTE = {
  parchment: '#f0e3b8',
  parchmentShadow: '#e0cf9c',
  ink: '#4a1210',
  lowland: '#8db38b',
  lowlandTick: '#7ba57c',
  plain: '#afc68f',
  plainTick: '#93b483',
  meadow: '#c2c680',
  upland: '#ebcf7e',
  foothill: '#efc073',
  forest: '#3f7d44',
  forestLight: '#64a35c',
  forestShade: '#2c5a34',
  peakLight: '#e2784a',
  mountain: '#f3a66c',
  mountainShadow: '#6e1d16',
  snow: '#f6f4f0',
  snowShade: '#b8bfe6',
  river: '#4f78c8',
  red: '#d62a1e',
  redHighlight: '#ff8a6a',
} as const;

export type Colour = (typeof PALETTE)[keyof typeof PALETTE];
export type Plot = (x: number, y: number, hex: Colour) => void;

/** Logical pixels per grid cell. */
export const SCALE = 3;
export const MAP_W = GRID_W * SCALE;
export const MAP_H = GRID_H * SCALE;

export interface MapImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const RGB = new Map<string, [number, number, number]>();
/** The channels of a hex colour, parsed once per colour (the renderer sets every pixel several times). */
const rgb = (hex: string): [number, number, number] => {
  let c = RGB.get(hex);
  if (!c) RGB.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
  return c;
};

/** Height of each terrain class, 0..1. */
const CLASS_HEIGHT = [0, 0.1, 0.27, 0.44, 0.6, 0.8, 1];

/**
 * Flat ground bands from low to high, with the height each starts at: sage lowlands, olive and yellow hills, sandy
 * foothills (where the orange crags stand) and lavender high ranges (where the snowy peaks stand).
 */
const BANDS: { at: number; colour: Colour }[] = [
  { at: 0, colour: PALETTE.lowland },
  { at: 0.22, colour: PALETTE.plain },
  { at: 0.4, colour: PALETTE.meadow },
  { at: 0.53, colour: PALETTE.upland },
  { at: 0.64, colour: PALETTE.foothill },
  { at: 0.74, colour: PALETTE.snowShade },
];
const FOOTHILL = 4;
const RANGE = 5;
/** How far (in height) the hatching of one band reaches into its neighbour. */
const HATCH = 0.09;

/** Smooth value noise on a coarse random lattice. */
function makeNoise(rng: () => number, spacing: number) {
  const nx = Math.ceil(MAP_W / spacing) + 2;
  const ny = Math.ceil(MAP_H / spacing) + 2;
  const lat = Array.from({ length: nx * ny }, () => rng());
  return (x: number, y: number) => {
    const fx = Math.max(0, x) / spacing, fy = Math.max(0, y) / spacing;
    const ix = Math.min(nx - 2, Math.floor(fx)), iy = Math.min(ny - 2, Math.floor(fy));
    const tx = fx - ix, ty = fy - iy;
    const v = (i: number, j: number) => lat[(iy + j) * nx + ix + i];
    const top = v(0, 0) * (1 - tx) + v(1, 0) * tx;
    const bot = v(0, 1) * (1 - tx) + v(1, 1) * tx;
    return top * (1 - ty) + bot * ty;
  };
}

/** A cheap stable hash of a pixel, 0..1, for patterns that must not consume the rng. */
const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Hand-hatching: on every other row, dashes 2-5 pixels long in slots of 7. `strength` 0..1 is the share of slots
 * that hold a dash, so the hatching thins out away from a band border.
 */
function dashAt(x: number, y: number, strength: number) {
  if (y % 2 !== 0 || strength <= 0) return false;
  const shift = Math.floor(hash(1, y) * 7);
  const slot = Math.floor((x + shift) / 7);
  const len = 2 + Math.floor(hash(slot, y + 1) * 4);
  return (x + shift) % 7 < len && hash(slot, y) < strength;
}

/** Renders the Transylvania map as RGBA pixels (432 x 360), deterministic for a seed. */
export function renderMapPixels(seed = 1): MapImage {
  const rng = createRng(seed);
  const data = new Uint8ClampedArray(MAP_W * MAP_H * 4);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  const set: Plot = (x, y, hex) => {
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
  smoothHeights(height, land, 3);
  smoothHeights(height, land, 3);
  const isLand = (x: number, y: number) => inside(x, y) && land[y * MAP_W + x] === 1;
  /** Paints only on land, so crags and trees never spill into the parchment margin. */
  const setLand: Plot = (x, y, hex) => {
    if (isLand(x, y)) set(x, y, hex);
  };
  const heightAt = (x: number, y: number) => height[y * MAP_W + x];
  const bandOf = (e: number) => {
    let i = BANDS.length - 1;
    while (i > 0 && e < BANDS[i].at) i--;
    return i;
  };

  // 1. no background: everything not painted below stays transparent, so the page shows through around the land

  // 2. ground: flat bands by height. Near a border the higher band reaches down in long dashes and the lower one
  // reaches up in short ones, so bands melt into each other like hand hatching instead of meeting in a hard edge.
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      const i = bandOf(e);
      let colour = BANDS[i].colour;
      if (i < BANDS.length - 1 && dashAt(x, y, 1 - (BANDS[i + 1].at - e) / HATCH)) colour = BANDS[i + 1].colour;
      else if (i > 0 && dashAt(x + 3, y + 1, 0.6 - (e - BANDS[i].at) / HATCH)) colour = BANDS[i - 1].colour;
      // the high ranges glitter with snow dashes, thickest on the highest ground
      else if (i === RANGE && dashAt(x + 5, y, (e - 0.8) * 5)) colour = PALETTE.snow;
      set(x, y, colour);
    }
  // grass dashes in the green lowlands, so the big plains are not empty slabs
  for (let y = 1; y < MAP_H; y += 3)
    for (let x = 0; x < MAP_W; x++) {
      const i = isLand(x, y) ? bandOf(heightAt(x, y)) : -1;
      if (i < 0 || i > 1 || !dashAt(x + y * 3, y + 1, hash(x >> 3, y) - 0.45)) continue;
      if (data_is(data, x, y, BANDS[i].colour)) set(x, y, i === 0 ? PALETTE.lowlandTick : PALETTE.plainTick);
    }

  // 3. ink line work on the open ground: broken contour lines where a gently warped height crosses a level, and
  // little hill humps and dashes, the way the reference map is criss-crossed by maroon strokes.
  const nContour = makeNoise(rng, 23);
  const nBreak = makeNoise(rng, 7);
  const level = (x: number, y: number) => Math.floor((heightAt(x, y) + (nContour(x, y) - 0.5) * 0.3) * 7);
  for (let y = 1; y < MAP_H - 1; y++)
    for (let x = 1; x < MAP_W - 1; x++) {
      if (!isLand(x, y) || !isLand(x + 1, y) || !isLand(x, y + 1) || bandOf(heightAt(x, y)) >= FOOTHILL) continue;
      // steep slopes would bunch the lines into rings, so they are left to the hatching
      const steep = Math.abs(heightAt(Math.min(MAP_W - 1, x + 2), y) - heightAt(Math.max(0, x - 2), y)) + Math.abs(heightAt(x, Math.min(MAP_H - 1, y + 2)) - heightAt(x, Math.max(0, y - 2)));
      if (steep > 0.09) continue;
      const l = level(x, y);
      if ((l !== level(x + 1, y) || l !== level(x, y + 1)) && nBreak(x, y) > 0.33) set(x, y, PALETTE.ink);
    }
  for (let y = 4; y < MAP_H; y += 6)
    for (let x = 2; x < MAP_W; x += 7) {
      const hx = x + Math.floor(rng() * 5), hy = y + Math.floor(rng() * 4), roll = rng();
      if (!isLand(hx - 1, hy) || !isLand(hx + 4, hy)) continue;
      const i = bandOf(heightAt(hx, hy));
      if (i === 0 || i >= RANGE || roll > 0.2 + i * 0.1) continue;
      if (i >= 2 && roll < 0.25) {
        // a hill hump with its shaded foot
        for (const [dx, dy] of [[0, 0], [1, -1], [2, -1], [3, 0]]) set(hx + dx, hy + dy, PALETTE.ink);
        set(hx + 1, hy, i >= 3 ? PALETTE.peakLight : PALETTE.lowlandTick);
        set(hx + 2, hy, i >= 3 ? PALETTE.peakLight : PALETTE.lowlandTick);
      } else for (let dx = 0; dx < 2 + Math.floor(roll * 8) % 3; dx++) set(hx + dx, hy, PALETTE.ink);
    }

  // 4. woods: many small tree tufts painted back to front. Each tuft has a lit top and a dark underside, so where
  // tufts overlap the mass reads as bumpy clustered crowns; the bottom edge of the mass gets ink teeth (the trunks).
  const wood = new Uint8Array(MAP_W * MAP_H);
  const nForestBig = makeNoise(rng, 19);
  const nForestFine = makeNoise(rng, 6);
  const nClear = makeNoise(rng, 9);
  const tufts: { x: number; y: number; rx: number; ry: number }[] = [];
  for (let gy = 1; gy < MAP_H; gy += 3)
    for (let gx = 1 + (gy % 2) * 2; gx < MAP_W; gx += 4) {
      const x = gx + Math.floor(rng() * 3) - 1, y = gy + Math.floor(rng() * 3) - 1;
      const roll = rng(), size = rng();
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y);
      if (bandOf(e) >= FOOTHILL) continue;
      const density = nForestBig(x, y) * 0.75 + nForestFine(x, y) * 0.25;
      const limit = e < 0.3 ? 0.62 : 0.6;
      if (density < limit || nClear(x, y) > 0.68 || roll > 0.55 + (density - limit) * 6) continue;
      tufts.push({ x, y, rx: 2 + Math.floor(size * 2.5), ry: 2 + Math.floor(size * 1.6) });
    }
  tufts.sort((a, b) => a.y - b.y || a.x - b.x);
  for (const t of tufts)
    for (let dy = -t.ry; dy <= t.ry; dy++)
      for (let dx = -t.rx; dx <= t.rx; dx++) {
        const d = (dx * dx) / (t.rx * t.rx) + (dy * dy) / (t.ry * t.ry);
        if (d > 1.15) continue;
        const x = t.x + dx, y = t.y + dy;
        if (!isLand(x, y) || bandOf(heightAt(x, y)) >= RANGE) continue;
        // only crowns on the top of the mass catch the light; inside it, a tuft just shows its dark underside
        const open = !wood[(y - 1) * MAP_W + x];
        wood[y * MAP_W + x] = 1;
        let colour: Colour = PALETTE.forest;
        if (dy >= t.ry - 1 || (dy >= 0 && d > 0.7)) colour = PALETTE.forestShade;
        else if (open && dy < 0 && dx <= 1) colour = PALETTE.forestLight;
        set(x, y, colour);
      }
  const isWood = (x: number, y: number) => inside(x, y) && wood[y * MAP_W + x] === 1;
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isWood(x, y)) continue;
      if (!isWood(x - 1, y) || !isWood(x + 1, y)) set(x, y, PALETTE.forestShade);
      if (isWood(x, y + 1)) continue;
      // the underside: an ink line with teeth hanging below every other pixel
      setLand(x, y + 1, PALETTE.ink);
      if ((x + (y >> 1)) % 3 === 0 && !isWood(x, y + 2)) setLand(x, y + 2, PALETTE.ink);
    }

  // 5. rivers: Bresenham lines, one pixel wide, clipped to land; drawn over the ground and woods, under the crags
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

  // 6. mountains: the high ranges are packed with big overlapping snowy peaks, the foothills with clusters of orange
  // crags. Painted back to front so each peak's foot hides behind the one in front, and the range reads as one chain.
  const nCrag = makeNoise(rng, 9);
  const peaks: { x: number; y: number; h: number; snowy: boolean }[] = [];
  for (let gy = 2, row = 0; gy < MAP_H; gy += 6, row++)
    for (let gx = (row % 2) * 5; gx < MAP_W; gx += 10) {
      const x = gx + Math.floor(rng() * 5) - 2, y = gy + Math.floor(rng() * 3) - 1;
      const roll = rng(), size = rng();
      if (!isLand(x, y)) continue;
      const e = heightAt(x, y), i = bandOf(e);
      if (i === RANGE) {
        if (roll < 0.92) peaks.push({ x, y, h: Math.round(9 + (e - 0.74) * 30 + size * 5), snowy: true });
      } else if (i === FOOTHILL && nCrag(x, y) > 0.45 && roll < 0.8) peaks.push({ x, y, h: Math.round(6 + size * 5), snowy: false });
    }
  // The highest summits (class 6) always get a big snowy peak, so the snow caps show where the grid says.
  for (let gy = 0; gy < GRID_H; gy++)
    for (let gx = 0; gx < GRID_W; gx++) {
      if (TERRAIN[gy * GRID_W + gx] !== 6) continue;
      const x = gx * SCALE + 1, y = gy * SCALE + 4;
      if (!peaks.some((p) => p.snowy && p.h >= 13 && Math.abs(p.x - x) < 5 && Math.abs(p.y - y) < 4)) peaks.push({ x, y, h: 14, snowy: true });
    }
  peaks.sort((p, q) => p.y - q.y || p.x - q.x);
  // Saddles: a sagging ink crest from each snowy summit to its neighbour on the right, with snow on its lit side.
  // Drawn before the peaks, so it only shows in the gaps between them and ties the summits into one chain.
  for (const p of peaks) {
    if (!p.snowy) continue;
    const q = peaks.find((o) => o.snowy && o.x - p.x >= 5 && o.x - p.x <= 14 && Math.abs(o.y - o.h - (p.y - p.h)) <= 5);
    if (!q) continue;
    const x0 = p.x, y0 = p.y - p.h + 1, x1 = q.x, y1 = q.y - q.h + 1;
    const sag = Math.round((x1 - x0) * 0.35);
    for (let x = x0; x <= x1; x++) {
      const t = (x - x0) / (x1 - x0);
      const y = Math.round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t));
      setLand(x, y, PALETTE.ink);
      setLand(x, y + 1, PALETTE.snow);
      if ((x + y) % 3) setLand(x, y + 2, PALETTE.snow);
    }
  }
  for (const p of peaks) drawPeak(setLand, rng, p.x, p.y, p.h, p.snowy);

  // 7. coastline: a maroon outline on land next to the open background
  const outline: [number, number][] = [];
  for (let y = 0; y < MAP_H; y++)
    for (let x = 0; x < MAP_W; x++) {
      if (!isLand(x, y)) continue;
      const open = (nx: number, ny: number) => inside(nx, ny) && !isLand(nx, ny);
      if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1)) outline.push([x, y]);
    }
  for (const [x, y] of outline) set(x, y, PALETTE.ink);

  // 8. compass rose, bottom right
  drawCompass(set, MAP_W - 4 - COMPASS, MAP_H - 4 - COMPASS);

  return { width: MAP_W, height: MAP_H, data };
}

/**
 * Box-blurs the height over land (rows, then columns), so the bands and contours follow soft organic curves instead
 * of the stair steps of the 3-pixel grid cells.
 */
function smoothHeights(height: Float32Array, land: Uint8Array, radius: number) {
  const pass = (len: number, count: number, at: (line: number, i: number) => number) => {
    const buf = new Float32Array(len);
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < len; i++) {
        let sum = 0, n = 0;
        for (let k = -radius; k <= radius; k++) {
          const j = i + k;
          if (j < 0 || j >= len) continue;
          const o = at(line, j);
          if (land[o]) { sum += height[o]; n++; }
        }
        buf[i] = n ? sum / n : 0;
      }
      for (let i = 0; i < len; i++) if (land[at(line, i)]) height[at(line, i)] = buf[i];
    }
  };
  pass(MAP_W, MAP_H, (y, x) => y * MAP_W + x);
  pass(MAP_H, MAP_W, (x, y) => y * MAP_W + x);
}

/** Whether the pixel already has this colour. */
function data_is(data: Uint8ClampedArray, x: number, y: number, hex: string) {
  const o = (y * MAP_W + x) * 4;
  const [r, g, b] = rgb(hex);
  return data[o] === r && data[o + 1] === g && data[o + 2] === b;
}

/**
 * One peak, standing on (cx, baseY), h pixels tall. Both slopes are jagged random walks outlined in ink; the face
 * left of a wandering ridge is lit, the face right of it is maroon shadow. Snowy peaks have a white cap fading into
 * lavender (or `snowFlank`, where lavender would vanish into the sky), crags an orange face with a pale tip. Ink cracks run down the lit face from the ridge.
 */
export function drawPeak(set: Plot, rng: () => number, cx: number, baseY: number, h: number, snowy: boolean, snowFlank: Colour = PALETTE.snowShade) {
  const top = baseY - h + 1;
  const spread = snowy ? 1.1 : 0.85;
  const lit: Colour = snowy ? snowFlank : PALETTE.peakLight;
  const tip: Colour = snowy ? PALETTE.snow : PALETTE.mountain;
  let left = 0, right = 0, ridge = cx + 1, snowLine = snowy ? Math.ceil(h * 0.5) : 2;
  const cracks = new Set<number>(); // r * 1000 + x of each crack pixel
  const crackCount = 1 + Math.floor(rng() * 2);
  for (let c = 0; c < crackCount; c++) {
    let x = cx - Math.floor(rng() * 3);
    const start = 2 + Math.floor(rng() * Math.max(1, h * 0.5));
    for (let r = start; r < Math.min(h - 1, start + 2 + h * 0.35); r++) {
      x -= rng() < 0.6 ? 1 : 0;
      cracks.add(r * 1000 + x);
    }
  }
  for (let r = 0; r < h; r++) {
    const want = (r + 0.5) * spread;
    const prevLeft = left;
    left = Math.max(left, Math.round(want + (rng() - 0.5) * 1.8));
    right = Math.max(right, Math.round(want * 0.85 + (rng() - 0.5) * 1.8));
    if (r > 1) ridge = Math.max(cx, Math.min(cx + 3, ridge + (rng() < 0.6 ? 0 : rng() < 0.5 ? 1 : -1)));
    const y = top + r;
    for (let x = cx - left; x <= cx + right; x++) {
      let colour: Colour = x > ridge && r > 0 ? PALETTE.mountainShadow : r < snowLine ? tip : lit;
      if (x === cx - left || x === cx + right || r === 0) colour = PALETTE.ink;
      if (x <= ridge && cracks.has(r * 1000 + x)) colour = PALETTE.ink;
      set(x, y, colour);
    }
    // against a sky (a custom flank), the lit edge is one unbroken ink line: close the steps where the slope widens
    if (snowFlank !== PALETTE.snowShade && r > 0) for (let x = cx - left + 1; x < cx - prevLeft; x++) set(x, y, PALETTE.ink);
    // the snow line steps down the lit face in a ragged edge rather than a ruler-straight one
    if (r === snowLine - 1 && snowy && rng() < 0.4) snowLine++;
  }
}

const COMPASS = 41;

/**
 * A 41 x 41 pixel compass rose after the reference: a solid ink disc, a heavy double ring, and a four-pointed ink
 * star whose arms reach past the rings, each with a parchment lens down its middle; parchment petals on the
 * diagonals and a square hub.
 */
function drawCompass(set: Plot, ox: number, oy: number) {
  const c = 20;
  const put = (dx: number, dy: number, hex: Colour) => set(ox + c + dx, oy + c + dy, hex);
  for (let dy = -20; dy <= 20; dy++)
    for (let dx = -20; dx <= 20; dx++) {
      const r = Math.hypot(dx, dy);
      if (r <= 11.5 || (r >= 13.6 && r <= 15.4) || (r >= 17 && r <= 18.4)) put(dx, dy, PALETTE.ink);
    }
  // the four arms, tapering from the hub to a point at the edge, each split by a parchment lens
  for (let d = 0; d <= 20; d++) {
    const w = Math.round(6 - (d * 6) / 21);
    const lens = d >= 5 && d <= 16 ? Math.round(Math.sin((Math.PI * (d - 5)) / 11) * 1.2) : -1;
    for (let s = -w - 1; s <= w + 1; s++) {
      const edge = Math.abs(s) === w + 1;
      if (edge && d < 12) continue; // inside the disc the arm needs no rim
      const colour = edge ? PALETTE.parchment : Math.abs(s) <= lens ? PALETTE.parchment : PALETTE.ink;
      put(s, -d, colour); put(d, s, colour); put(s, d, colour); put(-d, s, colour);
    }
  }
  // parchment petals on the diagonals
  for (let d = 4; d <= 9; d++)
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      put(sx * d, sy * d, PALETTE.parchment);
      if (d >= 5 && d <= 8) { put(sx * d + sx, sy * d, PALETTE.parchment); put(sx * d, sy * d + sy, PALETTE.parchment); }
    }
  // the hub: an ink square in a parchment frame
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) put(dx, dy, Math.max(Math.abs(dx), Math.abs(dy)) === 3 ? PALETTE.parchment : PALETTE.ink);
}
