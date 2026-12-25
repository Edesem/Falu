/** What one festival adds to the village green (`greenModel.ts`), and takes away again; and the May tree. */
import * as THREE from 'three';
import { GREEN } from '../sim/greenLayout';
import { flames, glow, glowing, sparks } from './greenFire';
import { bunch, chip, EGGS, flat, garland, group, hoop, LINEN, lump, PETALS, RED, ribbon, stick, STRAW, swag, tails, turned, WOODS, wreath, type V3 } from './greenParts';
import { box, cyl, geo, mat, part } from './materials';
import { mergeStatic } from './mergeStatic';
import { hash2 } from './noise';
import { buildParadeCart } from './paradeCart';
import { DARK_WOOD } from './roofs';

/** Under the middle of the beam, just in front of it. */
const beamAt = (dx = 0, dy = 0): V3 => [GREEN.stage.x + dx, GREEN.stage.beam + dy, GREEN.stage.z - GREEN.stage.d / 2 + 0.07];

function beamGarland(g: THREE.Object3D, extra?: readonly string[]): void {
  const half = GREEN.stage.w / 2;
  garland(g, beamAt(-half, 0.01), beamAt(0, 0.01), 0.09, extra);
  garland(g, beamAt(0, 0.01), beamAt(half, 0.01), 0.09, extra);
}

/** Four garland poles about the ring, joined to each other. */
function ringGarlands(on: THREE.Object3D, extra: readonly string[] | undefined, top = 0.74, flags?: readonly string[]): void {
  const g = group(on, flags ? 'bunting' : 'ringGarlands', 0, 0, () => {});
  const r = ring.r + 0.16;
  // Either side of the way in, never across it.
  const poles = [0.98, 0.61, 0.39, 0.02].map((k): [number, number] => [ring.x + Math.cos(k * Math.PI) * r, ring.z + Math.sin(k * Math.PI) * r]);
  for (const [i, [x, z]] of poles.entries()) {
    stick(g, [x, 0, z], [x, top + 0.05, z], 0.018, mat('#7a5a3a'), 0.013);
    wreath(g, [x, top + 0.07, z], 0.045, PETALS, { size: 0.018 });
    tails(g, [x, top + 0.02, z + 0.02], [RED, LINEN], 0.18);
    const next = poles[i + 1];
    if (!next) continue;
    const [a, b]: [V3, V3] = [[x, top, z], [next[0], top, next[1]]];
    if (flags) swag(a, b, 0.13, 18).slice(1, -1).forEach((p, k) => part(g, geo('greenFlag', () => new THREE.CircleGeometry(0.045, 3, -Math.PI / 2)), mat(flags[k % flags.length], { side: THREE.DoubleSide }), p[0], p[1] - 0.02, p[2], [0, Math.atan2(-(b[2] - a[2]), b[0] - a[0]), 0]));
    else garland(g, a, b, 0.14, extra);
  }
}

interface Laid {
  x: number;
  z: number;
  turn?: number;
  len: number;
  cloth?: string;
}

/** A long trestle table with a linen cloth and benches, at a villager's own size. `lay` puts food on it: x along, y the top. */
function longTable(g: THREE.Object3D, t: Laid, lay: (p: THREE.Group, top: number) => void): void {
  group(g, 'longTable', t.x, t.z, (p) => {
    const top = 0.155;
    part(p, box(t.len, 0.016, 0.2), mat('#8a6a45', { map: 'planks' }), 0, top, 0).name = 'top';
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) stick(p, [s * (t.len / 2 - 0.09), 0, k * 0.08], [s * (t.len / 2 - 0.09), top, -k * 0.05], 0.01, mat(DARK_WOOD));
      // The cloth, hanging down both sides with a red woven stripe near its hem.
      part(p, box(t.len - 0.05, 0.06, 0.004), mat(t.cloth ?? LINEN), 0, top - 0.02, s * 0.104);
      part(p, box(t.len - 0.05, 0.01, 0.006), mat(RED), 0, top - 0.036, s * 0.1045);
      part(p, box(t.len - 0.04, 0.014, 0.07), mat(WOODS[1]), 0, 0.09, s * 0.2).name = 'bench';
      for (const e of [-1, 1]) part(p, box(0.02, 0.085, 0.055), mat(DARK_WOOD), e * (t.len / 2 - 0.12), 0.042, s * 0.2);
    }
    part(p, box(t.len - 0.05, 0.006, 0.206), mat(t.cloth ?? LINEN), 0, top + 0.01, 0);
    const places = Math.floor(t.len / 0.17);
    for (let i = 0; i < places; i++) for (const s of [-1, 1]) part(p, cyl(0.027, 0.02, 0.008, 12), mat(i % 2 ? '#a5673e' : '#e9dfc8'), (-0.5 + (i + 0.5) / places) * (t.len - 0.08), top + 0.017, s * 0.07);
    lay(p, top + 0.013);
  }, t.turn ?? 0);
}

