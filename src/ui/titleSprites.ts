import { PALETTE, type Colour, type Plot } from './mapPixels';

/** The things that stand in the title screen's landscape: mountains, trees and the village's buildings. */

/** Smooth 1D value noise, 0..1: a random value every `spacing` pixels, eased between. It repeats after `width`. */
export function smoothNoise(rng: () => number, spacing: number, width: number) {
  const pts = Array.from({ length: Math.ceil(width / spacing) + 2 }, () => rng());
  const at = (i: number) => pts[((i % pts.length) + pts.length) % pts.length];
  return (x: number) => {
    const f = x / spacing, i = Math.floor(f), t = f - i;
    const s = t * t * (3 - 2 * t);
    return at(i) * (1 - s) + at(i + 1) * s;
  };
}

export interface Mountain {
  /** The summit's column, the row the foot stands on, and the height in pixels. */
  x: number;
  base: number;
  h: number;
  /** The bare rock of the sunlit side. */
  rock?: Colour;
}

/** One side of a mountain: how far out it reaches on each row, in uneven steps (steep faces, then easy shoulders). */
function flank(rng: () => number, h: number, spread: number) {
  const out: number[] = [];
  let reach = 0, slope = spread, left = 2;
  for (let r = 0; r < h; r++) {
    if (left-- <= 0) {
      slope = spread * (0.5 + rng() * 0.8 + (r / h) * 0.4); // the foot flares out
      left = 2 + Math.floor(rng() * 5);
    }
    out.push(Math.round(reach));
    reach += slope;
  }
  return out;
}

/**
 * A rocky mountain in an ink outline, lit from the left. `snowLine` gives the row, column by column, that snow lies
 * above; it belongs to the whole range, so a high mountain gets a deep cap and a low one stays bare. The cap's lower
 * edge is torn: snow runs down the gullies to the line and stops short on the ribs between them.
 */
export function drawMountain(set: Plot, rng: () => number, m: Mountain, snowLine: (x: number) => number) {
  const top = m.base - m.h + 1, rock = m.rock ?? PALETTE.foothill;
  const left = flank(rng, m.h, 1), right = flank(rng, m.h, 0.95);
  const width = left[m.h - 1] + right[m.h - 1] + 2;
  const ribs = smoothNoise(rng, 3, width), slabs = smoothNoise(rng, 11, width);
  const torn = (x: number) => 1 + Math.round(ribs(x - m.x + width) * 7 + slabs(x - m.x + width) * 9);
  // the gullies: ink lines wandering down the lit side
  const gullies = new Set<string>();
  for (let g = 0; g < 1 + m.h / 18; g++) {
    let x = m.x - Math.floor(rng() * 3);
    const start = 3 + Math.floor(rng() * m.h * 0.6), end = Math.min(m.h - 2, start + 4 + rng() * m.h * 0.25);
    for (let r = 0; r < end; r++) {
      if (rng() < 0.62) x--;
      if (r >= start) gullies.add(`${x},${top + r}`);
    }
  }
  let crest = 0; // the crest between the lit and the shaded side zigzags down towards the viewer
  let drift = 1;
  for (let r = 0; r < m.h; r++) {
    const y = top + r;
    if (r % 4 === 3 && rng() < 0.6) drift = -drift;
    if (rng() < 0.55) crest += drift;
    crest = Math.max(-left[r] + 1, Math.min(Math.max(1, right[r] * 0.4), crest));
    for (let dx = -left[r]; dx <= right[r]; dx++) {
      const x = m.x + dx, lit = dx <= crest;
      const edge = r === 0 || dx <= -left[r] + Math.max(0, left[r] - left[r - 1] - 1) || dx >= right[r] - Math.max(0, right[r] - right[r - 1] - 1);
      let colour: Colour = lit ? rock : PALETTE.mountainShadow;
      if (y < snowLine(x) - torn(x) - (lit ? 0 : 2)) colour = lit ? PALETTE.snow : PALETTE.snowShade;
      if (edge || gullies.has(`${x},${y}`)) colour = PALETTE.ink;
      set(x, y, colour);
    }
  }
}

