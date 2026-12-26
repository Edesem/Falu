import * as THREE from 'three';
import { stitches } from '../figureParts';
import { motifGrid } from '../embroidery';
import { geo, mat } from '../materials';
import { add, blend, paint, shaded, type HouseMesh, type Paint, type V2, type V3 } from './houseMesh';
import type { Surface } from './surfaces';

/*
 * Everything here is made in the frame of one wall: x along it, y up, z out of it, its face at z = 0
 * (`HouseMesh.placed` turns it to where it goes).
 */

/** A hole in a wall, by its middle, its width and its height from `y0` to `y1`. */
export interface Opening {
  x: number;
  w: number;
  y0: number;
  y1: number;
}

/** How deep doors and windows sit in the wall. */
export const REVEAL = 0.032;

const cuts = (from: number, to: number, at: number[], most: number): number[] => {
  const all = [...new Set([from, ...at.filter((v) => v > from + 1e-4 && v < to - 1e-4), to].map((v) => +v.toFixed(4)))].sort((a, b) => a - b);
  // Long stretches are cut up, so the weather can vary along them.
  return all.flatMap((v, i) => {
    if (i + 1 === all.length) return [v];
    const n = Math.ceil((all[i + 1] - v) / most);
    return Array.from({ length: n }, (_, k) => v + ((all[i + 1] - v) * k) / n);
  });
};

/** A wall from `x0` to `x1` with real holes in it, cut into one grid whose lines run right through. */
export function wall(m: HouseMesh, name: Surface, [x0, x1]: V2, [y0, y1]: V2, openings: readonly Opening[], colour: (x: number, y: number) => Paint, z = 0): void {
  const xs = cuts(x0, x1, openings.flatMap((o) => [o.x - o.w / 2, o.x + o.w / 2]), 0.22);
  const ys = cuts(y0, y1, [y0 + 0.07, y0 + 0.16, ...openings.flatMap((o) => [o.y0, o.y1])], 0.3);
  const [u, v] = [m.rand() * 3, m.rand() * 3];
  const paints = xs.map((x) => ys.map((y) => colour(x, y)));
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++) {
      const [a, b, c, d] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      if (openings.some((o) => (a + b) / 2 > o.x - o.w / 2 && (a + b) / 2 < o.x + o.w / 2 && (c + d) / 2 > o.y0 && (c + d) / 2 < o.y1)) continue;
      m.face(name, [[a, c, z], [b, c, z], [b, d, z], [a, d, z]], [[u + a, v + c], [u + b, v + c], [u + b, v + d], [u + a, v + d]], [paints[i][j], paints[i + 1][j], paints[i + 1][j + 1], paints[i][j + 1]]);
    }
  for (const o of openings) {
    const [a, b, c, d] = [o.x - o.w / 2, o.x + o.w / 2, o.y0, o.y1];
    const inner = shaded(colour(o.x, (c + d) / 2), 0.72);
    const side = (p: V3, q: V3, r: V3, s: V3, l: number) => m.face(name, [s, r, q, p], [[u, v], [u + REVEAL, v], [u + REVEAL, v + l], [u, v + l]], inner);
    const back = z - REVEAL;
    side([a, c, z], [a, d, z], [a, d, back], [a, c, back], d - c);
    side([b, c, back], [b, d, back], [b, d, z], [b, c, z], d - c);
    side([a, d, z], [b, d, z], [b, d, back], [a, d, back], b - a);
    side([a, c, back], [b, c, back], [b, c, z], [a, c, z], b - a);
  }
  m.mark('wall', [x0, y0, z - 0.01], [x1, y1, z]);
}