const loaf = (p: THREE.Object3D, x: number, y: number, z: number, r = 0.04) => {
  part(p, lump(r), mat('#b87a38'), x, y + r * 0.45, z).scale.y = 0.6;
  for (const k of [-0.35, 0.35]) part(p, box(r * 1.1, 0.004, 0.006), mat('#e2b878'), x, y + r * 0.98, z + k * r, [0, 0.5, 0]);
};
const jug = (p: THREE.Object3D, x: number, y: number, z: number, color = '#8c4630') => {
  part(p, turned('Jug', [[0.02, 0], [0.032, 0.03], [0.026, 0.055], [0.015, 0.075], [0.02, 0.09]]), mat(color, { side: THREE.DoubleSide }), x, y, z);
  part(p, geo('greenJugEar', () => new THREE.TorusGeometry(0.02, 0.005, 5, 10)), mat(color), x + 0.03, y + 0.05, z);
};
const goose = (p: THREE.Object3D, x: number, y: number, z: number) => {
  part(p, cyl(0.075, 0.07, 0.008, 14), mat('#d8cbb0'), x, y + 0.004, z).scale.z = 0.65;
  part(p, lump(0.042), mat('#a35f28'), x, y + 0.036, z).scale.set(1.35, 0.85, 0.95);
  for (const s of [-1, 1]) {
    part(p, lump(0.019), mat('#8f4f1f'), x + 0.035, y + 0.032, z + s * 0.032).scale.set(1.5, 0.9, 0.8);
    stick(p, [x + 0.055, y + 0.035, z + s * 0.032], [x + 0.08, y + 0.045, z + s * 0.03], 0.005, mat(LINEN));
  }
};
const basket = (p: THREE.Object3D, x: number, y: number, z: number, r: number) => {
  part(p, turned(`Basket${r}`, [[r * 0.7, 0], [r, r * 0.9], [r * 0.93, r * 0.9], [r * 0.7, r * 0.35], [0.001, r * 0.35]], 12), mat('#b18c52', { map: 'thatch', side: THREE.DoubleSide }), x, y, z);
  part(p, hoop(r * 0.97, r * 0.07, 16), mat('#8f6c3a'), x, y + r * 0.9, z, flat);
  part(p, geo(`greenHandle${r}`, () => new THREE.TorusGeometry(r * 0.95, r * 0.06, 5, 12, Math.PI)), mat('#8f6c3a'), x, y + r * 0.9, z);
};
const egg = (p: THREE.Object3D, x: number, y: number, z: number, color: string, r = 0.02) => {
  part(p, lump(r), mat(color, { rough: 0.45 }), x, y, z).scale.y = 1.3;
  part(p, hoop(r * 0.99, r * 0.09, 12), mat(color === LINEN || color === '#efe6d2' ? RED : '#f2e4c0'), x, y, z, flat);
};
const pumpkin = (p: THREE.Object3D, x: number, z: number, r: number, color = '#cf7424') => {
  for (let i = 0; i < 7; i++) part(p, lump(r * 0.55), mat(color), x + Math.cos(i * 0.9) * r * 0.55, r * 0.62, z + Math.sin(i * 0.9) * r * 0.55).scale.y = 1.15;
  part(p, cyl(0.007, 0.011, r * 0.6, 5), mat('#5b6b35'), x, r * 1.4, z, [0.2, 0, 0.2]);
};
const grapes = (p: THREE.Object3D, x: number, y: number, z: number, k = 1, color = '#4f2768') => {
  for (let i = 0; i < 12; i++) {
    const row = i < 5 ? 0 : i < 9 ? 1 : i < 11 ? 2 : 3;
    const inRow = [5, 4, 2, 1][row];
    const a = (i / inRow) * Math.PI * 2;
    const r = [0.02, 0.016, 0.009, 0][row] * k;
    part(p, lump(0.013 * k), mat(i % 3 ? color : '#6b3a86', { rough: 0.5 }), x + Math.cos(a) * r, y - row * 0.018 * k, z + Math.sin(a) * r);
  }
  part(p, chip(0.026 * k), mat('#6d8a35', { flat: true }), x, y + 0.02 * k, z).scale.set(1.3, 0.3, 1);
};

/** A tin and horn lantern hanging from `at`. */
function lantern(g: THREE.Object3D, [x, y, z]: V3, drop = 0.08): void {
  stick(g, [x, y, z], [x, y - drop, z], 0.003, mat('#3a2c20'));
  const top = y - drop;
  part(g, geo('greenLampRoof', () => new THREE.ConeGeometry(0.036, 0.03, 6)), mat('#3a2c20'), x, top, z);
  part(g, cyl(0.024, 0.024, 0.05, 6), glowing('#ffc766', 2.2), x, top - 0.038, z).castShadow = false;
  part(g, cyl(0.032, 0.032, 0.008, 6), mat('#3a2c20'), x, top - 0.066, z);
  for (let i = 0; i < 6; i++) part(g, box(0.004, 0.052, 0.004), mat('#3a2c20'), x + Math.cos((i * Math.PI) / 3) * 0.026, top - 0.038, z + Math.sin((i * Math.PI) / 3) * 0.026);
  glow(g, [x, top - 0.04, z], 0.34, 0.5, { ground: false });
}

function torch(g: THREE.Object3D, x: number, z: number): void {
  stick(g, [x, 0, z], [x, 0.48, z], 0.013, mat('#5d4028'), 0.017);
  part(g, cyl(0.03, 0.02, 0.05, 7), mat('#2d221a'), x, 0.49, z);
  flames(g, [x, 0.5, z], 0.045, 0.15, 6);
  glow(g, [x, 0.57, z], 0.75, 0.55);
}

function barrel(p: THREE.Object3D, x: number, z: number, opts: { lying?: boolean; k?: number } = {}): void {
  const k = opts.k ?? 1;
  const b = new THREE.Group();
  part(b, turned('Barrel', [[0.001, 0], [0.08, 0], [0.1, 0.07], [0.105, 0.12], [0.1, 0.17], [0.08, 0.24], [0.074, 0.225], [0.001, 0.225]], 14), mat('#9a7043', { map: 'planks' }));
  for (const [y, r] of [[0.03, 0.09], [0.075, 0.102], [0.165, 0.102], [0.21, 0.09]]) part(b, hoop(r, 0.005, 18), mat('#4a4038'), 0, y, 0, flat);
  b.scale.setScalar(k);
  b.position.set(x, 0, z);
  if (opts.lying) {
    b.rotation.set(Math.PI / 2, 0, 0);
    b.position.set(x, 0.14 * k, z - 0.12 * k);
    for (const s of [-1, 1]) part(p, box(0.2 * k, 0.05, 0.03), mat(DARK_WOOD), x, 0.025, z + s * 0.07 * k);
  }
  p.add(b);
}