/** What each letter of a sprite paints; a dot paints nothing. */
const INKS: Record<string, Colour> = {
  k: PALETTE.ink, w: PALETTE.snow, s: PALETTE.snowShade, r: PALETTE.red, R: PALETTE.redHighlight, m: PALETTE.mountainShadow,
  y: PALETTE.upland, f: PALETTE.foothill, o: PALETTE.mountain, O: PALETTE.peakLight, p: PALETTE.parchment, P: PALETTE.parchmentShadow,
  g: PALETTE.forest, G: PALETTE.forestLight, d: PALETTE.forestShade, b: PALETTE.river,
};

/** Paints a sprite of odd width with its bottom row's middle on (x, y). */
function stamp(set: Plot, rows: readonly string[], x: number, y: number) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') set(x - (row.length >> 1) + i, y - rows.length + 1 + j, INKS[row[i]]);
  });
}

const PINES = [
  ['...k...', '..kGk..', '..kgk..', '.kGgdk.', '..kgk..', '.kGgdk.', 'kGggddk', '.kkkkk.', '...k...'],
  ['....k....', '...kGk...', '...kgk...', '..kGgdk..', '...kgk...', '..kGgdk..', '.kGggddk.', '..kggdk..', '.kGggddk.', 'kGgggdddk', '.kkkkkkk.', '....k....'],
];

/** A pine on (x, y): dark tiers narrowing to a point. */
export function drawPine(set: Plot, x: number, y: number, big: boolean) {
  stamp(set, PINES[big ? 1 : 0], x, y);
}

export const PIECES = ['house', 'cottage', 'church', 'mill', 'barn', 'well', 'sign', 'sheepfold', 'haystack', 'gate', 'oak'] as const;
export type PieceKind = (typeof PIECES)[number];

export interface Piece {
  kind: PieceKind;
  /** The middle of the piece and the row it stands on. */
  x: number;
  y: number;
  /** Turned to face the other way. */
  flip?: boolean;
  /** A thatched roof instead of red tiles, on a house or cottage. */
  thatch?: boolean;
  /** Smoke from the chimney of a house or cottage. */
  smoke?: boolean;
}

const SPRITES: Partial<Record<PieceKind, readonly string[]>> = {
  // a shadoof well: a forked post, the long sweep, its rope and the kerb
  well: [
    '..............kk.', '............kkOk.', '..........kkOkk..', '........kkOkk.k..', '......kkOkk...k..', '....kkOkOk....k..', '..kkOkkkOk....k..', '.kOkk..kOk....k..',
    'kmkk...kOk..kkkkk', 'kkk....kOk..kpPsk', '.......kOk..kwPsk', '.......kkk..kkkkk',
  ],
  // the village's name board under a little shingled roof, left blank
  sign: [
    '......kkkkkkk......', '...kkkrrrrrrrkkk...', '.kkrrrrrrrrrrrrmkk.', 'kmmmmmmmmmmmmmmmmmk', '.kkkkkkkkkkkkkkkkk.', '..kOkpppppppppkOk..', '..kOkpppppppppkOk..', '..kOkpppppppppkOk..',
    '..kOkPPPPPPPPPkOk..', '..kOkkkkkkkkkkkOk..', '..kOk.........kOk..', '..kOk.........kOk..', '..kkk.........kkk..',
  ],
  // sheep in a wattle pen
  sheepfold: [
    '.k...k...k...k...k...k...k.', 'kOkkkOkkkOkkkOkkkOkkkOkkkOk', 'kOk.kOk.kOk.kOk.kOk.kOk.kOk', 'k.....kkkk.........kkkk...k', 'k....kwwwwkk......kwwwwkk.k', 'k....kwwwskmk.kkkkkwwwskmkk', 'k.....kkkkkk.kwwwwkkkkkkk.k',
    'k.....k..k...kwwwskmk.k...k', 'Ok...k...k...kkkkkkkk.k..kO', 'kOkkkOkkkOkkkOkkkOkkkOkkkOk', 'OkOOOkOOOkOOOkOOOkOOOkOOOkO', 'kOkkkOkkkOkkkOkkkOkkkOkkkOk', '.k...k...k...k...k...k...k.',
  ],
  haystack: ['....k....', '...kyk...', '..kyyfk..', '.kyyfyfk.', '.kyfyyfk.', 'kyyyfyffk', 'kyfyyfyfk', 'kkkkkkkkk'],
  // a carved gate with its own shingle roof
  gate: ['..kkkkkkkkk..', '.kmmmmmmmmmk.', 'kkkkkkkkkkkkk', '.kOkOrOrOkOk.', '.kOkkkkkkkOk.', '.kOk.....kOk.', '.kOk.....kOk.', '.kOk.....kOk.', '.kkk.....kkk.'],
  oak: [
    '.....kkkkk.....', '...kkGGGggkk...', '..kGGGgggggdk..', '.kGGggggGggddk.', 'kGGgggGGgggggdk', 'kGgggggggggdddk', 'kggGGgggdgggddk', '.kggggdddggddk.', '..kkddddddddk..', '....kkkOkkkk...', '......kOk......', '......kOk......', '.....kkkkk.....',
  ],
};