/** A wall of hewn logs, clay between them, their ends crossing at the corners. `odd` walls lie half a log higher than the ones they cross. */
export function logWall(m: HouseMesh, [x0, x1]: V2, [y0, y1]: V2, openings: readonly Opening[], tone: Paint, odd: boolean): void {
  wall(m, 'plaster', [x0, x1], [y0, y1], openings, (_, y) => paint('#c9b491', 0.15, y > y1 - 0.05 ? 0.6 : 0.82), -0.012);
  const thick = 0.057;
  const r = thick * 0.56;
  for (let y = y0 + (odd ? thick : thick / 2); y < y1 - 0.01; y += thick) {
    const p = shaded(blend(tone, paint('#8f8778'), m.rand() * 0.6), m.vary(0.72, 1.12));
    const holes = openings.filter((o) => y > o.y0 - r * 0.5 && y < o.y1 + r * 0.5).sort((a, b) => a.x - b.x);
    let from = x0 - 0.034 - m.rand() * 0.012;
    for (const o of [...holes, undefined]) {
      const to = o ? o.x - o.w / 2 : x1 + 0.034 + m.rand() * 0.012;
      if (to - from > 0.02) m.pole('wood', [from, y, -r * 0.55], [to, y + (m.rand() - 0.5) * 0.004, -r * 0.55], r * m.vary(0.94, 1.05), r * m.vary(0.94, 1.05), p, 6);
      if (o) from = o.x + o.w / 2;
    }
  }
}

const IRON = paint('#3a3633', 1, 0.42);

export interface Joinery {
  /** The frames' paint, and that of shutters and door. */
  frame: Paint;
  coat: Paint;
  shutters: 'boards' | 'louvres' | 'panels';
  door: 'planks' | 'panels' | 'halves';
}

/** Boards side by side, each its own thickness and shade. */
function planks(m: HouseMesh, [x0, x1]: V2, [y0, y1]: V2, z: number, thick: number, n: number, p: Paint): void {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const t = thick * m.vary(0.85, 1.15);
    m.block('wood', [x0 + (i + 0.5) * w, (y0 + y1) / 2 + (m.rand() - 0.5) * 0.002, z + t / 2], [w - 0.0022, y1 - y0, t], shaded(p, m.vary(0.86, 1.1)), 1);
  }
}

function shutter(m: HouseMesh, x: number, y: number, w: number, h: number, { shutters, coat }: Joinery): void {
  const [a, b, c, d] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2];
  if (shutters === 'boards') {
    planks(m, [a, b], [c, d], 0.003, 0.007, 3, coat);
    for (const at of [0.2, 0.8]) m.block('wood', [x, c + h * at, 0.0125], [w * 0.94, 0.013, 0.006], shaded(coat, 0.9));
    return;
  }
  const rail = 0.0125;
  for (const s of [-1, 1]) m.block('wood', [x + s * (w / 2 - rail / 2), y, 0.008], [rail, h, 0.011], coat);
  for (const at of [c + rail / 2, y, d - rail / 2]) m.block('wood', [x, at, 0.0078], [w - rail * 2, rail, 0.0106], shaded(coat, 0.96));
  if (shutters === 'panels') {
    for (const s of [-1, 1]) m.block('wood', [x, y + s * h * 0.25, 0.005], [w - rail * 2, h / 2 - rail * 1.5, 0.006], shaded(coat, 0.86));
    return;
  }
  for (const [from, to] of [[c + rail, y - rail / 2], [y + rail / 2, d - rail]]) {
    const n = 4;
    for (let i = 0; i < n; i++) m.placed([x, from + ((i + 0.5) * (to - from)) / n, 0.007], () => m.block('wood', [0, 0, 0], [w - rail * 2, ((to - from) / n) * 1.05, 0.003], shaded(coat, 0.88)), 0, 0, -0.55);
  }
}