/** Sheaves stood up against one another, as they are left to dry. */
function stook(g: THREE.Object3D, x: number, z: number, k = 1): void {
  group(g, 'stook', x, z, (p) => {
    const shape = turned('Sheaf', [[0.001, 0], [0.062, 0], [0.05, 0.1], [0.032, 0.2], [0.045, 0.27], [0.075, 0.35], [0.05, 0.38], [0.001, 0.37]], 11);
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = new THREE.Group();
      const out = i === n ? 0 : 0.135;
      s.position.set(Math.cos(a) * out, 0, Math.sin(a) * out);
      s.rotation.set(-Math.sin(a) * (out ? 0.27 : 0), a, Math.cos(a) * (out ? 0.27 : 0), 'XZY');
      part(s, shape, mat(['#dcb866', '#c39a48', '#cfa957'][i % 3], { map: 'thatch' }));
      part(s, hoop(0.034, 0.008, 10), mat('#a37a34'), 0, 0.2, 0, flat);
      for (let e = 0; e < 11; e++) {
        const b = e * 2.4;
        const er = 0.02 + 0.055 * Math.sqrt(e / 11);
        part(s, geo('greenEar', () => new THREE.ConeGeometry(0.009, 0.06, 5)), mat(e % 2 ? '#e0c077' : '#cda553'), Math.cos(b) * er, 0.385 - er * 0.25, Math.sin(b) * er, [Math.sin(b) * 0.5, 0, -Math.cos(b) * 0.5]);
      }
      p.add(s);
    }
    p.scale.setScalar(k);
  });
}

// ---- The festivals --------------------------------------------------------------------------------------------------

const { ring } = GREEN;
export interface Dressing {
  /** The families who come, for the length of a table. */
  households?: number;
  /** The preparation choices made for the day (`sim/festival.ts`): what they buy shows only when it was bought. */
  choices?: readonly string[];
}
type Made = Required<Dressing>;

/** A table along the open side, clear of the dancers. */
const SIDE_TABLE = { x: -1.24, z: 0.42, turn: Math.PI / 2 };

function eggTree(g: THREE.Object3D, x: number, z: number, colors: readonly string[]): void {
  group(g, 'eggTree', x, z, (p) => {
    const bark = mat('#d9d3c6');
    stick(p, [0, 0, 0], [0.01, 0.5, 0], 0.016, bark, 0.01);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const y = 0.26 + (i / 14) * 0.36;
      const len = 0.24 - (i / 14) * 0.11;
      const tip: V3 = [Math.cos(a) * len, y + 0.09, Math.sin(a) * len];
      stick(p, [0, y - 0.03, 0], tip, 0.006, bark, 0.003);
      stick(p, tip, [tip[0], tip[1] - 0.04, tip[2]], 0.0015, mat(RED));
      egg(p, tip[0], tip[1] - 0.062, tip[2], colors[i % colors.length]);
      for (const t of [0.5, 0.8]) part(p, chip(0.014), mat('#8fb84c', { flat: true }), tip[0] * t, y - 0.03 + 0.12 * t + 0.01, tip[2] * t);
    }
    part(p, cyl(0.075, 0.06, 0.07, 10), mat('#a5673e'), 0, 0.035, 0);
    tails(p, [0.012, 0.24, 0.02], [RED, LINEN], 0.13);
  });
}

function easter(g: THREE.Object3D, orthodox: boolean, { choices }: Made): void {
  const colors = orthodox ? [RED, '#c43a34', '#9f2026'] : EGGS;
  const blooms = orthodox ? [RED, '#f0ead8'] : ['#f2d14a', '#f0ead8', '#cf5c98'];
  if (choices.includes('garlands')) {
    eggTree(g, ring.x, ring.z, colors);
    ringGarlands(g, blooms);
  }
  beamGarland(g, blooms);
  wreath(g, beamAt(0, -0.14), 0.09, blooms);
  tails(g, beamAt(0, -0.23), [RED, LINEN], 0.14);
  if (choices.includes('eggs')) longTable(g, { ...SIDE_TABLE, len: 0.95 }, (p, y) => {
    for (const x of [-0.3, 0.3]) {
      basket(p, x, y, 0, 0.05);
      for (let i = 0; i < 6; i++) egg(p, x + Math.cos(i * 1.05) * 0.026, y + 0.04, Math.sin(i * 1.05) * 0.026, colors[i % colors.length], 0.015);
    }
    loaf(p, 0, y, 0, 0.058);
    if (orthodox) for (const x of [-0.13, 0.13]) {
      stick(p, [x, y, 0], [x, y + 0.09, 0], 0.006, mat('#f0e2b4'));
      part(p, chip(0.009), glowing('#ffc766', 2.2), x, y + 0.1, 0);
    }
  });
  // Baskets brought by the children, and pussy willow in a jug on the stage.
  for (const [i, [x, z]] of ([[-1.16, 1.2], [1.24, 0.66]] as const).entries()) {
    basket(g, x, 0.01, z, 0.075);
    for (let k = 0; k < 7; k++) egg(g, x + Math.cos(k * 0.9) * 0.04, 0.062, z + Math.sin(k * 0.9) * 0.04, colors[(k + i) % colors.length], 0.021);
  }
  const { stage: s } = GREEN;
  jug(g, s.x + 0.44, s.top, s.z + 0.17);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    const tip: V3 = [s.x + 0.44 + Math.cos(a) * 0.075, s.top + 0.25, s.z + 0.17 + Math.sin(a) * 0.075];
    stick(g, [s.x + 0.44, s.top + 0.08, s.z + 0.17], tip, 0.003, mat('#6d4a2c'));
    for (const t of [0, 0.25, 0.5]) part(g, lump(0.009), mat('#e4dfd2'), tip[0] - Math.cos(a) * 0.075 * t, tip[1] - 0.17 * t, tip[2] - Math.sin(a) * 0.075 * t).scale.y = 1.5;
  }
}