interface HouseShape {
  /** Width of the gable end (odd), length of the long side, and height of the wall. */
  gable: number;
  side: number;
  wall: number;
}

const HOUSE: HouseShape = { gable: 11, side: 16, wall: 6 };
const COTTAGE: HouseShape = { gable: 9, side: 10, wall: 5 };
const BARN: HouseShape = { gable: 13, side: 16, wall: 7 };
const NAVE: HouseShape = { gable: 11, side: 17, wall: 9 };

/** The roof's colours: lit, streaked and shaded. */
type Roof = [Colour, Colour, Colour];
const TILES: Roof = [PALETTE.red, PALETTE.red, PALETTE.mountainShadow];
const THATCH: Roof = [PALETTE.upland, PALETTE.foothill, PALETTE.peakLight];

/**
 * A long village house seen from its corner: the whitewashed gable end on the left faces the viewer, the long side
 * runs off to the right under a pitched roof. Its left edge is x0 and its foot is row `ground`.
 */
function drawHouse(set: Plot, x0: number, ground: number, { gable, side, wall }: HouseShape, roof: Roof, planks = false) {
  const half = gable >> 1, cx = x0 + half, eave = ground - wall;
  const front = planks ? PALETTE.mountain : PALETTE.snow, long = planks ? PALETTE.peakLight : PALETTE.snowShade;
  for (let y = eave; y <= ground; y++)
    for (let x = x0; x < x0 + gable + side; x++) {
      const edge = x === x0 || x === x0 + gable + side - 1 || y === ground || x === x0 + gable - 1;
      const seam = planks && (x - x0) % 3 === 0 && y > eave;
      set(x, y, edge ? PALETTE.ink : seam ? PALETTE.mountainShadow : x < x0 + gable ? front : long);
    }
  // from the ridge down to the eaves; the gable widens a pixel a row and the roof's long side slides along with it
  for (let t = 0; t <= half + 1; t++) {
    const y = eave - half + t - 1;
    for (let dx = -t; dx <= t; dx++) set(cx + dx, y, Math.abs(dx) === t || t === half + 1 && Math.abs(dx) > half ? PALETTE.ink : front);
    for (let dx = t + 1; dx <= t + side; dx++) {
      const end = dx === t + side, streak = (dx + t * 3) % 5 === 0 && t % 2 === 1;
      set(cx + dx, y, end || t === 0 || t === half + 1 ? PALETTE.ink : t === half ? roof[2] : streak ? roof[1] : roof[0]);
    }
  }
}

/** A window lit from inside, one pixel wide per letter of `n`. */
const lamp = (set: Plot, x: number, y: number, w = 2) => {
  for (let i = 0; i < w; i++) for (let j = 0; j < 2; j++) set(x + i, y - j, j === 1 || w > 2 ? PALETTE.foothill : PALETTE.mountain);
};