/** A window in its opening: frame, bars, sill, glass set back, and its shutters open against the wall. */
export function windowIn(m: HouseMesh, o: Opening, j: Joinery, glass: THREE.Material, { boarded = false, stitched, shutters = true }: { boarded?: boolean; stitched?: number; shutters?: boolean } = {}): void {
  const [w, h, y] = [o.w, o.y1 - o.y0, (o.y0 + o.y1) / 2];
  const back = -REVEAL + 0.003;
  const pane = new THREE.Mesh(geo(`pane${w.toFixed(3)},${h.toFixed(3)}`, () => new THREE.PlaneGeometry(w, h)), glass);
  pane.position.set(o.x, y, back);
  m.prop(pane);
  const t = 0.013;
  for (const s of [-1, 1]) m.block('wood', [o.x + s * (w / 2 - t / 2), y, back + 0.008], [t, h, 0.016], j.frame);
  for (const at of [o.y0 + t / 2, o.y1 - t / 2]) m.block('wood', [o.x, at, back + 0.0078], [w - t * 2, t, 0.0156], j.frame);
  // Two casements of three panes.
  m.block('wood', [o.x, y, back + 0.007], [0.0085, h - t * 2, 0.013], j.frame);
  for (const at of [0.36, 0.67]) m.block('wood', [o.x, o.y0 + h * at, back + 0.005], [w - t * 2, 0.0055, 0.008], j.frame);
  // Casing round the hole and a sill that throws the rain off.
  for (const s of [-1, 1]) m.block('wood', [o.x + s * (w / 2 + 0.007), y, 0.004], [0.015, h + 0.004, 0.01], shaded(j.frame, 0.94));
  m.block('wood', [o.x, o.y1 + 0.009, 0.005], [w + 0.034, 0.017, 0.013], j.frame);
  m.placed([o.x, o.y0 - 0.006, 0.009], () => m.block('wood', [0, 0, 0], [w + 0.042, 0.012, 0.036], j.frame), 0, 0, 0.12);
  m.mark('window', [o.x - w / 2, o.y0, back], [o.x + w / 2, o.y1, 0.01]);
  if (shutters) {
    const sw = w * 0.52;
    const apart = w / 2 + 0.016 + sw / 2;
    for (const s of [-1, 1]) {
      // One hangs a little off the wall.
      m.placed([o.x + s * (w / 2 + 0.016), 0, 0.001], () => shutter(m, (s * sw) / 2, y, sw, h + 0.006, j), -s * m.vary(0, 0.16));
      for (const at of [0.2, 0.8]) m.block('wood', [o.x + s * (w / 2 + 0.013), o.y0 + h * at, 0.017], [0.02, 0.007, 0.004], IRON);
    }
    m.mark('shutters', [o.x - apart - sw / 2, o.y0, 0], [o.x + apart + sw / 2, o.y1, 0.02]);
    if (stitched !== undefined) stitch(m, o.x, y, apart, stitched);
  }
  if (boarded) for (const tilt of [0.5, -0.42]) {
    m.placed([o.x, y, 0.016 + (tilt > 0 ? 0.008 : 0)], () => m.block('wood', [0, 0, 0], [w * 1.5, 0.032, 0.009], paint('#b8a283')), 0, tilt);
    m.mark('board', [o.x - w / 2, y - 0.03, 0.01], [o.x + w / 2, y + 0.03, 0.03]);
  }
}

/** A cross-stitched motif in cream on each of a window's shutters. */
function stitch(m: HouseMesh, x: number, y: number, apart: number, seed: number): void {
  const threads = ['#f4efe4', '#e8b923'];
  const grid = motifGrid('rosette', seed % 3, threads);
  // A band of a very wide circle lies as good as flat.
  const R = 10;
  const band = { from: [-0.02, R] as [number, number], to: [0.02, R] as [number, number], front: 0.02 / R, depth: 1, repeat: 1 };
  for (const t of threads) {
    const geometry = stitches(`shutter|${seed % 3}`, grid, t, band);
    if (!geometry) continue;
    for (const s of [-1, 1]) {
      const o = new THREE.Mesh(geometry, mat(t));
      const k = 1.3;
      o.scale.setScalar(k);
      o.position.set(x + s * apart, y, 0.026 - R * k);
      m.prop(o);
      m.mark('embroidery', [x + s * apart - 0.02, y - 0.02, 0.02], [x + s * apart + 0.02, y + 0.02, 0.03]);
    }
  }
}

