import { createRng } from '../sim/rng';
import { PALETTE, drawPeak, type Colour, type MapImage, type Plot } from './mapPixels';

/** The title screen's landscape, in logical pixels (16:9; shown pixelated, about 3x on a desktop screen). */
export const SCENE_W = 480;
export const SCENE_H = 270;

/** A 4 x 4 ordered-dither threshold, so the sky fades in pixel steps rather than a gradient. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Smooth 1D value noise: a random value every `spacing` pixels, eased between; it repeats past the scene width. */
export function ridge(rng: () => number, spacing: number) {
  const pts = Array.from({ length: Math.ceil(SCENE_W / spacing) + 2 }, () => rng());
  const at = (i: number) => pts[((i % pts.length) + pts.length) % pts.length];
  return (x: number) => {
    const f = x / spacing, i = Math.floor(f), t = f - i;
    const s = t * t * (3 - 2 * t);
    return at(i) * (1 - s) + at(i + 1) * s;
  };
}

/** A cheap stable hash of a pixel, 0..1. */
const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The hand-hatching of the location map: dashes 2-5 pixels long on every other row, `strength` 0..1 of the slots. */
function dashAt(x: number, y: number, strength: number) {
  if (y % 2 !== 0 || strength <= 0) return false;
  const shift = Math.floor(hash(1, y) * 7);
  const slot = Math.floor((x + shift) / 7);
  const len = 2 + Math.floor(hash(slot, y + 1) * 4);
  return (x + shift) % 7 < len && hash(slot, y) < strength;
}

/** Rolling hills from back to front: the line each starts at, how far it rolls, and its ground colour. */
const HILLS: { at: number; roll: number; spacing: number; colour: Colour; tick?: Colour }[] = [
  { at: 172, roll: 14, spacing: 70, colour: PALETTE.upland },
  { at: 190, roll: 16, spacing: 60, colour: PALETTE.meadow },
  { at: 210, roll: 14, spacing: 55, colour: PALETTE.plain, tick: PALETTE.plainTick },
  { at: 234, roll: 10, spacing: 50, colour: PALETTE.lowland, tick: PALETTE.lowlandTick },
];

/**
 * The title screen's backdrop, painted in the location map's palette and technique: a dithered lilac sky, a chain of
 * snowy peaks with orange crags at their feet, hatched rolling hills with tufted woods, a river, and a little village
 * of white houses with red roofs and a church. Deterministic for a seed.
 */