const door = (set: Plot, x: number, ground: number, h: number) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < 2; i++) set(x + i, ground - j, PALETTE.mountainShadow);
};

const shapeOf = (kind: PieceKind) => (kind === 'house' ? HOUSE : COTTAGE);

/** The top middle of a dwelling's chimney, measured from the middle of its foot. */
const chimneyOf = ({ gable, side, wall }: HouseShape): [number, number] =>
  [gable + Math.floor(side * 0.45) + 1 - ((gable + side) >> 1), -wall - (gable >> 1) - 4];

function drawDwelling(set: Plot, x: number, y: number, shape: HouseShape, thatch: boolean) {
  const x0 = x - ((shape.gable + shape.side) >> 1), [cx, cy] = chimneyOf(shape);
  drawHouse(set, x0, y, shape, thatch ? THATCH : TILES);
  for (let j = 0; j <= 4; j++) for (let i = -1; i <= 1; i++) set(x + cx + i, y + cy + j, j === 0 || i !== 0 ? PALETTE.ink : PALETTE.snow);
  lamp(set, x0 + 2, y - 2);
  lamp(set, x0 + shape.gable - 4, y - 2);
  door(set, x0 + shape.gable + 2, y - 1, 3);
  for (let i = x0 + shape.gable + 6; i < x0 + shape.gable + shape.side - 2; i += 4) lamp(set, i, y - 2);
}

/** The church: a whitewashed tower with a tall red spire at the end of a tiled nave. */
function drawChurch(set: Plot, x: number, y: number) {
  const x0 = x - 13;
  drawHouse(set, x0 - 1, y, NAVE, TILES);
  for (let i = 0; i < 4; i++) {
    const wx = x0 + 13 + i * 3;
    for (let j = 3; j < 6; j++) set(wx, y - j, PALETTE.foothill);
  }
  const tower = 26, w = 11;
  for (let r = 0; r <= tower; r++)
    for (let i = 0; i < w; i++) {
      const edge = i === 0 || i === w - 1 || r === 0 || r === 15;
      set(x0 - 1 + i, y - r, edge ? PALETTE.ink : i > 6 ? PALETTE.snowShade : PALETTE.snow);
    }
  const cx = x0 + 4;
  for (let j = 0; j < 5; j++) for (let i = -1; i <= 1; i++) if (j < 4 || i === 0) set(cx + i, y - 1 - j, PALETTE.mountainShadow);
  for (const i of [-2, 2]) for (let j = 19; j < 23; j++) set(cx + i, y - j, PALETTE.ink); // the belfry's pair of arches
  for (let j = 9; j < 12; j++) set(cx, y - j, PALETTE.foothill);
  const spire = 17;
  for (let r = 0; r <= spire; r++) {
    const span = r === spire ? 6 : Math.floor((r / spire) ** 1.25 * 6), sy = y - tower - 1 - spire + r;
    for (let i = -span; i <= span; i++) set(cx + i, sy, Math.abs(i) === span || r === spire ? PALETTE.ink : i > 1 ? PALETTE.mountainShadow : i === -span + 1 ? PALETTE.redHighlight : PALETTE.red);
  }
  const tip = y - tower - 1 - spire;
  for (let j = 1; j <= 5; j++) set(cx, tip - j, PALETTE.ink);
  set(cx - 1, tip - 4, PALETTE.ink);
  set(cx + 1, tip - 4, PALETTE.ink);
}

const MILL_TALL = 19;