function greenGeorge(g: THREE.Object3D, { choices }: Made): void {
  if (choices.includes('willow')) group(g, 'willow', ring.x, ring.z, (p) => {
    stick(p, [0, 0, 0], [0.015, 0.75, 0.01], 0.035, mat('#7a6a4a'), 0.022);
    for (let i = 0; i < 6; i++) part(p, lump(0.05), mat('#6b4d33', { flat: true }), Math.cos(i) * 0.06, 0.005, Math.sin(i) * 0.06).scale.y = 0.5;
    // Long shoots that rise, arch over and hang, leafed all the way down.
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const reach = 0.13 + 0.19 * Math.sqrt(i / 26);
      const high = 0.98 - 0.17 * (i / 26);
      const low = 0.4 + hash2(i, 41) * 0.2;
      let last: V3 = [0.012, 0.68, 0.008];
      const pts: V3[] = [];
      for (let k = 1; k <= 9; k++) {
        const t = k / 9;
        const out = reach * Math.min(1, t * 1.9);
        const y = t < 0.4 ? 0.68 + (high - 0.68) * Math.sin((t / 0.4) * (Math.PI / 2)) : high - (high - low) * ((t - 0.4) / 0.6) ** 1.3;
        const at: V3 = [Math.cos(a) * out, y, Math.sin(a) * out];
        if (k < 5) stick(p, last, at, 0.004, mat('#93a050'));
        pts.push(at);
        last = at;
      }
      pts.forEach((q, k) => {
        for (const s of [0, 1]) {
          const leaf = part(p, chip(0.024), mat(['#8fb84c', '#a5c75c', '#7ba43e'][(i + k + s) % 3], { flat: true }), q[0] + (hash2(i, k, s) - 0.5) * 0.03, q[1] - s * 0.03, q[2] + (hash2(k, i, s) - 0.5) * 0.03, [0, a + s, 0.35]);
          leaf.scale.set(0.45, 1.25, 0.45);
        }
      });
    }
    wreath(p, [0.01, 0.5, 0], 0.12, PETALS, { lying: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ribbon(p, [0, 0.3, 0.65, 1].map((t): V3 => [Math.cos(a) * (0.12 + t * 0.06), 0.49 - t * 0.27, Math.sin(a) * (0.12 + t * 0.06)]), [RED, '#e0a92a', '#2c6ea3', LINEN][i % 4], 0.022, 0.15);
    }
  });
  beamGarland(g, PETALS);
  wreath(g, beamAt(0, -0.14), 0.09, PETALS);
  // Cut willow boughs stood at the stage and laid on the benches.
  const { stage: s } = GREEN;
  for (const dx of [-0.52, 0.52]) for (let i = 0; i < 5; i++) {
    const foot: V3 = [s.x + dx, 0, s.z + 0.33];
    const tip: V3 = [foot[0] + (i - 2) * 0.05, 0.44 - Math.abs(i - 2) * 0.05, foot[2] + 0.04];
    stick(g, foot, tip, 0.005, mat('#7a6a4a'));
    for (let k = 2; k <= 7; k++) part(g, chip(0.022), mat(['#8fb84c', '#a5c75c'][k % 2], { flat: true }), foot[0] + ((tip[0] - foot[0]) * k) / 7, (tip[1] * k) / 7, foot[2] + 0.04 * (k / 7) + (k % 2) * 0.012).scale.set(0.7, 1.2, 0.5);
  }
  ringGarlands(g, ['#f2d14a', '#f0ead8', '#cf5c98']);
}

/** The May tree: a tall peeled trunk that keeps its green top, a crown wreath under it, and ribbons for the dancers. */
function may(g: THREE.Object3D): void {
  group(g, 'mayTree', ring.x, ring.z, (p) => {
    const tall = 2;
    stick(p, [0, 0, 0], [0, tall, 0], 0.03, mat('#dcc9a0'), 0.017);
    // Bark left on in a spiral.
    for (let i = 0; i < 46; i++) part(p, box(0.012, 0.032, 0.004), mat(RED), Math.cos(i * 0.42) * 0.027, 0.12 + i * 0.03, Math.sin(i * 0.42) * 0.027, [0, -i * 0.42 + Math.PI / 2, 0.5]);
    for (let i = 0; i < 7; i++) part(p, lump(0.05), mat(i % 2 ? '#98928a' : '#857f77', { flat: true }), Math.cos(i * 0.9) * 0.07, 0.02, Math.sin(i * 0.9) * 0.07, [i, i, 0]);
    // The fir top.
    for (let t = 0; t < 7; t++) for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + t * 0.35;
      const r = 0.17 * (1 - t / 8);
      const y = tall - 0.12 + t * 0.06;
      stick(p, [0, y + 0.03, 0], [Math.cos(a) * r, y - 0.02, Math.sin(a) * r], 0.02, mat(['#2f5a2c', '#3d6c33'][i % 2], { flat: true }), 0.004);
    }
    stick(p, [0, tall, 0], [0, tall + 0.42, 0], 0.012, mat('#3d6c33'), 0.002);
    const y = 1.55;
    wreath(p, [0, y, 0], 0.24, PETALS, { lying: true, size: 0.03 });
    for (let i = 0; i < 4; i++) stick(p, [0, y + 0.22, 0], [Math.cos((i * Math.PI) / 2) * 0.24, y + 0.02, Math.sin((i * Math.PI) / 2) * 0.24], 0.004, mat(RED));
    const colors = [RED, '#f0ead8', '#2c6ea3', '#e0a92a', '#3f7f3a'];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const pts = Array.from({ length: 13 }, (_, k): V3 => {
        const t = k / 12;
        const r = 0.24 + 0.4 * t ** 1.4;
        const b = a + 0.35 * t;
        return [Math.cos(b) * r, y - 0.02 - (y - 0.33) * (1.25 * t - 0.25 * t * t), Math.sin(b) * r];
      });
      ribbon(p, pts, colors[i % 5], 0.028);
    }
  });
  beamGarland(g, PETALS);
}

