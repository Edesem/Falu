import balance from './balance.json';
import start from './start.json';
import { NEIGHBOURS, SHUTTER_COLOURS, type HouseOptions } from './map';
import { createRng } from './rng';

export type Cell = [number, number];

/** A rectangle of tiles. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a new game's village goes: its street, the family's plot, the empty plots and the clearing around them. */
export interface VillagePlan {
  /** Street tiles, in order along the street. */
  street: Cell[];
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

/**
 * Plans the starting village from the seed alone: a street running any of four ways, sometimes with a bend,
 * the family's plot and a few empty plots beside it on either side, all placed somewhere on the map.
 */
export function planVillage(seed: number, W: number, H: number): VillagePlan {
  const rng = createRng(seed ^ 0x7a11a6e);
  const between = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));

  // The street in its own frame: east from the origin, then perhaps a turn north or south.
  const length = between(P.streetLength);
  const bend = rng() < P.bendChance;
  const first = bend ? between([3, length - 2]) : length;
  const turn = rng() < 0.5 ? 1 : -1;
  const street: { at: Cell; dir: Cell }[] = [];
  for (let i = 0; i < first; i++) street.push({ at: [i, 0], dir: [1, 0] });
  for (let j = 1; j <= length - first; j++) street.push({ at: [first - 1, turn * j], dir: [0, turn] });
  const onStreet = new Set(street.map((s) => key(s.at)));
  const streetNeighbours = ([x, y]: Cell) => NEIGHBOURS.filter(([dx, dy]) => onStreet.has(key([x + dx, y + dy]))).length;

  // Every place a plot could reach away from the street: only its front touches the street, and only one street tile.
  const candidates: Cell[][] = [];
  for (const { at, dir } of street)
    for (const side of [1, -1]) {
      const n: Cell = [-dir[1] * side, dir[0] * side];
      const cells = Array.from({ length: DEPTH }, (_, k): Cell => [at[0] + n[0] * (k + 1), at[1] + n[1] * (k + 1)]);
      if (cells.every((c, k) => !onStreet.has(key(c)) && streetNeighbours(c) === (k === 0 ? 1 : 0))) candidates.push(cells);
    }

  // The family's plot anywhere along the street, then empty plots near it, a gap apart so each keeps its fence.
  const taken = new Set<string>();
  const fits = (cells: Cell[]) =>
    cells.every(([x, y]) => !taken.has(key([x, y])) && NEIGHBOURS.every(([dx, dy]) => !taken.has(key([x + dx, y + dy]))));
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

  // Turn the whole village one of four ways, then set it down somewhere on the map.
  const quarter = Math.floor(rng() * 4);
  const rotate = ([x, y]: Cell): Cell => [[x, y], [-y, x], [-x, -y], [y, -x]][quarter] as Cell;
  const all = [...street.map((s) => s.at), ...home, ...empty.flat()].map(rotate);
  const xs = all.map((c) => c[0]);
  const ys = all.map((c) => c[1]);
  const pad = P.clearingPad;
  const w = Math.max(...xs) - Math.min(...xs) + 1 + pad * 2;
  const h = Math.max(...ys) - Math.min(...ys) + 1 + pad * 2;
  const m = P.edgeMargin;
  const cx = m + Math.floor(rng() * Math.max(1, W - 2 * m - w + 1));
  const cy = m + Math.floor(rng() * Math.max(1, H - 2 * m - h + 1));
  const shift = (c: Cell): Cell => {
    const [x, y] = rotate(c);
    return [x - Math.min(...xs) + pad + cx, y - Math.min(...ys) + pad + cy];
  };

  return {
    street: street.map((s) => shift(s.at)),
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
