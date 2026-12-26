import type { Crossing } from './crossings';
import type { GameMap } from './map';
import { inWater } from './world';

/**
 * Which ground hangs together: a river may cut the map in two, and then no search for a way over it can succeed until someone
 * builds a bridge. Finding that out by searching takes a very long time, so this asks the water alone, ahead of any search.
 */

type Pt = readonly [number, number];

/** Spacing of the spots looked at (for sampling only), well under the width of the narrowest creek. */
const STEP = 0.5;
/** How far from a spot the dry ground beside it may be: someone may stand at the waterside or a step into it. */
const BESIDE = 1;

interface Land {
  streams: GameMap['streams'];
  regions: GameMap['regions'];
  water: number;
  cols: number;
  rows: number;
  /** The piece of land each spot is on, from 1; 0 in the water. */
  piece: Int32Array;
  count: number;
}

const lands = new WeakMap<GameMap, Land>();
const joined = new WeakMap<Land, { crossings: readonly Crossing[]; root: Int32Array }>();

/** The map's pieces of land, made once and kept until its water is replaced. */
function landOf(map: GameMap): Land {
  const water = (map.streams?.length ?? 0) * 1000 + map.regions.length;
  const kept = lands.get(map);
  if (kept && kept.streams === map.streams && kept.regions === map.regions && kept.water === water) return kept;
  const cols = Math.floor(map.width / STEP) + 1;
  const rows = Math.floor(map.height / STEP) + 1;
  const piece = new Int32Array(cols * rows).fill(-1);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (inWater(map, i * STEP, j * STEP)) piece[j * cols + i] = 0;
  let count = 0;
  const todo: number[] = [];
  for (let start = 0; start < piece.length; start++) {
    if (piece[start] >= 0) continue;
    piece[start] = ++count;
    todo.push(start);
    for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
      const x = at % cols;
      const y = (at - x) / cols;
      // Slanting neighbours count too: two pieces are apart only when there is no doubt.
      for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(cols - 1, x + 1); i++) {
          const k = j * cols + i;
          if (piece[k] >= 0) continue;
          piece[k] = count;
          todo.push(k);
        }
    }
  }
  const land: Land = { streams: map.streams, regions: map.regions, water, cols, rows, piece, count };
  lands.set(map, land);
  return land;
}

/** The pieces of land within `BESIDE` of a point. */
function piecesBeside(land: Land, x: number, y: number): number[] {
  const out: number[] = [];
  for (let j = Math.max(0, Math.ceil((y - BESIDE) / STEP)); j <= Math.min(land.rows - 1, Math.floor((y + BESIDE) / STEP)); j++)
    for (let i = Math.max(0, Math.ceil((x - BESIDE) / STEP)); i <= Math.min(land.cols - 1, Math.floor((x + BESIDE) / STEP)); i++) {
      const p = land.piece[j * land.cols + i];
      if (p && !out.includes(p)) out.push(p);
    }
  return out;
}

/** The pieces of land joined up by the crossings: for each piece, the one that stands for all it is joined to. */
function rootsOf(land: Land, crossings: readonly Crossing[]): Int32Array {
  const kept = joined.get(land);
  if (kept?.crossings === crossings) return kept.root;
  const root = Int32Array.from({ length: land.count + 1 }, (_, i) => i);
  const find = (p: number) => {
    while (root[p] !== p) p = root[p];
    return p;
  };
  for (const c of crossings) {
    const met: number[] = [];
    for (let d = -c.length / 2 - STEP; d <= c.length / 2 + STEP; d += STEP / 2) met.push(...piecesBeside(land, c.x + Math.cos(c.angle) * d, c.y + Math.sin(c.angle) * d));
    for (const p of met) root[find(p)] = find(met[0]);
  }
  for (let p = 1; p <= land.count; p++) root[p] = find(p);
  joined.set(land, { crossings, root });
  return root;
}

/**
 * Whether the water leaves any way between two points, over dry land and the crossings. Only a "no" is certain: buildings and
 * trees are not looked at, and a spot far out in the water is not judged.
 */
export function landJoins(map: GameMap, crossings: readonly Crossing[], from: Pt, to: Pt): boolean {
  if (!map.streams?.length && !map.regions.some((r) => r.kind === 'pond')) return true;
  const land = landOf(map);
  if (land.count < 2) return true;
  const a = piecesBeside(land, from[0], from[1]);
  const b = piecesBeside(land, to[0], to[1]);
  if (!a.length || !b.length) return true;
  const root = rootsOf(land, crossings);
  return a.some((p) => b.some((q) => root[p] === root[q]));
}
