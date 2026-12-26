import * as THREE from 'three';
import type { Season } from '../../sim/calendar';
import { box, cyl, geo, mat, part } from '../materials';
import { SNOW } from '../roofs';
import { add, paint, shaded, sub, unit, type HouseMesh, type Paint, type V2, type V3 } from './houseMesh';

/** A small orchard tree in the yard: bare in winter, blossom in spring, fruit from summer. */
export function fruitTree(x: number, z: number, season: Season, fruit: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'fruitTree';
  part(g, cyl(0.014, 0.022, 0.2, 6), mat('#5a4030'), x, 0.1, z);
  const leaf = season === 'winter' ? null : season === 'autumn' ? '#b08a3a' : '#4b7a33';
  if (leaf) part(g, geo('decorCrown', () => new THREE.IcosahedronGeometry(0.12, 1)), mat(leaf, { flat: true }), x, 0.27, z);
  else part(g, geo('decorCrownBare', () => new THREE.IcosahedronGeometry(0.1, 0)), mat(SNOW, { flat: true }), x, 0.27, z);
  const dot = season === 'spring' ? '#f6e4ea' : season === 'winter' ? null : fruit;
  if (!dot) return g;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    part(g, geo('decorFruit', () => new THREE.IcosahedronGeometry(0.014, 0)), mat(dot, { flat: true }), x + Math.cos(a) * 0.1, 0.25 + (i % 2) * 0.05, z + Math.sin(a) * 0.1);
  }
  return g;
}