export function renderTitleScene(seed = 7): MapImage {
  const rng = createRng(seed);
  const data = new Uint8ClampedArray(SCENE_W * SCENE_H * 4);
  const set: Plot = (x, y, hex) => {
    if (x < 0 || y < 0 || x >= SCENE_W || y >= SCENE_H) return;
    const o = (y * SCENE_W + x) * 4;
    data[o] = parseInt(hex.slice(1, 3), 16); data[o + 1] = parseInt(hex.slice(3, 5), 16); data[o + 2] = parseInt(hex.slice(5, 7), 16); data[o + 3] = 255;
  };

  // 1. sky: lilac above, dithering down into parchment haze over the hills
  for (let y = 0; y < SCENE_H; y++)
    for (let x = 0; x < SCENE_W; x++) {
      const t = (y - 95) / 60;
      set(x, y, t > BAYER[(y % 4) * 4 + (x % 4)] ? PALETTE.parchment : PALETTE.snowShade);
    }

  // 2. clouds: lumpy white bars, flat underneath, with a lilac underside
  for (let c = 0; c < 5; c++) {
    const cx = Math.floor(20 + rng() * (SCENE_W - 40)), cy = Math.floor(22 + rng() * 60), len = 30 + Math.floor(rng() * 40);
    const bumps = Array.from({ length: 3 + Math.floor(rng() * 3) }, () => ({ x: cx - len / 2 + rng() * len, r: 5 + rng() * 6 }));
    for (let y = cy - 10; y <= cy; y++)
      for (let x = Math.floor(cx - len / 2 - 8); x <= cx + len / 2 + 8; x++) {
        const inside = (y === cy && x > cx - len / 2 && x < cx + len / 2) || bumps.some((b) => Math.hypot(x - b.x, (y - cy) * 1.4) < b.r);
        if (inside) set(x, y, y >= cy - 1 ? PALETTE.snowShade : PALETTE.snow);
      }
  }

  // 3. the high range: big snowy peaks, back to front, then orange crags at their feet
  const peaks: { x: number; base: number; h: number; snowy: boolean }[] = [];
  for (let x = -20; x < SCENE_W + 20; x += 20 + Math.floor(rng() * 18))
    peaks.push({ x, base: 160 + Math.floor(rng() * 8), h: 30 + Math.floor(rng() * 26), snowy: true });
  for (let x = -10; x < SCENE_W + 10; x += 24 + Math.floor(rng() * 20))
    if (rng() < 0.6) peaks.push({ x, base: 172 + Math.floor(rng() * 6), h: 20 + Math.floor(rng() * 12), snowy: true });
  for (let x = -10; x < SCENE_W + 10; x += 18 + Math.floor(rng() * 16))
    if (rng() < 0.7) peaks.push({ x, base: 180 + Math.floor(rng() * 8), h: 16 + Math.floor(rng() * 14), snowy: false });
  peaks.sort((p, q) => p.base - q.base || p.x - q.x);
  // below the snow, the lit flank catches the evening sun: the map's lavender would vanish into this lilac sky
  for (const p of peaks) drawPeak(set, rng, p.x, p.base, p.h, p.snowy, PALETTE.foothill);

  // 4. hills: each one an ink-edged roll, hatched into the one behind at its top, ticked with grass lower down
  const lines = HILLS.map((h) => {
    const n = ridge(rng, h.spacing);
    return (x: number) => Math.round(h.at + (n(x) - 0.5) * 2 * h.roll);
  });
  HILLS.forEach((hill, k) => {
    const top = lines[k];
    const behind = k > 0 ? HILLS[k - 1].colour : PALETTE.foothill;
    for (let x = 0; x < SCENE_W; x++)
      for (let y = top(x); y < SCENE_H; y++) {
        const depth = y - top(x);
        let colour: Colour = hill.colour;
        if (depth === 0) colour = PALETTE.ink;
        else if (depth < 7 && dashAt(x + k * 11, y, 0.7 - depth * 0.1)) colour = behind;
        else if (hill.tick && depth > 6 && dashAt(x * 3 + y, y + 1, hash(x >> 3, y) - 0.5)) colour = hill.tick;
        set(x, y, colour);
      }
  });

  // 5. a river winding across the front lowland, with white glints
  const bend = ridge(rng, 30);
  const lowTop = lines[3];
  for (let y = SCENE_H - 1; y > 0; y--) {
    const t = (SCENE_H - y) / 40;
    const cx = Math.round(120 + t * 70 + (bend(y * 1.6) - 0.5) * 60);
    if (y <= lowTop(cx) + 1) break;
    const w = Math.max(1, Math.round(5 - t * 3));
    for (let dx = -w; dx <= w; dx++) set(cx + dx, y, Math.abs(dx) === w ? PALETTE.ink : hash(cx + dx, y) < 0.12 ? PALETTE.snow : PALETTE.river);
  }

  // 6. woods: tufts with lit tops and dark undersides along the middle hills, ink teeth below each mass
  const wood = new Uint8Array(SCENE_W * SCENE_H);
  const nWood = ridge(rng, 34);
  const tufts: { x: number; y: number; rx: number; ry: number }[] = [];
  for (let k = 1; k <= 2; k++)
    for (let x = 0; x < SCENE_W; x += 3) {
      if (nWood(x + k * 97) < 0.52 || (x > 300 && x < 420 && k === 2)) continue; // the village's clearing
      tufts.push({ x: x + Math.floor(rng() * 3), y: lines[k](x) + 2 + Math.floor(rng() * 8), rx: 3 + Math.floor(rng() * 3), ry: 3 + Math.floor(rng() * 2) });
    }
  tufts.sort((a, b) => a.y - b.y || a.x - b.x);
  for (const t of tufts)
    for (let dy = -t.ry; dy <= t.ry; dy++)
      for (let dx = -t.rx; dx <= t.rx; dx++) {
        const d = (dx * dx) / (t.rx * t.rx) + (dy * dy) / (t.ry * t.ry);
        const x = t.x + dx, y = t.y + dy;
        if (d > 1.15 || x < 0 || x >= SCENE_W || y < 0 || y >= SCENE_H) continue;
        const open = !wood[(y - 1) * SCENE_W + x];
        wood[y * SCENE_W + x] = 1;
        let colour: Colour = PALETTE.forest;
        if (dy >= t.ry - 1 || (dy >= 0 && d > 0.7)) colour = PALETTE.forestShade;
        else if (open && dy < 0 && dx <= 1) colour = PALETTE.forestLight;
        set(x, y, colour);
      }
  const isWood = (x: number, y: number) => x >= 0 && y >= 0 && x < SCENE_W && y < SCENE_H && wood[y * SCENE_W + x] === 1;
  for (let y = 0; y < SCENE_H; y++)
    for (let x = 0; x < SCENE_W; x++) {
      if (!isWood(x, y)) continue;
      if (!isWood(x - 1, y) || !isWood(x + 1, y) || !isWood(x, y - 1)) set(x, y, isWood(x, y - 1) ? PALETTE.forestShade : PALETTE.ink);
      if (isWood(x, y + 1)) continue;
      set(x, y + 1, PALETTE.ink);
      if ((x + (y >> 1)) % 3 === 0) set(x, y + 2, PALETTE.ink);
    }

  // 7. the village: white houses with red roofs along the plain, a church with a spire among them
  const plain = lines[2];
  const houses = [318, 334, 352, 384, 400].map((x) => ({ x, church: false })).concat({ x: 366, church: true });
  for (const { x, church } of houses.sort((a, b) => plain(a.x) - plain(b.x))) drawHouse(set, x, plain(x + 4) + 9 + (x % 3), church);

  return { width: SCENE_W, height: SCENE_H, data };
}