function midsummer(g: THREE.Object3D, { choices }: Made): void {
  // The bigger fire is half as high again and only a little wider, so there is still room to dance round it.
  const [wide, high] = choices.includes('bonfire') ? [1, 1] : [1 / 1.15, 1 / 1.5];
  group(g, 'bonfire', ring.x, ring.z, (p) => {
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      part(p, lump(0.045), mat(i % 2 ? '#8b867c' : '#6f6a62', { flat: true }), Math.cos(a) * 0.37, 0.02, Math.sin(a) * 0.37, [i, i * 2, 0]);
    }
    part(p, cyl(0.33, 0.34, 0.02, 18), mat('#2a201a'), 0, 0.012, 0);
    // Logs laid crosswise, and long ones leaning together over them.
    const wood = group(p, 'wood', 0, 0, () => {});
    wood.scale.set(wide, high, wide);
    for (let row = 0; row < 3; row++) for (const s of [-1, 0, 1]) {
      const [y, o] = [0.045 + row * 0.05, s * 0.12];
      stick(wood, row % 2 ? [o, y, -0.23] : [-0.23, y, o], row % 2 ? [o, y, 0.23] : [0.23, y, o], 0.028, mat(['#5d4028', '#4a3222', '#6d4a2c'][s + 1]));
    }
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      stick(wood, [Math.cos(a) * 0.27, 0.02, Math.sin(a) * 0.27], [Math.cos(a + 2.9) * 0.05, 0.6 + hash2(i, 51) * 0.12, Math.sin(a + 2.9) * 0.05], 0.022, mat(i % 2 ? '#4a3222' : '#37261a'), 0.014);
    }
    flames(p, [0, 0.1, 0], 0.25 * wide, 0.8 * high, 44, 4);
    sparks(p);
    // Its haze ends above the ground, which would cut a line across it.
    glow(p, [0, 0.62, 0], 2.3, 0.7, { air: 1.7 });
  });
  beamGarland(g, PETALS);
  wreath(g, beamAt(0, -0.14), 0.09, PETALS);
  // The spare wood, and a basket of wreaths for those who came without one.
  group(g, 'spareWood', -1.24, 0.62, (p) => {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) {
      const [x, y] = [-0.14 + i * 0.07 + row * 0.035, 0.035 + row * 0.06];
      stick(p, [x, y, -0.17], [x, y, 0.17], 0.033, mat(['#6d5137', '#7c5e40', '#5d4028'][(i + row) % 3]));
      for (const s of [-1, 1]) part(p, cyl(0.028, 0.028, 0.004, 8), mat('#c9a572'), x, y, s * 0.172, flat);
    }
  }, 0.25);
  if (!choices.includes('wreaths')) return;
  wreath(g, [GREEN.stage.x - 0.35, GREEN.stage.top + 0.12, GREEN.stage.z + GREEN.stage.d / 2 - 0.02], 0.055, PETALS, { size: 0.018 }).rotation.x = -0.5;
  group(g, 'wreathBasket', 1.26, 0.72, (p) => {
    basket(p, 0, 0.01, 0, 0.1);
    for (let i = 0; i < 3; i++) wreath(p, [0.01 * i, 0.11 + i * 0.025, 0], 0.055, PETALS, { lying: true, size: 0.017 }).rotation.y = 0.2 * i;
  });
}

function harvest(g: THREE.Object3D, { choices, households }: Made): void {
  const gold = ['#d9a92e', RED, '#e2c069'];
  stook(g, 1.4, 0.28, 0.8);
  stook(g, 1.36, 1.36, 0.9);
  stook(g, -1.3, 1.42, 0.85);
  wreath(g, beamAt(0, -0.2), 0.15, [RED, '#2c6ea3', '#f0ead8'], { straw: true, size: 0.028 });
  tails(g, beamAt(0, -0.37), [RED, LINEN, '#3f7f3a'], 0.17);
  beamGarland(g, gold);
  ringGarlands(g, gold);
  const len = Math.min(1.3, 0.8 + 0.1 * households);
  if (choices.includes('table')) longTable(g, { ...SIDE_TABLE, len }, (p, y) => {
    for (const x of [-0.35, 0.08, 0.38]) loaf(p, x * len, y, 0, 0.05);
    for (const x of [-0.18, 0.25]) jug(p, x * len, y, 0);
    basket(p, -0.08, y, 0, 0.04);
    for (let i = 0; i < 5; i++) part(p, lump(0.017), mat(i % 2 ? '#b8302b' : '#c9a72e'), -0.08 + Math.cos(i * 1.25) * 0.02, y + 0.04, Math.sin(i * 1.25) * 0.02);
  });
  group(g, 'heap', 0.05, -1.05, (p) => {
    pumpkin(p, 0, 0, 0.075);
    pumpkin(p, 0.02, 0.17, 0.055, '#d98b2b');
    pumpkin(p, -0.13, 0.09, 0.05, '#b9a13a');
    basket(p, -0.15, 0.01, -0.09, 0.08);
    for (let i = 0; i < 8; i++) part(p, lump(0.024), mat(i % 3 ? '#b8302b' : '#b9a13a'), -0.15 + Math.cos(i * 0.8) * 0.04, 0.075, -0.09 + Math.sin(i * 0.8) * 0.04);
  });
}