/** A house door in its opening: a stout frame, a leaf of boards or panels on iron hinges, a ring to pull and a worn stone to step on. */
export function doorIn(m: HouseMesh, o: Opening, j: Joinery, glass: THREE.Material, stepOut = 0.1): void {
  const back = -REVEAL + 0.002;
  const t = 0.021;
  const [a, b] = [o.x - o.w / 2 + t, o.x + o.w / 2 - t];
  const [c, d] = [o.y0 + 0.008, o.y1 - t];
  const [w, h, y] = [b - a, d - c, (c + d) / 2];
  const frame = shaded(j.frame, 0.95);
  for (const s of [-1, 1]) m.block('wood', [o.x + s * (o.w / 2 - t / 2 + 0.006), (o.y0 + o.y1) / 2, -0.008], [t + 0.012, o.y1 - o.y0, 0.05], frame);
  m.block('wood', [o.x, o.y1 - t / 2 + 0.006, -0.0075], [w, t + 0.012, 0.049], frame);
  m.block('wood', [o.x, o.y1 + 0.017, 0.008], [o.w + 0.05, 0.013, 0.05], shaded(frame, 0.9));
  const z = back + 0.004;
  if (j.door === 'planks') {
    planks(m, [a, b], [c, d], z, 0.011, 5, j.coat);
    // Ledges and a brace hold the boards together.
    for (const at of [0.16, 0.82]) m.block('wood', [o.x, c + h * at, z + 0.0155], [w * 0.95, 0.02, 0.008], shaded(j.coat, 0.92));
    m.placed([o.x, c + h * 0.49, z + 0.0145], () => m.block('wood', [0, 0, 0], [0.018, h * 0.68, 0.0065], shaded(j.coat, 0.88)), 0, 0.4);
  } else {
    const stile = 0.022;
    const top = j.door === 'halves' ? 0.6 : 0.68;
    planks(m, [a + stile, b - stile], [c, j.door === 'halves' ? c + h * top : d], z, 0.004, 3, shaded(j.coat, 0.82));
    for (const s of [-1, 1]) m.block('wood', [o.x + s * (w / 2 - stile / 2), y, z + 0.007], [stile, h, 0.014], j.coat);
    for (const at of [0.045, 0.36, top, 0.965]) m.block('wood', [o.x, c + h * at, z + 0.0066], [w - stile * 2, 0.024, 0.0132], shaded(j.coat, 0.97));
    if (j.door === 'halves') {
      const pane = new THREE.Mesh(geo(`doorPane${w.toFixed(3)}`, () => new THREE.PlaneGeometry(w - stile * 2, h * 0.36)), glass);
      pane.position.set(o.x, c + h * 0.785, z + 0.002);
      m.prop(pane);
      m.block('wood', [o.x, c + h * 0.78, z + 0.006], [0.007, h * 0.34, 0.009], j.coat);
      m.block('wood', [o.x, c + h * 0.78, z + 0.0055], [w - stile * 2, 0.006, 0.008], j.coat);
    } else {
      // Raised lozenges, as joiners liked them.
      for (const at of [0.2, 0.52, 0.825]) m.placed([o.x, c + h * at, z + 0.006], () => m.block('wood', [0, 0, 0], [0.038, 0.038, 0.007], shaded(j.coat, 1.08)), 0, Math.PI / 4);
    }
  }
  for (const at of [0.16, 0.82]) {
    m.block('wood', [a + w * 0.34, c + h * at, z + 0.021], [w * 0.7, 0.008, 0.004], IRON);
    m.pole('wood', [a - 0.002, c + h * at - 0.012, z + 0.022], [a - 0.002, c + h * at + 0.012, z + 0.022], 0.005, 0.005, IRON, 6);
  }
  // The lock plate with its ring.
  const [lx, ly] = [b - 0.02, c + h * 0.47];
  m.block('wood', [lx, ly, z + 0.0165], [0.015, 0.034, 0.004], IRON);
  const ring = Array.from({ length: 7 }, (_, i): V3 => [lx + Math.sin((i / 6) * Math.PI * 2) * 0.0095, ly - 0.011 + Math.cos((i / 6) * Math.PI * 2) * 0.0095, z + 0.023]);
  for (let i = 0; i < 6; i++) m.pole('wood', ring[i], ring[i + 1], 0.0022, 0.0022, shaded(IRON, 1.5), 4, false);
  m.mark('door', [a, c, back], [b, d, 0.012]);
  // The threshold, and a flat stone worn by feet.
  m.block('wood', [o.x, o.y0 + 0.002, -0.004], [w + 0.004, 0.014, 0.05], paint('#8f8574', 1, 0.8));
  if (stepOut > 0) m.block('stone', [o.x, o.y0 / 2 - 0.024, stepOut / 2], [o.w + 0.05, o.y0 + 0.03, stepOut], paint('#d6cfc2'));
}