/** A tower windmill like the game's: whitewashed and tapering, with a thatched cap. `drawMotion` adds the sails. */
function drawMill(set: Plot, x: number, y: number) {
  for (let r = 0; r <= MILL_TALL; r++) {
    const span = 6 - Math.floor((r / MILL_TALL) * 2.4);
    for (let i = -span; i <= span; i++) set(x + i, y - r, Math.abs(i) === span || r === 0 ? PALETTE.ink : r < 3 ? PALETTE.parchmentShadow : i > 1 ? PALETTE.snowShade : PALETTE.snow);
  }
  door(set, x - 1, y - 1, 5);
  set(x - 3, y - 9, PALETTE.ink);
  for (let r = 0; r <= 6; r++) {
    const cy = y - MILL_TALL - 7 + r, span = r === 6 ? 5 : r;
    for (let i = -span; i <= span; i++) set(x + i, cy, Math.abs(i) === span || r === 6 ? PALETTE.ink : i > 1 ? PALETTE.peakLight : (i + r) % 3 === 0 ? PALETTE.foothill : PALETTE.upland);
  }
}

/** Steps in one full loop of the moving parts: the smoke's whole drift, and two quarter turns of the sails. */
export const LOOP = 48;

/** The mill's four sails, turned `step` steps: each a spar from the hub with cloth on its trailing side. */
function drawSails(set: Plot, { x, y }: Piece, step: number) {
  const hx = x - 1, hy = y - MILL_TALL + 1, reach = 18;
  const turn = Math.PI / 4 + (step / LOOP) * Math.PI;
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++)
      for (let q = 0; q < 4; q++) {
        const a = turn + (q * Math.PI) / 2, ux = Math.cos(a), uy = Math.sin(a);
        const along = dx * ux + dy * uy, across = dy * ux - dx * uy;
        if (along < 0 || along > reach || across < -0.6 || across > 4.4) continue;
        const spar = across <= 0.6;
        if (!spar && along < 5) continue;
        const rim = across > 3.4 || along < 6 || along > reach - 1;
        const seam = Math.floor(along) % 4 === 0;
        set(hx + dx, hy + dy, spar || rim ? PALETTE.ink : seam ? PALETTE.parchmentShadow : PALETTE.snow);
      }
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) set(hx + i, hy + j, i || j ? PALETTE.ink : PALETTE.peakLight);
}

const PUFFS = 4;

/** Puffs of chimney smoke from (x, y): they swell as the wind takes them up and to the right, then thin out. */
function drawSmoke(set: Plot, x: number, y: number, step: number) {
  for (let i = 0; i < PUFFS; i++) {
    const age = (i / PUFFS + step / LOOP) % 1;
    const cx = x + Math.round(13 * age ** 1.4), cy = y - 1 - Math.round(15 * age);
    const r = age < 0.8 ? 0.8 + age * 2.1 : 2.5 * (1 - age) * 5;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dy) <= r) set(cx + dx, cy + dy, dy > r / 3 ? PALETTE.snowShade : PALETTE.snow);
  }
}

/** Draws the part of a piece that moves, at a step of the loop: a mill's sails, or the smoke of a lived-in house. */
export function drawMotion(set: Plot, piece: Piece, step: number) {
  if (piece.kind === 'mill') return drawSails(set, piece, step);
  if (!piece.smoke) return;
  const [dx, dy] = chimneyOf(shapeOf(piece.kind));
  // one wind for the whole village, whichever way a house faces
  drawSmoke(set, piece.x + (piece.flip ? -dx : dx), piece.y + dy - 1, step);
}

/** Draws the still part of one piece of the village, standing on its row. */
export function drawVillagePiece(plot: Plot, { kind, x, y, flip, thatch = false }: Piece) {
  const set: Plot = flip ? (px, py, c) => plot(2 * x - px, py, c) : plot;
  const sprite = SPRITES[kind];
  if (sprite) return stamp(set, sprite, x, y);
  if (kind === 'church') return drawChurch(set, x, y);
  if (kind === 'mill') return drawMill(set, x, y);
  if (kind === 'barn') {
    const x0 = x - ((BARN.gable + BARN.side) >> 1);
    drawHouse(set, x0, y, BARN, THATCH, true);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) set(x0 + 4 + i, y - 1 - j, i === 2 ? PALETTE.ink : PALETTE.mountainShadow);
    return;
  }
  drawDwelling(set, x, y, shapeOf(kind), thatch);
}