function szuret(g: THREE.Object3D, { choices }: Made): void {
  // A vine arch over the way in, hung with grapes.
  group(g, 'vineArch', ring.x, 1.42, (p) => {
    const bough = mat('#6d4a2c');
    for (const s of [-1, 1]) for (const z of [-0.06, 0.06]) stick(p, [s * 0.36, 0, z], [s * 0.36, 0.62, z], 0.015, bough);
    const arch = Array.from({ length: 15 }, (_, i): V3 => [Math.cos(Math.PI * (1 - i / 14)) * 0.36, 0.62 + Math.sin((Math.PI * i) / 14) * 0.2, 0]);
    arch.forEach((q, i) => {
      if (i) for (const z of [-0.06, 0.06]) stick(p, [arch[i - 1][0], arch[i - 1][1], z], [q[0], q[1], z], 0.012, bough);
      for (const z of [-0.05, 0.05]) bunch(p, [q[0], q[1] + 0.012, z], i, 0.042);
      if (i % 2 === 1) grapes(p, q[0], q[1] - 0.05, i % 4 === 1 ? 0.05 : -0.05, 1.35, i % 6 === 1 ? '#8fa53a' : undefined);
    });
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) bunch(p, [s * 0.36, 0.08 + i * 0.062, (i % 2 ? 1 : -1) * 0.06], i, 0.034);
  });
  const { stage: s } = GREEN;
  const half = s.w / 2;
  beamGarland(g);
  for (let i = 0; i < 7; i++) grapes(g, ...beamAt(-half + 0.06 + (i / 6) * (s.w - 0.12), i % 3 === 0 ? -0.05 : -0.12), 1.4, i % 3 === 1 ? '#8fa53a' : undefined);
  // The new wine, the tub the grapes are trodden in, and baskets off the hill.
  if (choices.includes('wine')) group(g, 'barrels', -1.2, 0.5, (p) => {
    barrel(p, 0, -0.18, { k: 1.15 });
    barrel(p, 0.02, 0.1, { k: 1.15 });
    barrel(p, 0.27, -0.03, { lying: true });
    part(p, cyl(0.02, 0.016, 0.04, 8), mat('#c9b48a'), 0, 0.29, -0.2);
    jug(p, 0.03, 0.275, 0.09);
  });
  group(g, 'tub', 1.32, 0.42, (p) => {
    part(p, turned('Tub', [[0.001, 0.02], [0.15, 0.02], [0.18, 0.16], [0.165, 0.16], [0.155, 0.11], [0.001, 0.11]], 16), mat('#8d6c47', { map: 'planks', side: THREE.DoubleSide }));
    for (const [y, r] of [[0.05, 0.158], [0.12, 0.173]]) part(p, hoop(r, 0.006), mat('#4a4038'), 0, y, 0, flat);
    for (let i = 0; i < 46; i++) part(p, lump(0.02), mat(i % 3 ? '#4f2768' : '#6b3a86', { rough: 0.5 }), Math.cos(i * 2.4) * 0.145 * Math.sqrt(i / 46), 0.12, Math.sin(i * 2.4) * 0.145 * Math.sqrt(i / 46));
  });
  for (const [x, z] of [[1.22, 0.74], [1.42, 0.68]]) {
    basket(g, x, 0.01, z, 0.075);
    for (let i = 0; i < 5; i++) grapes(g, x + Math.cos(i * 1.25) * 0.035, 0.1, z + Math.sin(i * 1.25) * 0.035, 1.1, i % 2 ? '#8fa53a' : undefined);
  }
  if (!choices.includes('parade')) return;
  const cart = buildParadeCart();
  cart.name = 'paradeCart';
  // It stands by the green, not on it: `festivalDecor.ts` finds it a side with room, and it drives off with the parade.
  cart.userData.outside = cart.userData.mergeUnit = true;
  g.add(cart);
}

/** Lanterns hung in the tree's lower boughs. */
function treeLanterns(g: THREE.Object3D, n: number): void {
  const [x, z] = GREEN.tree;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    const r = 0.72 + 0.08 * (i % 2);
    lantern(g, [x + Math.cos(a) * r, 0.78 + 0.1 * (i % 3), z + Math.sin(a) * r], 0.1);
  }
}

/** Villager-sized table: a small one for a homestead, up to as long as the ring has room for. */
const feastLength = (households: number, longer: boolean): number => Math.min(1.5, 0.6 + 0.3 * Math.max(1, households)) * (longer ? 1.3 : 1);

/** What stands on St Martin's table, one place for each dish of each choice, taken in turns so that they mix. */
function dishes({ choices, households }: Made): string[] {
  const own = choices.includes('ownGeese');
  // Geese of the village's own pen are all four that were set aside.
  const many: Record<string, number> = { geese: own || (choices.includes('geese') && households >= 6) ? 4 : 2, bread: 2, cheese: 2, wine: 2 };
  const bought = Object.keys(many).filter((d) => choices.includes(d) || (d === 'geese' && own));
  return [0, 1, 2, 3].flatMap((turn) => bought.filter((d) => turn < many[d]));
}

const DISHES: Record<string, (p: THREE.Object3D) => void> = {
  geese: (p) => goose(p, 0, 0, 0),
  bread: (p) => loaf(p, 0, 0, 0, 0.042),
  cheese: (p) => {
    part(p, cyl(0.042, 0.042, 0.03, 14), mat('#dfae45'), 0, 0.016, 0);
    part(p, cyl(0.03, 0.03, 0.024, 12), mat('#efe0b0'), 0.012, 0.043, 0.008);
  },
  wine: (p) => jug(p, 0, 0, 0),
};

