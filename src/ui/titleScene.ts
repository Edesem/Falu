import { createRng } from '../sim/rng';
import { catmullRomCentripetal, resample, type Pt } from '../sim/spline';
import { PALETTE, type Colour, type MapImage, type Plot } from './mapPixels';
import { drawMountain, drawMotion, drawPine, drawVillagePiece, smoothNoise, type Mountain, type Piece } from './titleSprites';

/** The title screen's landscape, in logical pixels (16:9; shown pixelated, about 3x on a desktop screen). */
export const SCENE_W = 480;
export const SCENE_H = 270;

/** A 4 x 4 ordered-dither threshold, so the sky fades in pixel steps rather than a gradient. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Smooth 1D value noise across the scene. */
export const ridge = (rng: () => number, spacing: number) => smoothNoise(rng, spacing, SCENE_W);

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

/** Rolling hills from back to front with their ground colours. The front two are laid out by hand, for the village. */
const HILLS: { colour: Colour; tick?: Colour }[] = [
  { colour: PALETTE.upland },
  { colour: PALETTE.meadow },
  { colour: PALETTE.plain, tick: PALETTE.plainTick },
  { colour: PALETTE.lowland, tick: PALETTE.lowlandTick },
];
const PLAIN_LINE: Pt[] = [[-20, 212], [50, 221], [130, 215], [200, 209], [260, 212], [315, 206], [365, 202], [410, 199], [440, 193], [470, 197], [500, 203]];
const LOWLAND_LINE: Pt[] = [[-20, 238], [50, 242], [115, 233], [185, 229], [240, 232], [300, 235], [350, 239], [400, 237], [500, 230]];

/** A hand-laid curve as the row at each column. */
function rowsOf(points: Pt[]) {
  const line = catmullRomCentripetal(points, 0.5, 40);
  const rows = Array.from({ length: SCENE_W }, (_, x) => Math.round(line.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1]));
  return (x: number) => rows[Math.max(0, Math.min(SCENE_W - 1, x))];
}

const road = (points: Pt[]) => resample(catmullRomCentripetal(points), 1);

/** The high road along the valley, the lane up past the church to the mill, and a track to the front fields. */
export const ROADS: Pt[][] = [
  road([[-4, 259], [50, 252], [110, 254], [165, 250], [230, 255], [290, 251], [345, 247], [395, 249], [440, 246], [484, 249]]),
  road([[333, 248], [340, 236], [356, 230], [385, 229], [410, 224], [424, 214], [440, 205]]),
  road([[292, 251], [286, 260], [272, 272]]),
];

/** The bridge that carries the high road over the river: its middle and half its length. */
const BRIDGE = { x: 163, y: 250, half: 13 };

/** The village, on the right where the menu does not cover it, with a farm and its hay on the far left. */
export const VILLAGE: Piece[] = [
  { kind: 'mill', x: 442, y: 204 },
  { kind: 'cottage', x: 322, y: 223, smoke: true },
  { kind: 'cottage', x: 398, y: 217, thatch: true, flip: true },
  { kind: 'church', x: 368, y: 226 },
  { kind: 'cottage', x: 448, y: 225, thatch: true, smoke: true },
  { kind: 'house', x: 314, y: 243, thatch: true },
  { kind: 'house', x: 377, y: 243, smoke: true },
  { kind: 'house', x: 418, y: 242, flip: true },
  { kind: 'barn', x: 450, y: 242, flip: true },
  { kind: 'sign', x: 270, y: 249 },
  { kind: 'house', x: 322, y: 265 },
  { kind: 'well', x: 354, y: 262 },
  { kind: 'house', x: 388, y: 266, thatch: true, flip: true },
  { kind: 'sheepfold', x: 434, y: 266 },
  { kind: 'cottage', x: 60, y: 238, smoke: true },
  { kind: 'haystack', x: 82, y: 239 },
  { kind: 'haystack', x: 93, y: 242 },
  { kind: 'gate', x: 351, y: 243 },
  { kind: 'oak', x: 294, y: 240 },
  { kind: 'oak', x: 346, y: 221 },
  { kind: 'oak', x: 422, y: 226, flip: true },
  { kind: 'oak', x: 112, y: 246 },
  { kind: 'oak', x: 230, y: 268, flip: true },
  { kind: 'oak', x: 208, y: 245 },
];

/** Strips of farmland, each a slanted patch: its near left corner, width and depth, and its two crop colours. */
const FIELDS: { x: number; y: number; w: number; d: number; crop: [Colour, Colour] }[] = [
  { x: 20, y: 236, w: 20, d: 9, crop: [PALETTE.upland, PALETTE.foothill] },
  { x: 84, y: 232, w: 22, d: 8, crop: [PALETTE.forestLight, PALETTE.plainTick] },
  { x: 24, y: 270, w: 34, d: 10, crop: [PALETTE.forestLight, PALETTE.lowlandTick] },
  { x: 62, y: 270, w: 34, d: 10, crop: [PALETTE.upland, PALETTE.foothill] },
];