/** A window box of geraniums, or of snow. */
export function flowerBox(m: HouseMesh, o: Opening, winter: boolean, colour: string): void {
  const y = o.y0 - 0.03;
  m.block('wood', [o.x, y, 0.026], [o.w * 1.02, 0.028, 0.034], paint('#7a5a3c'));
  const leaf = geo('houseLeaf', () => new THREE.IcosahedronGeometry(0.013, 0));
  const bloom = geo('houseBloom', () => new THREE.IcosahedronGeometry(0.0068, 0));
  const put = (g: THREE.BufferGeometry, c: string, x: number, h: number, z: number, k: number) => {
    const o3 = new THREE.Mesh(g, mat(c, { flat: true }));
    o3.position.set(x, h, z);
    o3.scale.set(k, k * 0.8, k);
    o3.rotation.y = m.rand() * 3;
    o3.castShadow = true;
    m.prop(o3);
  };
  for (let i = 0; i < 6; i++) {
    const x = o.x + ((i + 0.5) / 6 - 0.5) * o.w;
    put(leaf, winter ? '#6b6248' : m.pick(['#3f7a2e', '#4b8436', '#35682a']), x, y + 0.018, 0.028, winter ? 0.5 : m.vary(0.8, 1.15));
    if (!winter) for (let k = 0; k < 2; k++) put(bloom, colour, x + (m.rand() - 0.5) * 0.022, y + m.vary(0.018, 0.034), 0.038 + m.rand() * 0.006, m.vary(0.8, 1.3));
  }
  m.mark('flowers', [o.x - o.w / 2, y, 0.01], [o.x + o.w / 2, y + 0.04, 0.045]);
}

/** The front of the loft under a roof's end: a flat-topped triangle, `half` wide each way at the foot and `tip` at the top. */
export interface Gable {
  half: number;
  tip: number;
  y0: number;
  y1: number;
}

const gableTop = ({ half, tip, y0, y1 }: Gable, x: number): number => Math.min(y1, y0 + ((half - Math.abs(x)) / Math.max(1e-6, half - tip)) * (y1 - y0));

/** Upright boards with strips over their joints, two holes for the smoke and the owls. */
export function boardedGable(m: HouseMesh, g: Gable, tone: Paint): void {
  const n = Math.max(4, Math.round((g.half * 2) / 0.052));
  const w = (g.half * 2) / n;
  for (let i = 0; i < n; i++) {
    const [a, b] = [-g.half + i * w, -g.half + (i + 1) * w];
    const z = 0.004 + m.rand() * 0.004;
    const p = shaded(blend(tone, paint('#8f8778'), m.rand() * 0.55), m.vary(0.75, 1.1));
    const top = [b, a].map((x): V2 => [x, gableTop(g, x)]);
    // Where the slope's shoulder falls within a board, it is cut to it.
    for (const s of [1, -1]) if (g.tip * s > a && g.tip * s < b) top.splice(1, 0, [g.tip * s, g.y1]);
    const rim: V2[] = [[a + 0.001, g.y0], [b - 0.001, g.y0], ...top].filter(([, y], k) => k < 2 || y > g.y0 + 0.002) as V2[];
    if (rim.length >= 3) m.cutout('wood', rim, z - 0.012, 0.012, p);
    if (i && gableTop(g, a) > g.y0 + 0.03) m.block('wood', [a, (g.y0 + gableTop(g, a)) / 2 - 0.004, 0.011], [0.009, gableTop(g, a) - g.y0 - 0.008, 0.007], shaded(p, 0.86));
  }
  m.block('wood', [0, g.y0 + 0.006, 0.012], [g.half * 2 + 0.03, 0.022, 0.024], shaded(tone, 0.8));
  for (const s of [-1, 1]) if (gableTop(g, s * 0.05) > g.y0 + 0.17) {
    const hole = Array.from({ length: 8 }, (_, i): V2 => [s * 0.045 + Math.cos((i / 8) * Math.PI * 2) * 0.014, g.y0 + 0.11 + Math.sin((i / 8) * Math.PI * 2) * 0.02]);
    m.cutout('wood', hole, 0.009, 0.0075, paint('#1c1512', 1, 0.3));
  }
  m.mark('gable', [-g.half, g.y0, 0], [g.half, g.y1, 0.01]);
}

