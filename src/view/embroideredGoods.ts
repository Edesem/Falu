/**
 * The embroidery workshop's goods: stitched cloths under its windows and a pillow with a stitched end on a bench by its
 * door (design doc, Art direction), in the motifs and threads of the village's largest people.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { styleOf } from '../sim/regionalStyles';
import { activeFamilies, type Culture, type GameState } from '../sim/state';
import { COSTUMES } from './costume';
import { motifGrid, type Motif } from './embroidery';
import { stitches } from './figureParts';
import { box, geo, mat, part } from './materials';

/** Whose patterns a people without any of its own stitches. */
const PLAIN = 'hungarian';
/** Kalotaszeg free-drawn work is one colour a piece, with no birds (https://mek.oszk.hu/02100/02115/html/2-1809.html). */
const ONE_COLOUR = 'hungarian-kalotaszeg';
const LINEN = '#e6dfcd';
const BENCH_WOOD = '#8a6a45';

/** The first of the most frequent. Families stand in the order they came, so a tie goes to the founders'. */
function commonest<T>(all: T[]): T | undefined {
  const count = (x: T) => all.filter((y) => y === x).length;
  return all.reduce<T | undefined>((best, x) => (best === undefined || count(x) > count(best) ? x : best), undefined);
}

/**
 * The costume file (see `costume.ts`) the workshop stitches from: that of the people with the most families, the
 * Hungarians counted as one people and then by their commonest style.
 */
export function villageStitchers(s: GameState): string {
  const active = activeFamilies(s);
  const most = commonest(active.map((f) => f.culture));
  const count = (c: Culture) => active.filter((f) => f.culture === c).length;
  // Looked for among every family that ever came, so the founders' people still wins a tie when a founder has left.
  const people = s.families.find((f) => most && count(f.culture) === count(most))?.culture ?? PLAIN;
  // Their styles in the order they first came, so a tie goes the same way.
  const styles = s.families.filter((f) => f.culture === people).map((f) => styleOf(s, f));
  const living = active.filter((f) => f.culture === people).map((f) => styleOf(s, f));
  const style = commonest([...new Set(styles)].flatMap((x) => living.filter((y) => y === x)));
  const key = style ? `${people}-${style}` : people;
  return COSTUMES[key]?.patterns.length ? key : PLAIN;
}

/** The motif and threads of one piece; `i` tells the pieces apart. */
function piece(key: string, i: number): { motif: Motif; seed: number; threads: string[] } {
  const { patterns, palettes } = COSTUMES[key]?.patterns.length ? COSTUMES[key] : COSTUMES[PLAIN];
  const motifs = (key === ONE_COLOUR ? patterns.filter((m) => m !== 'bird') : patterns) as Motif[];
  const stitch = palettes!.stitch;
  // The Kalotaszeg file's first two threads are its red and its black.
  return { motif: motifs[i % motifs.length], seed: i % 3, threads: key === ONE_COLOUR ? [stitch[i % 2]] : stitch };
}

/** The stitched end of the pillow. */
export const pillowEnd = (key: string) => piece(key, 0);

/** A square of cross-stitch `size` wide, lying flat in `g`'s own xy plane, facing +z. */
function stitched(g: THREE.Object3D, { motif, seed, threads }: ReturnType<typeof piece>, size: number, on: 'cloth' | 'pillow'): void {
  const grid = motifGrid(motif, seed, threads);
  // A band of a very wide circle lies as good as flat.
  const R = 10;
  const band = { from: [-size / 2, R] as [number, number], to: [size / 2, R] as [number, number], front: size / 2 / R, depth: 1, repeat: 1 };
  for (const thread of new Set(threads)) {
    const geometry = stitches(`goods|${motif}|${seed}|${threads.join()}`, grid, thread, band);
    if (!geometry) continue;
    const m = part(g, geometry, mat(thread), 0, 0, -R);
    m.name = 'embroidery';
    m.userData.piece = on;
  }
}

function holder(g: THREE.Object3D, x: number, y: number, z: number, rotX = 0, rotY = 0): THREE.Group {
  const h = new THREE.Group();
  h.position.set(x, y, z);
  h.rotation.set(rotX, rotY, 0);
  g.add(h);
  return h;
}

/** A linen cloth hung on a rod flat against a wall, its face turned `rotY`; `g`'s origin is on the wall. */
function cloth(g: THREE.Object3D, key: string, i: number): void {
  const p = piece(key, i);
  part(g, box(0.1, 0.108, 0.008), mat(LINEN), 0, 0, 0.004);
  part(g, box(0.112, 0.006, 0.012), mat(BENCH_WOOD), 0, 0.053, 0.006);
  part(g, box(0.1, 0.006, 0.01), mat(p.threads[0]), 0, -0.047, 0.005);
  stitched(holder(g, 0, 0.004, 0.009), p, 0.086, 'cloth');
}

/** A bench against the front wall (at `wall`, which faces -z) with a pillow on it, its stitched end outward of the door. */
function pillowBench(g: THREE.Object3D, key: string, x: number, wall: number): void {
  const z = wall - 0.048;
  const seatTop = 0.085;
  const wood = mat(BENCH_WOOD, { map: 'planks' });
  const bench = holder(g, x, 0, z);
  bench.name = 'bench';
  part(bench, box(0.19, 0.016, 0.09), wood, 0, seatTop - 0.008, 0).name = 'seat';
  for (const s of [-1, 1]) part(bench, box(0.018, seatTop - 0.016, 0.07), wood, s * 0.072, (seatTop - 0.016) / 2, 0);
  const pillow = holder(g, x, seatTop, z + 0.014);
  pillow.name = 'pillow';
  // Plumped up against the wall, so that its end is seen.
  const [w, h, d, r] = [0.17, 0.09, 0.056, 0.014];
  part(pillow, geo('goodsPillow', () => new RoundedBoxGeometry(w, h, d, 3, r)), mat(LINEN), 0, h / 2, 0);
  const end = pillowEnd(key);
  // The end band on the pillow's flat face: a border of thread either side of the motif.
  for (const at of [0.003, w / 2 - r + 0.002]) part(pillow, box(0.004, h - 2 * r, 0.002), mat(end.threads[0]), at, h / 2, -d / 2);
  stitched(holder(pillow, 0.038, h / 2, -d / 2 - 0.001, 0, Math.PI), end, h - 2 * r, 'pillow');
}

/** The cloths under the workshop's windows (at `windows` along its side walls, `hw` out) and the pillow by its door. */
export function embroideredGoods(g: THREE.Object3D, key: string, hw: number, len: number, windows: number[]): void {
  windows.forEach((z, i) => {
    for (const side of [-1, 1]) {
      const h = holder(g, side * hw, 0.074, z, 0, (side * Math.PI) / 2);
      cloth(h, key, i + (side > 0 ? 0 : 1));
    }
  });
  pillowBench(g, key, 0.155, -len / 2);
}