export interface Tree {
  kind: 'pine' | 'oak';
  x: number;
  y: number;
  /** An oak's crown radii, or a pine's size. */
  rx: number;
  ry: number;
}

/** Paints single pixels of a scene-sized picture, ignoring any outside it. */
const plotter = (data: Uint8ClampedArray): Plot => (x, y, hex) => {
  if (x < 0 || y < 0 || x >= SCENE_W || y >= SCENE_H) return;
  const o = (y * SCENE_W + x) * 4;
  data[o] = parseInt(hex.slice(1, 3), 16); data[o + 1] = parseInt(hex.slice(3, 5), 16); data[o + 2] = parseInt(hex.slice(5, 7), 16); data[o + 3] = 255;
};

/** Where everything stands: the mountains and their one snow line, the hills' edges, and the trees by height. */
export function layoutTitleScene(seed = 7) {
  // each layer has its own stream of chance, so tuning one leaves the others as they are
  const layer = (n: number) => createRng(seed * 101 + n);

  let rng = layer(1);
  const drift = ridge(rng, 46), ripple = ridge(rng, 13);
  const snowLine = (x: number) => Math.round(134 + drift(x) * 9 + ripple(x) * 5);
  const peaks: Mountain[] = [];
  for (let x = -14; x < SCENE_W + 20; x += 22 + Math.floor(rng() * 18))
    peaks.push({ x, base: 178 + Math.floor(rng() * 6), h: 48 + Math.floor(rng() ** 1.3 * 36) });
  for (let x = -10; x < SCENE_W + 10; x += 26 + Math.floor(rng() * 22))
    peaks.push({ x, base: 190 + Math.floor(rng() * 4), h: 34 + Math.floor(rng() * 13), rock: PALETTE.mountain });
  for (let x = 2; x < SCENE_W + 10; x += 30 + Math.floor(rng() * 40))
    peaks.push({ x, base: 196 + Math.floor(rng() * 6), h: 30 + Math.floor(rng() * 10), rock: PALETTE.peakLight });
  peaks.sort((p, q) => p.base - q.base || p.x - q.x);

  rng = layer(2);
  const far = ridge(rng, 70), near = ridge(rng, 60);
  const lines = [
    (x: number) => Math.round(172 + (far(x) - 0.5) * 18),
    (x: number) => Math.round(190 + (near(x) - 0.5) * 22),
    rowsOf(PLAIN_LINE),
    rowsOf(LOWLAND_LINE),
  ];

  rng = layer(3);
  const edge = ridge(rng, 40);
  const pineLine = (x: number) => Math.round(193 + edge(x) * 8);
  const clumps = ridge(rng, 26);
  const trees: Tree[] = [];
  const hidden = (x: number, y: number, k: number) => k < 3 && y > Math.min(lines[k + 1](x), lines[k + 1](x + 4), lines[k + 1](x - 4)) - 1;
  const church = VILLAGE.find((p) => p.kind === 'church')!;
  const clear = (x: number, y: number) =>
    !(Math.abs(x - church.x + 9) < 14 && y < church.y && y > church.y - 56) && // open ground behind the spire's cross
    VILLAGE.every((p) => Math.hypot(x - p.x, (y - p.y) * 2) > 17) &&
    ROADS.every((r) => r.every((p) => Math.hypot(x - p[0], (y - p[1]) * 2) > 11)) &&
    FIELDS.every((f) => x < f.x - 6 || x > f.x + f.w + f.d + 6 || y < f.y - f.d - 3 || y > f.y + 6);
  for (let k = 0; k < 3; k++)
    for (let x = -2; x < SCENE_W + 4; x += 3)
      for (let row = 0; row < 5; row++) {
        const tx = x + Math.floor(rng() * 3), ty = lines[k](x) + 2 + row * 5 + Math.floor(rng() * 4);
        const pine = ty < pineLine(tx);
        if (clumps(x + k * 97 + row * 9) < (pine ? 0.45 : 0.42) + row * 0.06 || hidden(tx, ty, k) || !clear(tx, ty)) continue;
        if (!pine && rng() < 0.3) continue;
        trees.push(pine
          ? { kind: 'pine', x: tx, y: ty, rx: ty > 184 ? 4 : 3, ry: 0 }
          : { kind: 'oak', x: tx, y: ty, rx: 3 + Math.floor(rng() * 3), ry: 3 + Math.floor(rng() * 2) });
      }
  trees.sort((a, b) => a.y - b.y || a.x - b.x);
  return { snowLine, peaks, lines, trees, pineLine };
}