/** Washing on a line between two posts: cloths in the culture's colours (white linen, red for Hungarians and Romanians). */
export function washingLine(x0: number, x1: number, z: number, cloths: string[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'washingLine';
  for (const x of [x0, x1]) part(g, cyl(0.01, 0.012, 0.22, 5), mat('#6b4a2e'), x, 0.11, z);
  part(g, box(x1 - x0, 0.004, 0.004), mat('#efe4c8'), (x0 + x1) / 2, 0.2, z);
  cloths.forEach((c, i) => {
    const w = 0.06;
    part(g, box(w, 0.09, 0.006), mat(c, { side: THREE.DoubleSide }), x0 + ((i + 0.7) * (x1 - x0)) / (cloths.length + 0.4), 0.15, z);
  });
  return g;
}

export type WellKind = 'sweep' | 'windlass';

const RING = { r: 0.105, h: 0.155, thick: 0.034 };
const OAK = paint('#a59a8c', 1, 1.6);
const IRON = paint('#4a4744', 1, 0.6);

/** A ring of rough stones in courses, open in the middle, with oak boards round its rim. */
function wellRing(m: HouseMesh, winter: boolean): void {
  const courses = 4;
  const n = 11;
  const { r, h, thick } = RING;
  for (let c = 0; c < courses; c++) {
    const [y0, y1] = [c === 0 ? -0.08 : (c * h) / courses, ((c + 1) * h) / courses - 0.002];
    for (let i = 0; i < n; i++) {
      const a = ((i + (c % 2) / 2) / n) * Math.PI * 2;
      const out = m.vary(-0.004, 0.006);
      m.placed([0, 0, 0], () => m.block('stone', [0, (y0 + y1) / 2, r - thick / 2 + out], [((2 * Math.PI * r) / n) * m.vary(0.94, 1.02), y1 - y0, thick], paint('#e2dccf', 1, m.vary(0.72, 1.08)), 0), a, 0, 0);
    }
  }
  // The packing behind the stones, so no light comes through their joints.
  m.pole('stone', [0, -0.08, 0], [0, h, 0], r - thick * 0.6, r - thick * 0.6, paint('#8d857a', 1, 0.6), n * 2, false);
  const rim = 8;
  for (let i = 0; i < rim; i++) m.placed([0, h, 0], () => m.block('wood', [0, 0.006, r - 0.014], [(2 * Math.PI * (r + 0.008)) / rim, 0.014, 0.05], shaded(OAK, m.vary(0.72, 0.95)), 0), ((i + 0.5) / rim) * Math.PI * 2);
  m.mark('wellRing', [-r, 0, -r], [r, h, r]);
  // Dark water a little way down, frozen over in winter.
  const water = new THREE.Mesh(geo('wellWater', () => new THREE.CircleGeometry(RING.r - 0.02, 14)), mat(winter ? '#c3d2dc' : '#18242b', { rough: 0.15 }));
  water.position.set(0, 0.03, 0);
  water.rotation.x = -Math.PI / 2;
  m.prop(water);
}

/** A bucket of staves with two hoops, hanging by its handle. */
function bucket(m: HouseMesh, x: number, y: number, z: number): void {
  const n = 8;
  for (let i = 0; i < n; i++) m.placed([x, y, z], () => m.block('wood', [0, 0.027, 0.0225], [0.0195, 0.054, 0.006], shaded(OAK, m.vary(0.6, 0.85)), 1), (i / n) * Math.PI * 2);
  m.pole('wood', [x, y + 0.002, z], [x, y + 0.008, z], 0.022, 0.022, shaded(OAK, 0.5), n);
  for (const h of [0.012, 0.042]) m.pole('stone', [x, y + h, z], [x, y + h + 0.005, z], 0.0275, 0.0275, IRON, n, false);
  for (const s of [-1, 1]) m.pole('stone', [x + s * 0.024, y + 0.05, z], [x, y + 0.082, z], 0.0025, 0.0025, IRON, 4, false);
  m.mark('bucket', [x - 0.028, y, z - 0.028], [x + 0.028, y + 0.055, z + 0.028]);
}

/** A hollowed log on two stones, for the animals. */
function trough(m: HouseMesh, at: V3, turn: number): void {
  m.placed(at, () => {
    const tone = shaded(OAK, 0.8);
    const l = 0.32;
    for (const s of [-1, 1]) m.block('stone', [s * 0.1, 0.01, 0], [0.05, 0.07, 0.09], paint('#d2cabc', 1, 0.85));
    m.block('wood', [0, 0.056, 0], [l, 0.022, 0.09], tone, 0);
    for (const s of [-1, 1]) {
      m.block('wood', [0, 0.085, s * 0.041], [l, 0.05, 0.015], shaded(tone, m.vary(0.9, 1.05)), 0);
      m.block('wood', [s * (l / 2 - 0.012), 0.083, 0], [0.022, 0.044, 0.07], shaded(tone, 0.85), 2);
    }
    m.block('stone', [0, 0.092, 0], [l - 0.05, 0.002, 0.068], paint('#2c3a40', 1, 0.5));
  }, turn);
}

/** The long pole on a forked trunk that lifts the bucket by its weighted butt, as in every plains and hill village. */
function sweep(m: HouseMesh): void {
  const foot: V3 = [0.3, 0, -0.14];
  const fork = 0.66;
  const tone = shaded(OAK, 0.82);
  m.pole('wood', add(foot, [0, -0.08, 0]), add(foot, [0, fork, 0]), 0.026, 0.02, tone, 8);
  const along = unit([-foot[0], 0, -foot[2]]);
  const across: V3 = [-along[2], 0, along[0]];
  for (const s of [-1, 1]) m.pole('wood', add(foot, [0, fork - 0.03, 0]), add(add(foot, [0, fork + 0.09, 0]), across, s * 0.032), 0.015, 0.011, tone, 6);
  const reach = Math.hypot(foot[0], foot[2]);
  const pivot = add(foot, [0, fork + 0.05, 0]);
  m.pole('wood', add(pivot, across, -0.036), add(pivot, across, 0.036), 0.006, 0.006, IRON, 5);
  const rise = 0.95;
  const tip: V3 = [0, pivot[1] + reach * rise, 0];
  const butt = add(pivot, unit(sub(tip, pivot)), -0.42);
  m.pole('wood', butt, tip, 0.021, 0.009, shaded(OAK, 0.95), 7);
  // A log lashed under the butt as the weight.
  const at = (k: number) => add(butt, sub(tip, butt), k);
  m.pole('wood', add(at(0.02), [0, -0.035, 0]), add(at(0.24), [0, -0.035, 0]), 0.03, 0.026, shaded(OAK, 0.62), 7);
  for (const k of [0.07, 0.19]) m.pole('stone', add(at(k), [0, 0.022, 0]), add(at(k), [0, -0.064, 0]), 0.031, 0.031, paint('#8a7550', 1, 0.6), 6, false);
  const hang = 0.24;
  m.pole('wood', tip, [0, hang + 0.08, 0], 0.005, 0.006, shaded(OAK, 0.9), 5);
  bucket(m, 0, hang, 0);
  m.mark('sweepPole', butt, tip);
}

/** Two posts, a drum with its crank, and a little shingled roof that keeps the leaves out. */
function windlass(m: HouseMesh): void {
  const [half, top, ridge] = [0.125, 0.5, 0.655];
  const tone = shaded(OAK, 0.8);
  for (const s of [-1, 1]) {
    m.block('wood', [s * half, top / 2 - 0.04, 0], [0.03, top + 0.08, 0.034], shaded(tone, m.vary(0.9, 1.05)), 1);
    for (const z of [-1, 1]) m.pole('wood', [s * half, top - 0.1, 0], [s * half, top + 0.005, z * 0.09], 0.009, 0.009, tone, 5);
    m.block('wood', [s * half, top + 0.006, 0], [0.03, 0.026, 0.27], tone, 2);
    m.cutout('wood', [[-0.125, top + 0.015], [0.125, top + 0.015], [0, ridge - 0.01]], 0, 0.001, tone);
  }
  m.pole('wood', [-half, 0.36, 0], [half + 0.05, 0.36, 0], 0.011, 0.011, IRON, 6);
  m.pole('wood', [-half + 0.03, 0.36, 0], [half - 0.03, 0.36, 0], 0.024, 0.024, shaded(OAK, 0.95), 9);
  m.pole('stone', [-0.03, 0.36, 0], [0.03, 0.36, 0], 0.029, 0.029, paint('#a08c62', 1, 0.75), 9);
  m.pole('stone', [half + 0.05, 0.36, 0], [half + 0.05, 0.29, 0.03], 0.005, 0.005, IRON, 5);
  m.pole('wood', [half + 0.045, 0.29, 0.03], [half + 0.1, 0.29, 0.03], 0.008, 0.008, OAK, 6);
  const hang = 0.215;
  m.pole('stone', [0, 0.35, 0.026], [0, hang + 0.08, 0], 0.003, 0.003, paint('#a08c62', 1, 0.75), 4, false);
  bucket(m, 0, hang, 0);
  // Three courses of long shingles a side.
  const [reach, slope] = [0.165, (ridge - top) / 0.15];
  for (const s of [-1, 1]) for (let c = 0; c < 3; c++) {
    const [o, i] = [reach - c * 0.055, Math.max(-0.004, reach - c * 0.055 - 0.07)];
    let x = -half - 0.055;
    while (x < half + 0.05) {
      const w = Math.min(m.vary(0.028, 0.045), half + 0.056 - x);
      const y = (z: number) => ridge - z * slope + 0.004;
      const [zo, lift] = [o + m.vary(-0.004, 0.006), 0.006 + (2 - c) * 0.001];
      const p = shaded(OAK, m.vary(0.55, 0.95));
      const up = unit([0, 1, s * slope]);
      m.placed([x + w / 2, (y(zo) + y(i)) / 2 + lift, (s * (zo + i)) / 2], () => m.block('wood', [0, 0, 0], [w - 0.002, 0.008, Math.hypot(zo - i, (zo - i) * slope)], p, 2), 0, 0, Math.atan2(up[2], up[1]));
      x += w;
    }
  }
  m.block('wood', [0, ridge + 0.013, 0], [half * 2 + 0.12, 0.014, 0.03], shaded(OAK, 0.6), 0);
  m.mark('wellRoof', [-half - 0.055, top, -reach], [half + 0.055, ridge + 0.02, reach]);
}

/** A village well, in its own frame: the shaft in the middle, `sweep` with its trunk to the side and behind. */
export function well(m: HouseMesh, kind: WellKind, winter: boolean, withTrough = false): void {
  wellRing(m, winter);
  if (kind === 'sweep') sweep(m);
  else windlass(m);
  if (withTrough) trough(m, [-0.04, 0, -0.24], 0.14);
  // Flat stones where people stand to draw.
  for (let i = 0; i < 5; i++) {
    const a = -1.2 + i * 0.6;
    m.placed([Math.sin(a) * 0.17, -0.018, Math.cos(a) * 0.17], () => m.block('stone', [0, 0, 0], [m.vary(0.08, 0.11), 0.05, 0.075], paint('#cfc8ba', 1, m.vary(0.7, 0.95)), 0), a + m.vary(-0.15, 0.15));
  }
}

/** One length of firewood lying along z: a whole round, a half or a quarter of a log, bark outside and pale where it was split. */
function billet(m: HouseMesh, x: number, y: number, r: number, long: number, tone: Paint): void {
  const kind = m.rand();
  const arc = kind < 0.2 ? Math.PI * 2 : kind < 0.55 ? Math.PI : Math.PI * 0.55;
  const steps = arc > 6 ? 7 : arc > 3 ? 4 : 3;
  const bark = shaded(tone, m.vary(0.42, 0.62));
  const split = shaded(tone, m.vary(1.3, 1.65));
  const z = m.vary(-0.012, 0.012);
  m.placed([x, y, z], () => {
    const rim = Array.from({ length: steps + (arc > 6 ? 0 : 1) }, (_, i): V2 => [Math.cos((i / steps) * arc) * r, Math.sin((i / steps) * arc) * r]);
    // Halves and quarters lie with their weight in the middle.
    const shape: V2[] = arc > 6 ? rim : arc > 3 ? rim.map(([a, b]) => [a, b - r * 0.42]) : [[-r * 0.5, -r * 0.5], ...rim.map(([a, b]): V2 => [a * 1.25 - r * 0.5, b * 1.25 - r * 0.5])];
    const [u, v] = [m.rand() * 4, m.rand() * 4];
    const h = long / 2;
    shape.forEach((p, i) => {
      const q = shape[(i + 1) % shape.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const cut = arc < 6 && (i === shape.length - 1 || (arc < 3 && i === 0));
      m.face('wood', [[p[0], p[1], h], [p[0], p[1], -h], [q[0], q[1], -h], [q[0], q[1], h]], [[u, v], [u, v + long], [u + l, v + long], [u + l, v]], cut ? split : bark);
    });
    for (const s of [1, -1]) {
      const end = s > 0 ? shape : [...shape].reverse();
      m.face('wood', end.map(([a, b]): V3 => [a, b, s * h]), end.map(([a, b]): V2 => [u + a, v + b * 0.4]), shaded(split, 0.92));
    }
  }, 0, m.rand() * Math.PI * 2);
}

export interface WoodStack {
  long: number;
  high: number;
  tone: Paint;
  /** How long each piece is. */
  deep?: number;
  /** Boards laid over it against the rain. */
  lid?: boolean;
  /** A chopping block with its axe before it, and a few pieces just split. */
  block?: boolean;
}

/** Split logs stacked between stakes, along x, their ends to the front and back. */
export function firewood(m: HouseMesh, { long, high, tone, deep = 0.13, lid, block }: WoodStack): void {
  let y = 0;
  for (let row = 0; y + 0.03 < high; row++) {
    // Not every row was finished: the top sags to one end.
    const end = long / 2 - (y > high - 0.06 ? long * m.vary(0.05, 0.3) : 0);
    let tallest = 0;
    for (let x = -long / 2 + 0.012; x < end - 0.02; ) {
      const r = Math.min(m.vary(0.019, 0.029), (end - x) / 2 + 0.004);
      billet(m, x + r, y + r * 0.92 + m.vary(0, 0.004), r, deep, tone);
      x += r * 1.82;
      tallest = Math.max(tallest, r);
    }
    y += tallest * 1.45;
  }
  for (const s of [-1, 1]) m.pole('wood', [s * (long / 2 + 0.008), -0.05, 0], [s * (long / 2 + 0.014), high + 0.05, 0], 0.011, 0.009, shaded(tone, 0.7), 6);
  m.mark('firewood', [-long / 2, 0, -deep / 2], [long / 2, y + 0.01, deep / 2]);
  if (lid) {
    const n = 3;
    for (let i = 0; i < n; i++) m.placed([m.vary(-0.012, 0.012), y + 0.04 - i * 0.008, (i - 1) * (deep / n + 0.012)], () => m.block('wood', [0, 0, 0], [long + 0.07, 0.01, deep / n + 0.024], shaded(tone, m.vary(0.62, 0.9)), 0), m.vary(-0.02, 0.02), 0, 0.16);
  }
  if (block) {
    const z = deep / 2 + 0.16;
    m.pole('wood', [0.05, -0.04, z], [0.05, 0.075, z], 0.05, 0.046, shaded(tone, 0.72), 9);
    m.placed([0.05, 0.078, z], () => {
      m.pole('wood', [0, 0.004, 0], [0.012, 0.16, 0], 0.0065, 0.006, shaded(tone, 1.1), 6);
      m.block('stone', [0.004, 0.01, 0.012], [0.012, 0.03, 0.055], IRON);
    }, 0.6, 0, -0.75);
    for (let i = 0; i < 4; i++) m.placed([0.05 + (i - 1.6) * 0.075, 0.0, z + m.vary(-0.06, 0.08)], () => billet(m, 0, 0.018, 0.024, deep, tone), m.rand() * 3);
  }
}