function stMartin(g: THREE.Object3D, made: Made): void {
  const { choices, households } = made;
  treeLanterns(g, 8);
  for (const dx of [-0.36, 0, 0.36]) lantern(g, beamAt(dx, -0.02), 0.07);
  const len = feastLength(households, choices.includes('table'));
  longTable(g, { x: ring.x, z: ring.z, len }, (p, y) => {
    const laid = dishes(made);
    for (const name of new Set(laid)) group(p, name, 0, 0, () => {}).position.y = y;
    laid.forEach((name, i) => group(p.getObjectByName(name)!, 'dish', (len - 0.16) * ((i + 0.5) / laid.length - 0.5), i % 2 ? 0.03 : -0.03, DISHES[name]));
    for (const s of [-1, 1]) {
      const x = s * (len / 2 - 0.05);
      stick(p, [x, y, 0], [x, y + 0.07, 0], 0.007, mat('#f0e2b4'));
      part(p, chip(0.01), glowing('#ffc766', 2.2), x, y + 0.082, 0);
      glow(p, [x, y + 0.08, 0], 0.4, 0.5, { ground: false });
    }
  });
  // Lanterns on staves, as the children carried them here.
  for (const [x, z] of [[-1.08, 0.5], [1.26, 0.74], [-1.0, 1.36], [1.22, 1.36]]) {
    stick(g, [x, 0, z], [x + 0.03, 0.56, z], 0.011, mat('#6d4a2c'));
    lantern(g, [x + 0.05, 0.56, z], 0.03);
    glow(g, [x + 0.05, 0.45, z], 0.55, 0.3);
  }
  if (!choices.includes('wine')) return;
  barrel(g, 1.3, 0.28);
  barrel(g, 1.34, 0.02);
  jug(g, 1.3, 0.24, 0.28);
}

function carolling(g: THREE.Object3D): void {
  treeLanterns(g, 5);
  for (const dx of [-0.36, 0.36]) lantern(g, beamAt(dx, -0.02), 0.07);
  // The star the singers carry, resting on the stage.
  const { stage: s } = GREEN;
  group(g, 'star', s.x, s.z - 0.12, (p) => {
    stick(p, [0, s.top, 0], [0, 0.62, 0], 0.01, mat('#6d4a2c'));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = part(p, geo('greenRay', () => new THREE.ConeGeometry(0.03, 0.12, 4)), mat(i % 2 ? RED : '#e0b13a'), Math.cos(a) * 0.1, 0.66 + Math.sin(a) * 0.1, 0, [0, 0, a - Math.PI / 2]);
      ray.scale.z = 0.4;
    }
    part(p, cyl(0.055, 0.055, 0.022, 14), glowing('#ffd98a', 1.4), 0, 0.66, 0.005, flat);
    glow(p, [0, 0.66, 0.06], 0.6, 0.4, { ground: false });
  });
}

function mask(g: THREE.Object3D, x: number, z: number, k: number): void {
  const face = Math.atan2(ring.x - x + 0.5, ring.z - z + 1.8);
  group(g, 'mask', x, z, (p) => {
    stick(p, [0, 0, 0], [0, 0.5, 0], 0.014, mat('#5d4028'));
    const hide = mat(['#6b4a30', '#4b3a30', '#8a6238'][k % 3]);
    // Shaggy fleece round a carved face.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      stick(p, [Math.cos(a) * 0.055, 0.57 + Math.sin(a) * 0.07, -0.01], [Math.cos(a) * 0.105, 0.55 + Math.sin(a) * 0.12, -0.02], 0.018, mat(k % 2 ? '#e4dccb' : '#4a3a2e', { flat: true }), 0.004);
    }
    part(p, lump(0.075), hide, 0, 0.57, 0).scale.set(0.9, 1.15, 0.6);
    for (const s of [-1, 1]) {
      part(p, lump(0.017), mat('#f0e6cf'), s * 0.028, 0.595, 0.04);
      part(p, lump(0.008), mat('#1c1512'), s * 0.028, 0.595, 0.056);
      part(p, box(0.036, 0.009, 0.012), mat('#2a1d15'), s * 0.028, 0.62, 0.045, [0, 0, s * 0.35]);
      let last: V3 = [s * 0.04, 0.64, 0];
      for (let i = 1; i <= 4; i++) {
        const next: V3 = [s * (0.04 + Math.sin(i * 0.5) * 0.075), 0.64 + i * 0.027, -0.012 * i];
        stick(p, last, next, 0.013 - i * 0.002, mat('#d8c9a2'), 0.011 - i * 0.002);
        last = next;
      }
    }
    part(p, geo('greenNose', () => new THREE.ConeGeometry(0.016, 0.05, 5)), hide, 0, 0.572, 0.055, [Math.PI / 2.6, 0, 0]);
    part(p, box(0.06, 0.02, 0.012), mat(RED), 0, 0.533, 0.043);
    for (let i = 0; i < 4; i++) part(p, box(0.009, 0.012, 0.01), mat('#f0e6cf'), -0.021 + i * 0.014, 0.537, 0.048);
    ribbon(p, [[-0.02, 0.48, 0.01], [-0.035, 0.38, 0.02], [-0.02, 0.29, 0.02]], RED, 0.022);
    ribbon(p, [[0.02, 0.48, 0.01], [0.03, 0.4, 0.025], [0.045, 0.32, 0.02]], '#e0a92a', 0.022);
  }, face);
}

