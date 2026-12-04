import balance from './balance.json';
import start from './start.json';
import { NEIGHBOURS, SHUTTER_COLOURS, type HouseOptions } from './map';
import { createRng } from './rng';
import { samplePath, type Pt } from './spline';
import { tilesNearPolyline } from './paths';

export type Cell = [number, number];

/** A rectangle of tiles. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a new game's village goes: its path, the family's plot, the empty plots and the clearing around them. */
export interface VillagePlan {
  /** Control points of the village path, in order along it (world units). */
  path: [number, number][];
  /** The front tile of the family's plot, where its house stands. */
  home: Cell;
  /** Front tiles of the empty plots waiting for newcomers. */
  emptyPlots: Cell[];
  /** The level, open ground the village sits in. */
  clearing: Rect;
  /** How the family's house is built. */
  house: HouseOptions;
}

const P = start.plan;
const DEPTH = balance.map.plotDepth;
const key = ([x, y]: Cell) => `${x},${y}`;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Plans the starting village from the seed alone: a gently curved path running any of four ways, sometimes bending
 * further, the family's plot and a few empty plots beside it on either side, all placed somewhere on the map.
 * Plots are still tiles, so they are chosen against the tiles the path covers.
 */
export function planVillage(seed: number, W: number, H: number): VillagePlan {
  const rng = createRng(seed ^ 0x7a11a6e);
  const between = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));
  const range = ([lo, hi]: number[]) => lo + rng() * (hi - lo);

  // The path in its own frame: east along the middle of a row of tiles, wandering a little, perhaps drifting north or south.
  const length = between(P.streetLength);
  const count = between(P.pathPoints);
  const bend = rng() < P.bendChance;
  const turn = rng() < 0.5 ? 1 : -1;
  const drift = range(P.bendDrift);
  const local: Pt[] = Array.from({ length: count }, (_, i) => {
    const along = i / (count - 1);
    const wobble = i === 0 ? 0 : (rng() - 0.5) * P.pathWobble;
    return [0.5 + (length - 1) * along, 0.5 + wobble + (bend ? turn * drift * Math.max(0, along - 0.4) / 0.6 : 0)];
  });

  // Turn the whole village one of four ways (a quarter turn of the plane, then back onto whole tiles).
  const quarter = Math.floor(rng() * 4);
  const turned: Pt[] = local.map(([x, y]) => [[x, y], [-y, x], [-x, -y], [y, -x]][quarter] as Pt);
  const dx = -Math.floor(Math.min(...turned.map((p) => p[0])) - 1);
  const dy = -Math.floor(Math.min(...turned.map((p) => p[1])) - 1);
  const path: Pt[] = turned.map(([x, y]) => [round3(x + dx), round3(y + dy)]);

  // The tiles the path covers, in order along it, and which of them are street.
  const covered = [...tilesNearPolyline(samplePath(path, balance.paths.sampleStep), balance.paths.width / 2, 1000, 1000)];
  const street: Cell[] = covered.map((i) => [i % 1000, Math.floor(i / 1000)]);
  const onStreet = new Set(street.map(key));
  const streetNeighbours = ([x, y]: Cell) => NEIGHBOURS.filter(([ax, ay]) => onStreet.has(key([x + ax, y + ay]))).length;

  // Every place a plot could reach away from the street: only its front touches the street, and only one street tile.
  const candidates: Cell[][] = [];
  for (const at of street)
    for (const [nx, ny] of NEIGHBOURS) {
      const cells = Array.from({ length: DEPTH }, (_, k): Cell => [at[0] + nx * (k + 1), at[1] + ny * (k + 1)]);
      if (cells.every((c, k) => !onStreet.has(key(c)) && streetNeighbours(c) === (k === 0 ? 1 : 0))) candidates.push(cells);
    }

  // The family's plot anywhere along the street, then empty plots near it, a gap apart so each keeps its fence.
  const taken = new Set<string>();
  const fits = (cells: Cell[]) =>
    cells.every(([x, y]) => !taken.has(key([x, y])) && NEIGHBOURS.every(([ax, ay]) => !taken.has(key([x + ax, y + ay]))));
  const take = (cells: Cell[]) => cells.forEach((c) => taken.add(key(c)));
  const home = candidates[Math.floor(rng() * candidates.length)];
  take(home);
  const wanted = between(P.emptyPlots);
  const order = candidates
    .map((cells) => ({ cells, d: Math.hypot(cells[0][0] - home[0][0], cells[0][1] - home[0][1]) + rng() * 3 }))
    .sort((a, b) => a.d - b.d);
  const empty: Cell[][] = [];
  for (const { cells } of order) {
    if (empty.length >= wanted) break;
    if (!fits(cells)) continue;
    take(cells);
    empty.push(cells);
  }

  // Set the village down somewhere on the map, moved by whole tiles so the tiles it covers stay the same.
  const all = [...street, ...home, ...empty.flat()];
  const xs = all.map((c) => c[0]);
  const ys = all.map((c) => c[1]);
  const pad = P.clearingPad;
  const w = Math.max(...xs) - Math.min(...xs) + 1 + pad * 2;
  const h = Math.max(...ys) - Math.min(...ys) + 1 + pad * 2;
  const m = P.edgeMargin;
  const cx = m + Math.floor(rng() * Math.max(1, W - 2 * m - w + 1));
  const cy = m + Math.floor(rng() * Math.max(1, H - 2 * m - h + 1));
  const ox = pad + cx - Math.min(...xs);
  const oy = pad + cy - Math.min(...ys);
  const shift = (c: Cell): Cell => [c[0] + ox, c[1] + oy];

  return {
    path: path.map(([x, y]) => [round3(x + ox), round3(y + oy)]),
    home: shift(home[0]),
    emptyPlots: empty.map((cells) => shift(cells[0])),
    clearing: { x: cx, y: cy, w, h },
    house: {
      size: 'small',
      roof: rng() < P.shingleChance ? 'shingle' : 'thatch',
      porch: rng() < P.porchChance,
      shutters: SHUTTER_COLOURS[Math.floor(rng() * SHUTTER_COLOURS.length)],
    },
  };
}