/**
 * The title screen's backdrop, painted in the location map's palette and technique: a dithered lilac sky, a mountain
 * range under one wavy snow line, hatched rolling hills with pines on the heights and oak woods below, a river, and a
 * village of white houses round a church, with a windmill, a well, fields and roads. The mill's sails and
 * the chimney smoke are left to `titleFrame`. Deterministic for a seed.
 */
export function paintBackdrop(seed = 7): MapImage {
  const rng = createRng(seed);
  const { snowLine, peaks, lines, trees } = layoutTitleScene(seed);
  const data = new Uint8ClampedArray(SCENE_W * SCENE_H * 4);
  const set = plotter(data);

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

  // 3. the mountains, back to front: high peaks, bare fore-peaks, then orange crags at their feet
  for (const p of peaks) drawMountain(set, rng, p, snowLine);

  // 4. hills: each one an ink-edged roll, hatched into the one behind at its top, ticked with grass lower down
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
  const bend = ridge(createRng(seed + 5), 30);
  for (let y = SCENE_H - 1; y > 0; y--) {
    const t = (SCENE_H - y) / 40;
    const cx = Math.round(128 + t * 70 + (bend(y * 1.6) - 0.5) * 30);
    if (y <= lines[3](cx) + 1) break;
    const w = Math.max(1, Math.round(5 - t * 3));
    for (let dx = -w; dx <= w; dx++) set(cx + dx, y, Math.abs(dx) === w ? PALETTE.ink : hash(cx + dx, y) < 0.12 ? PALETTE.snow : PALETTE.river);
  }

  // 6. fields and roads
  for (const f of FIELDS) drawField(set, f);
  drawRoads(set);
  drawBridge(set);

  // 7. the woods: pines one by one, oaks as tufted masses with lit tops, dark undersides and ink teeth below
  for (const t of trees) if (t.kind === 'pine') drawPine(set, t.x, t.y, t.rx > 3);
  const wood = new Uint8Array(SCENE_W * SCENE_H);
  for (const t of trees) {
    if (t.kind !== 'oak') continue;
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

  // 8. the village, back to front
  for (const p of [...VILLAGE].sort((a, b) => a.y - b.y)) drawVillagePiece(set, p);

  return { width: SCENE_W, height: SCENE_H, data };
}

/** One frame of the living scene: a copy of the backdrop with the sails and smoke at a step of their loop on top. */
export function titleFrame(backdrop: MapImage, step: number): MapImage {
  const data = backdrop.data.slice();
  const set = plotter(data);
  for (const p of VILLAGE) drawMotion(set, p, step);
  return { ...backdrop, data };
}

/** The whole picture at one step of the loop. */
export const renderTitleScene = (seed = 7, step = 0) => titleFrame(paintBackdrop(seed), step);

/** A strip of crops: rows running away from the viewer, slanting right, in an ink outline. */
function drawField(set: Plot, { x, y, w, d, crop }: (typeof FIELDS)[number]) {
  for (let r = 0; r <= d; r++)
    for (let i = 0; i <= w; i++) {
      const edge = r === 0 || r === d || i === 0 || i === w;
      set(x + i + r, y - r, edge ? PALETTE.ink : crop[i % 4 < 2 ? 0 : 1]);
    }
}

/** The roads: pale trodden earth, wider the nearer it is, with a broken sandy verge. */
function drawRoads(set: Plot) {
  const half = (y: number) => Math.max(1, (y - 196) / 18);
  const discs = (grow: number, colour: (x: number, y: number) => Colour | null) => {
    for (const line of ROADS)
      for (const [px, py] of line) {
        const r = half(py) + grow;
        for (let dy = -Math.ceil(r); dy <= r; dy++)
          for (let dx = -Math.ceil(r * 1.6); dx <= r * 1.6; dx++) {
            if ((dx / (r * 1.6)) ** 2 + (dy / r) ** 2 > 1) continue;
            const x = Math.round(px) + dx, y = Math.round(py) + dy, c = colour(x, y);
            if (c) set(x, y, c);
          }
      }
  };
  discs(1, () => PALETTE.foothill);
  discs(0, (x, y) => (dashAt(x, y, 0.22) ? PALETTE.parchmentShadow : PALETTE.parchment));
}

/** A plank bridge with a rail on each side, along the high road. */
function drawBridge(set: Plot) {
  const { x, y, half } = BRIDGE;
  for (let dx = -half; dx <= half; dx++) {
    const rise = Math.round(2 * (1 - (dx / half) ** 2)), post = (dx + half) % 6 <= 1;
    for (let dy = -3; dy <= 3; dy++) set(x + dx, y + dy - rise, Math.abs(dy) === 3 ? PALETTE.ink : dx % 3 === 0 ? PALETTE.peakLight : PALETTE.mountain);
    for (const side of [-3, 3]) {
      set(x + dx, y + side - rise - 3, PALETTE.ink);
      if (post) for (let j = 1; j <= 3; j++) set(x + dx, y + side - rise - j, PALETTE.ink);
    }
  }
}