function farsang(g: THREE.Object3D, { choices }: Made): void {
  const winter = group(g, 'strawFigure', ring.x, ring.z, (p) => {
    // Winter himself: a man of straw in old clothes, who will be burnt when the dance is over.
    const straw = mat(STRAW, { map: 'thatch' });
    for (let i = 0; i < 9; i++) stick(p, [Math.cos(i * 0.7) * 0.22, 0.02, Math.sin(i * 0.7) * 0.22], [Math.cos(i * 0.7) * 0.03, 0.26, Math.sin(i * 0.7) * 0.03], 0.014, mat('#5d4028'));
    stick(p, [0, 0, 0], [0, 1.02, 0], 0.018, mat('#5d4028'));
    stick(p, [-0.27, 0.71, 0], [0.27, 0.77, 0], 0.013, mat('#5d4028'));
    part(p, turned('StrawSkirt', [[0.001, 0], [0.17, 0], [0.13, 0.13], [0.075, 0.28], [0.001, 0.28]], 13), mat('#7c2f33', { flat: true }), 0, 0.3, 0);
    part(p, hoop(0.158, 0.014), mat(LINEN), 0, 0.33, 0, flat);
    part(p, turned('StrawChest', [[0.07, 0], [0.085, 0.08], [0.1, 0.18], [0.05, 0.25], [0.001, 0.25]], 11), mat('#e6dcc4'), 0, 0.57, 0);
    part(p, box(0.024, 0.2, 0.012), mat(RED), 0, 0.68, 0.09);
    part(p, hoop(0.078, 0.014), mat(RED), 0, 0.58, 0, flat);
    for (const s of [-1, 1]) {
      stick(p, [s * 0.05, 0.745 + s * 0.008, 0], [s * 0.2, 0.74 + s * 0.02, 0], 0.042, mat('#e6dcc4'), 0.036);
      for (let i = 0; i < 7; i++) stick(p, [s * 0.19, 0.74 + s * 0.02, 0], [s * 0.3, 0.7 + s * 0.02 + i * 0.013, (i % 3) * 0.024 - 0.024], 0.007, straw, 0.003);
    }
    for (let i = 0; i < 16; i++) stick(p, [Math.cos(i * 0.4) * 0.12, 0.33, Math.sin(i * 0.4) * 0.12], [Math.cos(i * 0.4) * 0.17, 0.22, Math.sin(i * 0.4) * 0.17], 0.01, straw, 0.003);
    part(p, lump(0.075), straw, 0, 0.9, 0).scale.y = 1.1;
    for (const s of [-1, 1]) part(p, lump(0.011), mat('#1c1512'), s * 0.027, 0.915, 0.07);
    for (let i = 0; i < 5; i++) part(p, box(0.012, 0.007, 0.007), mat('#1c1512'), (i - 2) * 0.014, 0.872 + (i - 2) ** 2 * 0.003, 0.072);
    part(p, cyl(0.13, 0.13, 0.012, 16), mat('#2e2620'), 0, 0.962, 0, [0.06, 0, 0.08]);
    part(p, cyl(0.055, 0.07, 0.085, 12), mat('#2e2620'), 0.004, 1.01, 0, [0.06, 0, 0.08]);
    part(p, hoop(0.067, 0.008), mat(RED), 0, 0.98, 0, flat);
  });
  winter.scale.setScalar(0.85);
  const r = ring.r + 0.17;
  if (choices.includes('masks') || choices.includes('workshopMasks')) [0.98, 0.62, 0.38, 0.03].forEach((k, i) => mask(g, ring.x + Math.cos(k * Math.PI) * r, ring.z + Math.sin(k * Math.PI) * r, i));
  for (const k of [0.88, 0.12, -0.28, -0.86]) torch(g, ring.x + Math.cos(k * Math.PI) * r, ring.z + Math.sin(k * Math.PI) * r);
  const { stage: s } = GREEN;
  // Paper and rag streamers from the beam.
  for (let i = 0; i < 19; i++) {
    const [x, y, z] = beamAt(-s.w / 2 + 0.05 + (i / 18) * (s.w - 0.1), -0.02);
    const len = 0.13 + 0.07 * hash2(i, 61);
    ribbon(g, [0, 0.4, 0.75, 1].map((t): V3 => [x + 0.012 * Math.sin(t * 6 + i), y - len * t, z + 0.01 * Math.cos(t * 5 + i)]), [RED, '#e0a92a', '#2c6ea3', LINEN, '#3f7f3a'][i % 5], 0.03, 0.2);
  }
  if (choices.includes('doughnuts')) longTable(g, { x: -1.3, z: 0.5, turn: Math.PI / 2, len: 0.75 }, (p, y) => {
    for (const x of [-0.2, 0.17]) {
      part(p, cyl(0.07, 0.055, 0.014, 14), mat('#a5673e'), x, y + 0.007, 0);
      for (let i = 0; i < 10; i++) part(p, geo('greenDoughnut', () => new THREE.TorusGeometry(0.016, 0.01, 6, 12)), mat('#cf9142'), x + Math.cos(i * 1.05) * (i < 6 ? 0.042 : 0.018), y + (i < 6 ? 0.024 : 0.044), Math.sin(i * 1.05) * (i < 6 ? 0.042 : 0.018), flat);
    }
    jug(p, 0, y, 0);
  });
}

/** A festival added with data, which has no look of its own. */
function bunting(g: THREE.Object3D): void {
  ringGarlands(g, undefined, 0.74, [RED, LINEN, '#2c6ea3', '#e0a92a', '#3f7f3a']);
  beamGarland(g, PETALS);
}

/** Each festival's look by its id, and `may` for the May tree, which is nobody's festival. */
const DRESS: Record<string, (g: THREE.Object3D, made: Made) => void> = {
  easter: (g, made) => easter(g, false, made),
  orthodoxEaster: (g, made) => easter(g, true, made),
  greenGeorge,
  may,
  midsummer,
  harvest,
  szuret,
  stMartin,
  carolling,
  farsang,
};

/** What a festival adds to the green, part by part, before merging. */
export function dressGreenUnmerged(festival: string, { households = 3, choices = [] }: Dressing): THREE.Group {
  const g = new THREE.Group();
  (Object.hasOwn(DRESS, festival) ? DRESS[festival] : bunting)(g, { households, choices });
  return g;
}

/** What a festival adds to a green `GREEN.size` across, in as few meshes as can be. What stands beside the green has `userData.outside`. */
export function dressGreen(festival: string, made: Dressing): THREE.Group {
  const g = dressGreenUnmerged(festival, made);
  mergeStatic(g);
  return g;
}