/**
 * One house standing on (x0, ground): a white wall with a lit window in an ink outline, under a red gable roof shaded
 * on its right. A church is taller, with a tower and a pointed red spire.
 */
function drawHouse(set: Plot, x0: number, ground: number, church: boolean) {
  const w = church ? 7 : 11, wallH = church ? 14 : 6;
  for (let y = ground - wallH; y <= ground; y++)
    for (let x = x0; x < x0 + w; x++) {
      const edge = x === x0 || x === x0 + w - 1 || y === ground;
      set(x, y, edge ? PALETTE.ink : x > x0 + w * 0.6 ? PALETTE.snowShade : PALETTE.snow);
    }
  const win = church ? [[x0 + 3, ground - 9], [x0 + 3, ground - 8]] : [[x0 + 3, ground - 3], [x0 + 4, ground - 3], [x0 + 7, ground - 3]];
  for (const [x, y] of win) set(x, y, PALETTE.foothill);
  if (church) set(x0 + 3, ground - 1, PALETTE.ink); // the door
  // the roof: a gable as wide as the wall plus an eave each side, or the church's tall spire
  const half = Math.floor(w / 2) + 1, rise = church ? 10 : half;
  const top = ground - wallH - 1;
  for (let r = 0; r <= rise; r++) {
    const span = church ? Math.round(((r + 1) / (rise + 1)) * half) : r + 1;
    const y = top - rise + r;
    for (let x = x0 + half - 1 - span; x <= x0 + half - 1 + span; x++) {
      const edge = x === x0 + half - 1 - span || x === x0 + half - 1 + span || r === rise;
      set(x, y, edge ? PALETTE.ink : x >= x0 + half ? PALETTE.mountainShadow : PALETTE.red);
    }
  }
  if (church) set(x0 + half - 1, top - rise - 1, PALETTE.ink); // the cross on the spire
}