/** A plastered gable with a ledge under it, a rounded moulding along its slopes, two small openings and a medallion. */
export function plasteredGable(m: HouseMesh, g: Gable, name: Surface, coat: Paint, trim: Paint): void {
  m.face(name, [[-g.half, g.y0, 0], [g.half, g.y0, 0], [g.tip, g.y1, 0], [-g.tip, g.y1, 0]], [[0, 0], [g.half * 2, 0], [g.half + g.tip, g.y1 - g.y0], [g.half - g.tip, g.y1 - g.y0]], coat);
  for (const s of [-1, 1]) {
    const [foot, tip]: V3[] = [[s * (g.half - 0.012), g.y0, 0.004], [s * (g.tip - 0.008), g.y1 - 0.004, 0.004]];
    m.pole('plaster', foot, tip, 0.011, 0.011, trim, 6, false);
    const slot = Array.from({ length: 9 }, (_, i): V2 => (i < 7 ? [Math.cos((i / 6) * Math.PI) * 0.019, 0.03 + Math.sin((i / 6) * Math.PI) * 0.019] : [i === 7 ? -0.019 : 0.019, -0.02]));
    m.placed([s * g.half * 0.36, g.y0 + (g.y1 - g.y0) * 0.36, 0], () => {
      m.cutout('plaster', slot.map(([x, y]): V2 => [x * 1.45, y * 1.18 - 0.001]), 0, 0.006, trim);
      m.cutout('wood', slot, 0.001, 0.0065, paint('#1c1512', 1, 0.3));
    });
  }
  const y = g.y0 + (g.y1 - g.y0) * 0.62;
  m.pole('plaster', [0, y, 0], [0, y, 0.008], 0.038, 0.034, trim, 14);
  m.pole('plaster', [0, y, 0.006], [0, y, 0.013], 0.022, 0.018, coat, 12);
  m.pole('plaster', [-g.half - 0.012, g.y0, 0.008], [g.half + 0.012, g.y0, 0.008], 0.017, 0.017, trim, 6);
  m.mark('gable', [-g.half, g.y0, 0], [g.half, g.y1, 0.01]);
  m.mark('medallion', [-0.038, y - 0.038, 0], [0.038, y + 0.038, 0.013]);
  m.mark('ledge', [-g.half, g.y0 - 0.017, 0], [g.half, g.y0 + 0.017, 0.025]);
}

/** A band painted along the wall, set with lozenges if it has a second colour. */
export function paintedBand(m: HouseMesh, [x0, x1]: V2, y: number, h: number, coat: Paint, motif?: Paint): void {
  const z = 0.0018;
  const strip = (a: number, b: number, c: number, d: number, lift: number, p: Paint) => m.face('plaster', [[a, c, lift], [b, c, lift], [b, d, lift], [a, d, lift]], [[a, c], [b, c], [b, d], [a, d]], p);
  strip(x0, x1, y - h / 2, y + h / 2, z, coat);
  if (!motif) return;
  for (const s of [-1, 1]) strip(x0, x1, y + s * h * 0.5 - 0.003, y + s * h * 0.5 + 0.003, z * 2, motif);
  const n = Math.round((x1 - x0) / 0.052);
  const r = h * 0.36;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
    m.face('plaster', [[x - r, y, z * 2], [x, y - r, z * 2], [x + r, y, z * 2], [x, y + r, z * 2]], [[x - r, 0], [x, -r], [x + r, 0], [x, r]], motif);
  }
  m.mark('band', [x0, y - h / 2, 0], [x1, y + h / 2, z * 2]);
}

