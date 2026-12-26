import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { streamTails, watersNear, type WaterNear } from '../sim/channel';
import type { GameMap, Stream } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import { freeze } from './staticMatrix';
import { waterMaterial } from './water';

/** World units between the sheet's vertices: the ground mesh's own spacing, on the same points, so the two cut each other cleanly. */
const STEP = 0.5;
/** How far past the water's edge the sheet reaches, under the bank. */
const RIM = 0.35;
/** The fastest a river runs, in world units a second, and a creek; steep water runs faster by `STEEP` for every unit it falls per unit. */
const SPEED = { river: 0.85, creek: 0.6 };
const STEEP = 2.5;
const MAX_SPEED = 1.8;

type Pt = [number, number];
type Watered = Pick<GameMap, 'width' | 'height' | 'streams' | 'regions' | 'waterLevel'>;

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Which way a stream runs at the stretch nearest a point, as far as it runs: the middle runs faster than the edges. */
function streamFlow(w: WaterNear): Pt {
  const { stream, index } = w.on!;
  // Over a few points either side, so the direction does not jump from stretch to stretch.
  const i0 = Math.max(0, index - 2);
  const i1 = Math.min(stream.points.length - 1, index + 3);
  const [a, b] = [stream.points[i0], stream.points[i1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const fall = Math.max(0, stream.levels[i0] - stream.levels[i1]) / len;
  const edge = Math.min(1, Math.max(0, 1 + w.rel / w.shelf));
  const speed = Math.min(MAX_SPEED, SPEED[stream.kind] + fall * STEEP) * (1 - 0.7 * edge * edge);
  return [((b[0] - a[0]) / len) * speed, ((b[1] - a[1]) / len) * speed];
}

/** Where a stream runs into the lake or out of it: the push it gives the lake's water, dying out as it spreads. */
function lakeFlow(map: Watered, x: number, y: number): Pt {
  const out: Pt = [0, 0];
  const push = (s: Stream, at: number, from: number, side: 1 | -1) => {
    const [mx, my] = s.points[at];
    // Only an end that lies in the lake.
    if (!watersNear(map, mx, my, 0).some((w) => !w.on && w.rel < 0)) return;
    const [px, py] = s.points[from];
    const len = Math.hypot(mx - px, my - py) || 1;
    const dir: Pt = [((mx - px) / len) * side, ((my - py) / len) * side];
    // How far into the lake from the mouth, whichever way the water goes there.
    const into = ((x - mx) * dir[0] + (y - my) * dir[1]) * side;
    const across = Math.abs((x - mx) * -dir[1] + (y - my) * dir[0]);
    const width = s.widths[at];
    const spread = width * 0.5 + Math.max(0, into) * 0.3;
    const share = Math.exp(-Math.max(0, into) / (width * 0.9)) * Math.exp(-((across / spread) ** 2)) * smoothstep(1 + into / width);
    if (share < 0.01) return;
    out[0] += dir[0] * SPEED[s.kind] * share;
    out[1] += dir[1] * SPEED[s.kind] * share;
  };
  for (const s of map.streams ?? []) {
    const n = s.points.length;
    if (n < 2) continue;
    push(s, n - 1, Math.max(0, n - 5), 1);
    push(s, 0, Math.min(n - 1, 4), -1);
  }
  return out;
}

/** The water at a point of the sheet: its surface height, and which way and how fast (units a second) it runs. */
function sheetAt(map: Watered, x: number, y: number, near: WaterNear[]): { level: number; flow: Pt } {
  let level = 0;
  let total = 0;
  const run: Pt = [0, 0];
  let running = 0;
  for (const w of near) {
    // Where waters meet the one we are deepest in counts most, and the rest fade in without a seam.
    const share = Math.exp(-4 * Math.max(-3, w.rel));
    level += w.level * share;
    total += share;
    if (!w.on) continue;
    const [fx, fy] = streamFlow(w);
    run[0] += fx * share;
    run[1] += fy * share;
    running += share;
  }
  const flow: Pt = running ? [run[0] / running, run[1] / running] : [0, 0];
  const lake = near.find((w) => !w.on);
  if (lake) {
    const still = running ? smoothstep((0.6 - lake.rel) / 1.4) : 1;
    const [lx, ly] = lakeFlow(map, x, y);
    flow[0] += (lx - flow[0]) * still;
    flow[1] += (ly - flow[1]) * still;
  }
  return { level: total ? level / total : 0, flow };
}

/** Which way the water runs at a point, in world units a second: down a river or creek, a short way into a lake, and nowhere else. */
export function flowAt(map: Watered, x: number, y: number): Pt {
  return sheetAt(map, x, y, watersNear(map, x, y, RIM + STEP)).flow;
}

/**
 * All the water of a map as one sheet: the lake, the rivers and creeks, and their run beyond the map. Every vertex lies at
 * the surface's own height and knows how deep the water under it is (`waterDepth`, negative where the sheet runs into the bank) and which
 * way it flows (`flow`). One sheet, so where waters meet nothing overlaps or flickers. Null on a map without water.
 */
export function waterGeometry(map: GameMap): THREE.BufferGeometry | null {
  // The lattice cells that could hold water, by their lower corner in steps.
  const cells = new Map<string, Pt>();
  const mark = (minX: number, minY: number, maxX: number, maxY: number) => {
    for (let j = Math.floor(minY / STEP); j <= Math.ceil(maxY / STEP); j++)
      for (let i = Math.floor(minX / STEP); i <= Math.ceil(maxX / STEP); i++) cells.set(`${i},${j}`, [i, j]);
  };
  for (const r of map.regions) {
    if (r.kind !== 'pond') continue;
    const xs = r.points.map((p) => p[0]);
    const ys = r.points.map((p) => p[1]);
    mark(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1);
  }
  for (const s of [...(map.streams ?? []), ...streamTails(map)])
    s.points.forEach(([x, y], i) => {
      const r = s.widths[i] / 2 + RIM + 2 * STEP;
      mark(x - r, y - r, x + r, y + r);
    });

  interface Vertex {
    rel: number;
    index: number;
    near: WaterNear[];
  }
  const vertices = new Map<string, Vertex>();
  const vertex = (i: number, j: number): Vertex => {
    const key = `${i},${j}`;
    let v = vertices.get(key);
    if (!v) {
      const near = watersNear(map, i * STEP, j * STEP, RIM + 2 * STEP);
      vertices.set(key, (v = { rel: Math.min(Infinity, ...near.map((w) => w.rel)), index: -1, near }));
    }
    return v;
  };
  const pos: number[] = [];
  const flow: number[] = [];
  const depth: number[] = [];
  const index: number[] = [];
  const vertexIndex = (i: number, j: number): number => {
    const v = vertex(i, j);
    if (v.index < 0) {
      v.index = depth.length;
      const [x, z] = [i * STEP, j * STEP];
      const near = v.near.length ? v.near : watersNear(map, x, z, RIM + 4 * STEP);
      const at = sheetAt(map, x, z, near);
      pos.push(x, at.level, z);
      flow.push(...at.flow);
      depth.push(at.level - terrainHeight(map, x, z));
    }
    return v.index;
  };
  for (const [i, j] of cells.values()) {
    if (![[0, 0], [0, 1], [1, 1], [1, 0]].some(([a, b]) => vertex(i + a, j + b).rel < RIM)) continue;
    const [a, b, c, d] = [vertexIndex(i, j), vertexIndex(i, j + 1), vertexIndex(i + 1, j + 1), vertexIndex(i + 1, j)];
    // Split along the same diagonal as the ground's own mesh.
    index.push(a, b, d, b, c, d);
  }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(depth.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  g.setAttribute('waterDepth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The map's water, drawn: `bed` is the texture seen through it. */
export function buildWater(map: GameMap, bed?: THREE.Texture): {
  group: THREE.Group;
  setSeason: (s: Season) => void;
  /** The sky colour the water mirrors. */
  setSky: (c: THREE.ColorRepresentation) => void;
} {
  const group = new THREE.Group();
  group.name = 'waters';
  const surface = waterMaterial(bed);
  const geometry = waterGeometry(map);
  if (geometry) {
    const mesh = new THREE.Mesh(geometry, surface.material);
    mesh.name = 'water';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  freeze(group);
  return { group, setSeason: surface.setSeason, setSky: surface.setSky };
}
