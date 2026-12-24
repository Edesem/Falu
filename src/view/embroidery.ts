/**
 * Cross-stitch motifs made from a few rules (design doc, Art direction: "embroidery is grid-based, which suits code
 * perfectly"). A motif is a square grid of stitches, the same left and right, in a palette's colours; a seed varies its
 * proportions. Pure: no three.js, no DOM.
 */
import { hash2 } from './noise';

export const MOTIFS = ['rosette', 'tulip', 'pomegranate', 'bird'] as const;
export type Motif = (typeof MOTIFS)[number];

/** Stitches along each side: odd, so there is a middle column. */
export const STITCHES = 13;
const MID = (STITCHES - 1) / 2;

export type Grid = (string | null)[][];

/** Which of `n` choices a seed takes for one feature of a motif. */
const choose = (seed: number, salt: number, n: number) => Math.floor(hash2(seed, salt, 57) * n);

/** A grid drawn on its left half and middle: every stitch is mirrored. */
function halfGrid() {
  const grid: Grid = Array.from({ length: STITCHES }, () => Array<string | null>(STITCHES).fill(null));
  const stitch = (x: number, y: number, colour: string) => {
    grid[y][x] = colour;
    grid[y][STITCHES - 1 - x] = colour;
  };
  return { grid, stitch };
}

/** An eight-petalled star: each stitch depends only on how far it is along and across from the middle. */
function rosette(seed: number, [a, b, c]: string[]): Grid {
  const { grid, stitch } = halfGrid();
  const long = 4 + choose(seed, 1, 3);
  const short = 3 + choose(seed, 2, 2);
  const [core, petal, leaf] = choose(seed, 3, 2) ? [c, a, b] : [a, a, b];
  const tip = choose(seed, 4, 2) ? c : petal;
  for (let y = 0; y < STITCHES; y++) {
    for (let x = 0; x <= MID; x++) {
      const [along, across] = [Math.max(MID - x, Math.abs(y - MID)), Math.min(MID - x, Math.abs(y - MID))];
      if (along <= 1) {
        // In one colour the centre is left open, or the star reads as a blot.
        if (b !== a || c !== a) stitch(x, y, core);
      }
      else if (along <= long && across <= (along < long ? 1 : 0)) stitch(x, y, along === long ? tip : petal);
      else if (along <= short && along - across <= 1) stitch(x, y, leaf);
    }
  }
  return grid;
}

/** A three-pointed tulip on its stem, with a leaf either side. */
function tulip(seed: number, [a, b, c]: string[]): Grid {
  const { grid, stitch } = halfGrid();
  const top = 1 + choose(seed, 1, 2);
  const flare = 2 + choose(seed, 2, 2);
  for (let y = top; y <= 6; y++) {
    const half = y === 6 ? 1 : y === 5 ? 2 : flare;
    for (let x = MID - half; x <= MID; x++) {
      // Above the cup only the three points stand.
      if (y >= top + 2 || x === MID || x === MID - flare) stitch(x, y, a);
    }
  }
  stitch(MID, 4, c);
  stitch(MID, 5, c);
  for (let y = 7; y < STITCHES; y++) stitch(MID, y, b);
  const leafY = 10 + choose(seed, 3, 2);
  const reach = 3 + choose(seed, 4, 2);
  for (let i = 1; i <= reach; i++) {
    const y = leafY - Math.floor((i * 2) / 3);
    stitch(MID - i, y, b);
    if (i < reach) stitch(MID - i, y - 1, b);
  }
  if (choose(seed, 5, 2)) stitch(MID - reach, leafY - Math.floor((reach * 2) / 3) - 1, c);
  return grid;
}

/** A crowned pomegranate full of seeds, with leaves under it. */
function pomegranate(seed: number, [a, b, c]: string[]): Grid {
  const { grid, stitch } = halfGrid();
  const r = 3 + choose(seed, 1, 3) * 0.4;
  const middle = 6;
  const every = 2 + choose(seed, 2, 2);
  for (let y = 0; y < STITCHES; y++) {
    for (let x = 0; x <= MID; x++) {
      const d = Math.hypot(MID - x, y - middle);
      const isSeed = d <= r - 1.2 && (MID - x + y) % every === 0;
      // In one colour the seeds are the cloth showing through.
      if (d <= r && !(isSeed && c === a)) stitch(x, y, isSeed ? c : a);
    }
  }
  const crown = middle - Math.floor(r) - 1;
  stitch(MID, crown, a);
  stitch(MID - 2, crown, choose(seed, 3, 2) ? c : a);
  stitch(MID - 1, crown + 1, a);
  const foot = middle + Math.floor(r) + 1;
  for (let i = 0; i <= 2 + choose(seed, 4, 2); i++) {
    stitch(MID - i, foot + (i > 1 ? 0 : 1), b);
    if (i > 1) stitch(MID - i - 1, foot - 1, b);
  }
  stitch(MID, foot, b);
  return grid;
}

/** The left bird of a facing pair, with half the sprig between them: a the bird, b the sprig, c beak, wing and feet. */
const BIRD = [
  '.......',
  '......c',
  '.....cc',
  '...aa.b',
  '..aaacb',
  '...a..b',
  '..aaa.b',
  '.aaaa.b',
  'aawwa.b',
  'a.aaa.b',
  '...c..b',
  '..cc..b',
  '....bbb',
];

function bird(seed: number, [a, b, c]: string[]): Grid {
  const { grid, stitch } = halfGrid();
  const colours: Record<string, string> = { a, b, c, w: choose(seed, 1, 2) ? b : c };
  BIRD.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && stitch(x, y, colours[ch])));
  // A longer tail, a second pair of leaves on the sprig, or a crest.
  if (choose(seed, 2, 2)) stitch(0, 10, a);
  if (choose(seed, 3, 2)) stitch(MID - 1, 7, b);
  if (choose(seed, 4, 2)) stitch(3, 2, c);
  return grid;
}

const DRAW: Record<Motif, (seed: number, palette: string[]) => Grid> = { rosette, tulip, pomegranate, bird };

/** The motif as a grid of colours, `null` where the cloth shows. A palette of one or two colours repeats them. */
export function motifGrid(motif: Motif, seed: number, palette: string[]): Grid {
  const [a, b = a, c = a] = palette;
  return DRAW[motif](seed, [a, b, c]);
}