/** Where a post may stand: `n` places spread evenly over what of `from`..`to` no opening (its middle and half width) takes up. */
export function postSpots(from: number, to: number, openings: readonly V2[], n: number): number[] {
  const clear: [number, number][] = [];
  let at = from;
  for (const [mid, half] of [...openings].sort((a, b) => a[0] - b[0])) {
    if (mid - half > at) clear.push([at, Math.min(to, mid - half)]);
    at = Math.max(at, mid + half);
  }
  if (to > at) clear.push([at, to]);
  const length = clear.reduce((sum, [a, b]) => sum + b - a, 0);
  return Array.from({ length: n }, (_, i) => {
    let left = (i / (n - 1)) * length;
    for (const [a, b] of clear) {
      if (left <= b - a + 1e-9) return a + left;
      left -= b - a;
    }
    return to;
  });
}

/** A porch post: turned, carved with notches and a twist, or plain squared timber with a brace each way at its head. */
export function porchPost(m: HouseMesh, foot: V3, height: number, kind: 'turned' | 'carved' | 'plain', tone: Paint): void {
  const p = shaded(tone, m.vary(0.86, 1.06));
  const at = (y: number, w: number, h: number) => m.block('wood', add(foot, [0, y, 0]), [w, h, w], p, 1);
  if (kind === 'turned') {
    at(height * 0.06, 0.03, height * 0.12);
    m.turned('wood', add(foot, [0, height * 0.12, 0]), [[0, 0.011], [0.014, 0.016], [0.028, 0.011], [height * 0.35, 0.0155], [height * 0.66, 0.0105], [height * 0.69, 0.0155], [height * 0.72, 0.0105], [height * 0.74, 0.013]], p, 8);
    at(height * 0.93, 0.03, height * 0.14);
  } else if (kind === 'carved') {
    at(height / 2, 0.026, height);
    for (const k of [0.12, 0.34, 0.44, 0.56, 0.66, 0.9]) {
      at(height * k, 0.037, 0.014);
      m.mark('porchNotch', add(foot, [-0.018, height * k - 0.007, -0.018]), add(foot, [0.018, height * k + 0.007, 0.018]));
    }
    for (const k of [0.23, 0.78]) m.placed(add(foot, [0, height * k, 0]), () => m.block('wood', [0, 0, 0], [0.031, 0.031, 0.031], p), Math.PI / 4);
  } else at(height / 2, 0.028, height);
  for (const s of [-1, 1]) m.pole('wood', add(foot, [0, height - 0.075, s * 0.008]), add(foot, [0, height - 0.006, s * 0.066]), 0.0085, 0.0085, p, 4);
  m.mark('porchPost', add(foot, [-0.016, 0, -0.016]), add(foot, [0.016, height, 0.016]));
}

/** A run of flat balusters cut to a waisted outline between two rails, along x, its middle plane at z = 0. */
export function balustrade(m: HouseMesh, [x0, x1]: V2, y: number, h: number, tone: Paint, cut: boolean): void {
  if (x1 - x0 < 0.05) return;
  for (const at of [y + 0.018, y + h]) m.block('wood', [(x0 + x1) / 2, at, 0], [x1 - x0, 0.013, 0.022], shaded(tone, 0.92));
  const n = Math.max(2, Math.round((x1 - x0) / 0.04));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * w;
    const p = shaded(tone, m.vary(0.84, 1.1));
    if (!cut) {
      m.block('wood', [x, y + h / 2, 0], [0.011, h - 0.01, 0.011], p, 1);
      continue;
    }
    // Side by side their waists leave tulips and hearts between them.
    const half = w * 0.47;
    const outline: V2[] = [[0.98, 0.04], [0.98, 0.22], [0.5, 0.36], [0.9, 0.52], [0.42, 0.72], [0.98, 0.86], [0.98, 0.98]];
    m.cutout('wood', [...outline.map(([k, t]): V2 => [x + half * k, y + h * t]), ...[...outline].reverse().map(([k, t]): V2 => [x - half * k, y + h * t])], -0.004, 0.008, p);
  }
  m.mark('balustrade', [x0, y, -0.01], [x1, y + h, 0.01]);
}
