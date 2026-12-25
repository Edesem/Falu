import { plotUnbuilt } from '../sim/sites';
import { shapeHash } from '../sim/map';
import type { Season } from '../sim/calendar';
import { aabbOfObb, type Aabb, type Obb, type Pt } from '../sim/geom';
import { foundLayouts } from '../sim/neighbourLayout';
import { laidSamples } from '../sim/paths';
import type { GameState } from '../sim/state';
import { wearCells, wearGrid, wearShade } from '../sim/wear';
import { TREE_SIGMA } from './forestDensity';
import type { Feature } from './dirtyRect';

/** A short stable string for a list of numbers, rounded to a thousandth. */
function hashOf(values: readonly number[]): string {
  let h = 2166136261;
  for (const v of values) h = Math.imul(h ^ Math.round(v * 1000), 16777619) >>> 0;
  return `${values.length}.${h.toString(36)}`;
}

/** A short stable string for a path's control points. */
export function pathKey(points: readonly (readonly [number, number])[]): string {
  return hashOf(points.flat());
}

const aabbOfPoints = (points: readonly Pt[], pad = 0): Aabb => ({
  minX: Math.min(...points.map((p) => p[0])) - pad,
  minY: Math.min(...points.map((p) => p[1])) - pad,
  maxX: Math.max(...points.map((p) => p[0])) + pad,
  maxY: Math.max(...points.map((p) => p[1])) + pad,
});
const poseKey = (o: Obb) => hashOf([o.x, o.y, o.rot, o.w, o.h]);

/** Side of the blocks the trees are grouped in, so a changed tree dirties a block rather than the whole forest. */
const BLOCK = 4;
/** Side, in wear cells, of the blocks worn ground is grouped in. */
const WEAR_BLOCK = 8;

/**
 * Everything the painted ground depends on, each with the world box it can colour: the paths (by id and control points),
 * plots, the lake and clay pit, building pads and buildings, and the trees (in blocks, since the forest floor follows them).
 */
export function groundFeatures(s: GameState): Feature[] {
  const out: Feature[] = [];
  // The found neighbouring villages have lanes, plots and buildings of their own.
  const around = foundLayouts(s).map(({ layout }) => layout);
  for (const p of [...s.map.paths, ...around.flatMap((l) => l.lanes)]) {
    const line = laidSamples(p);
    if (line.length > 1) out.push({ id: `path:${p.id}`, hash: `${p.width}:${Math.floor(p.built ?? -1)}:${pathKey(p.points)}`, box: aabbOfPoints(line, p.width / 2) });
  }
  for (const p of [...s.plots, ...around.flatMap((l) => l.plots)]) out.push({ id: `plot:${p.id}`, hash: `${poseKey(p)}:${plotUnbuilt(p)}`, box: aabbOfObb(p) });
  s.map.regions.forEach((r, i) => out.push({ id: `region:${i}:${r.kind}`, hash: pathKey(r.points), box: aabbOfPoints(r.points) }));
  (s.map.streams ?? []).forEach((st, i) => out.push({ id: `stream:${i}`, hash: pathKey(st.points), box: aabbOfPoints(st.points, Math.max(...st.widths) / 2 + 1) }));
  for (const p of s.map.pads) out.push({ id: `pad:${p.ownerId}`, hash: `${poseKey(p)}:${p.level}`, box: aabbOfObb(p) });
  for (const b of [...s.buildings, ...around.flatMap((l) => l.pieces)]) out.push({ id: `building:${b.id}`, hash: `${poseKey(b)}:${'shape' in b ? shapeHash(b.shape) : 0}`, box: aabbOfObb(b) });
  const blocks = new Map<string, number[]>();
  for (const n of s.nodes) {
    if (n.kind !== 'tree') continue;
    const key = `${Math.floor(n.x / BLOCK)},${Math.floor(n.y / BLOCK)}`;
    blocks.set(key, [...(blocks.get(key) ?? []), n.id, n.x, n.y]);
  }
  for (const [key, values] of blocks) {
    const [bx, by] = key.split(',').map(Number);
    const reach = 3 * TREE_SIGMA;
    out.push({
      id: `trees:${key}`,
      hash: hashOf(values),
      box: { minX: bx * BLOCK - reach, minY: by * BLOCK - reach, maxX: (bx + 1) * BLOCK + reach, maxY: (by + 1) * BLOCK + reach },
    });
  }
  // Worn ground, in blocks; a mark hashes by its eighths, so a slow drift repaints only when it shows.
  const { cell } = wearGrid(s.map);
  const worn = new Map<string, number[]>();
  for (const c of wearCells(s)) {
    const key = `${Math.floor(c.cx / WEAR_BLOCK)},${Math.floor(c.cy / WEAR_BLOCK)}`;
    worn.set(key, [...(worn.get(key) ?? []), c.cx, c.cy, wearShade(c.level)]);
  }
  for (const [key, values] of worn) {
    const [bx, by] = key.split(',').map(Number);
    const side = WEAR_BLOCK * cell;
    out.push({ id: `wear:${key}`, hash: hashOf(values), box: { minX: bx * side - cell, minY: by * side - cell, maxX: (bx + 1) * side + cell, maxY: (by + 1) * side + cell } });
  }
  return out;
}

/** A key that changes whenever the painted ground would look different. */
export function groundSignature(s: GameState, season: Season): string {
  return season + groundFeatures(s).map((f) => `|${f.id}=${f.hash}`).join('');
}
