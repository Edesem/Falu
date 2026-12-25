/** The village green on an ordinary day: an old linden with a bench round it, a low stage for the musicians and two log benches by the dance ring. */
import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { GREEN } from '../sim/greenLayout';
import { chip, group, lump, PETALS, stick, turned, WOODS } from './greenParts';
import { box, cyl, geo, mat, part } from './materials';
import { mergeStatic } from './mergeStatic';
import { hash2 } from './noise';
import { lindenTree } from './plantedTrees';
import { DARK_WOOD, SNOW } from './roofs';

function treeSeat(g: THREE.Object3D, season: Season): void {
  const [x, z] = GREEN.tree;
  group(g, 'treeSeat', x, z, (p) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const side = new THREE.Group();
      side.rotation.y = -a;
      p.add(side);
      // Two boards to a side, their ends cut to meet, on a trestle at each corner.
      for (const [r, len] of [[0.262, 0.212], [0.322, 0.262]]) part(side, box(0.052, 0.018, len), mat(['#a98759', '#9c7a4e', '#b59366'][(i + Math.round(r * 50)) % 3]), r, 0.095, 0);
      for (const s of [-1, 1]) part(side, box(0.022, 0.088, 0.022), mat(DARK_WOOD), 0.325, 0.044, s * 0.112);
      if (season === 'winter' && i !== 2 && i !== 3) part(side, box(0.1, 0.014, 0.22), mat(SNOW), 0.29, 0.11, 0);
    }
  });
}

function stage(g: THREE.Object3D, season: Season): void {
  const { x, z, w, d, top, beam } = GREEN.stage;
  group(g, 'stage', x, z, (p) => {
    // Field stones under the corners and the middle, a frame, and boards each of their own shade.
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      const s = part(p, lump(0.055), mat(sx ? '#98928a' : '#857f77', { flat: true }), sx * (w / 2 - 0.05), 0.022, sz * (d / 2 - 0.05), [sx, sz, 0]);
      s.scale.y = 0.75;
    }
    for (const sz of [-1, 1]) part(p, box(w, 0.045, 0.035), mat(DARK_WOOD), 0, top - 0.04, sz * (d / 2 - 0.02));
    for (const sx of [-1, 1]) part(p, box(0.035, 0.045, d - 0.04), mat(DARK_WOOD), sx * (w / 2 - 0.02), top - 0.04, 0);
    const boards = 13;
    for (let i = 0; i < boards; i++) {
      const bw = w / boards;
      part(p, box(bw - 0.006, 0.018, d + 0.03), mat(WOODS[Math.floor(hash2(i, 5) * 4)]), -w / 2 + (i + 0.5) * bw, top - 0.009, (hash2(i, 6) - 0.5) * 0.012);
    }
    // A step down to the dance ring.
    part(p, box(0.3, 0.02, 0.09), mat(WOODS[1]), -0.2, 0.045, d / 2 + 0.065);
    for (const s of [-1, 1]) part(p, box(0.02, 0.04, 0.08), mat(DARK_WOOD), -0.2 + s * 0.12, 0.02, d / 2 + 0.065);

    // Carved posts with a beam between them: whatever a festival hangs up hangs here.
    const wood = mat('#6d4a2c');
    const bright = mat('#8a6440');
    const back = -d / 2 + 0.03;
    for (const s of [-1, 1]) {
      const px = s * (w / 2 - 0.03);
      part(p, box(0.05, beam, 0.05), wood, px, beam / 2, back);
      for (const y of [0.3, 0.42]) part(p, box(0.062, 0.02, 0.062), bright, px, y, back);
      part(p, chip(0.042), bright, px, 0.36, back, [0, Math.PI / 4, 0]);
      part(p, turned('Finial', [[0.001, 0.12], [0.014, 0.1], [0.024, 0.07], [0.014, 0.045], [0.02, 0.03], [0.03, 0.015], [0.03, 0]]), bright, px, beam + 0.02, back);
      stick(p, [px - s * 0.01, beam - 0.17, back], [px - s * 0.17, beam - 0.02, back], 0.014, wood);
      // The rail comes a little way round the sides.
      part(p, box(0.032, 0.2, 0.032), wood, px, top + 0.1, 0.1);
      part(p, box(0.028, 0.022, d / 2 + 0.07), wood, px, top + 0.2, back + (d / 2 + 0.07) / 2);
      for (const dz of [0.1, 0.2]) part(p, turned('Baluster', BALUSTER, 7), bright, px, top, back + dz);
    }
    part(p, box(w + 0.12, 0.045, 0.045), wood, 0, beam, back);
    part(p, box(w - 0.08, 0.024, 0.03), wood, 0, top + 0.2, back);
    for (let i = 1; i < 10; i++) part(p, turned('Baluster', BALUSTER, 7), bright, -w / 2 + 0.03 + (i / 10) * (w - 0.06), top, back);
    // Stools for the players.
    for (const [sx, sz] of [[-0.24, -0.06], [0.3, -0.08]]) {
      part(p, cyl(0.048, 0.044, 0.018, 10), mat(WOODS[2]), sx, top + 0.085, sz);
      for (let k = 0; k < 3; k++) stick(p, [sx + Math.cos(k * 2.1) * 0.045, top, sz + Math.sin(k * 2.1) * 0.045], [sx + Math.cos(k * 2.1) * 0.025, top + 0.08, sz + Math.sin(k * 2.1) * 0.025], 0.007, wood);
    }
    if (season === 'winter') {
      part(p, box(w + 0.12, 0.022, 0.055), mat(SNOW), 0, beam + 0.03, back);
      part(p, box(w - 0.08, 0.014, 0.036), mat(SNOW), 0, top + 0.218, back);
      // Swept, but for a drift along the back.
      const drift = part(p, lump(0.1), mat(SNOW), 0.1, top, back + 0.07);
      drift.scale.set(4.2, 0.35, 0.75);
    }
  });
}
const BALUSTER: [number, number][] = [[0.007, 0], [0.007, 0.03], [0.015, 0.075], [0.007, 0.105], [0.013, 0.14], [0.007, 0.17], [0.007, 0.2]];

/** Half a log on two stubs, turned to look at the ring. */
function logBench(g: THREE.Object3D, angle: number, season: Season): void {
  const { ring } = GREEN;
  const r = GREEN.benches.r;
  group(g, 'logBench', ring.x + Math.cos(angle) * r, ring.z + Math.sin(angle) * r, (p) => {
    const log = part(p, geo('greenLog', () => new THREE.CylinderGeometry(0.055, 0.055, 0.56, 10).rotateZ(Math.PI / 2)), mat('#5f452d'), 0, 0.068, 0);
    log.scale.y = 0.5;
    part(p, box(0.555, 0.014, 0.104), mat('#b08f60'), 0, 0.094, 0);
    for (const s of [-1, 1]) part(p, cyl(0.035, 0.04, 0.06, 8), mat(DARK_WOOD), s * 0.18, 0.03, 0);
    if (season === 'winter') part(p, box(0.5, 0.024, 0.085), mat(SNOW), 0, 0.11, 0);
  }, Math.PI / 2 - angle);
}

/** Flowers, fallen leaves or nothing at all, off the dance ring. */
function seasonFloor(green: THREE.Object3D, season: Season): void {
  const g = group(green, 'floor', 0, 0, () => {});
  const { ring, size } = GREEN;
  if (season === 'spring' || season === 'summer') {
    const n = season === 'spring' ? 130 : 90;
    for (let i = 0; i < n; i++) {
      // In drifts round the tree's foot, the stage and the corners, as flowers come up where nobody treads.
      const [cx, cz, spread] = [[-0.82, -0.78, 0.62], [1.25, -0.62, 0.25], [-1.25, 1.2, 0.4], [1.3, 1.25, 0.35], [-1.3, 0.2, 0.3]][i % 5];
      const a = hash2(i, 11) * Math.PI * 2;
      const r = spread * (cx === -0.82 ? 0.68 + hash2(i, 12) * 0.4 : Math.sqrt(hash2(i, 12)));
      const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
      if (Math.max(Math.abs(x), Math.abs(z)) > size / 2 || Math.hypot(x - ring.x, z - ring.z) < ring.r + 0.08) continue;
      if (Math.abs(x - GREEN.stage.x) < 0.6 && z < GREEN.stage.z + 0.4) continue;
      const h = 0.045 + hash2(i, 13) * 0.04;
      stick(g, [x, 0, z], [x + 0.008, h, z], 0.003, mat('#4f7f33'));
      const c = season === 'spring' ? ['#f2d14a', '#f4efe2', '#8d6fc0'][i % 3] : PETALS[i % 5];
      part(g, lump(0.014), mat(c), x + 0.008, h, z).scale.y = 0.6;
    }
  }
  if (season === 'autumn')
    for (let i = 0; i < 260; i++) {
      const a = hash2(i, 21) * Math.PI * 2;
      const r = 1.15 * Math.sqrt(hash2(i, 22));
      const [x, z] = [GREEN.tree[0] + Math.cos(a) * r, GREEN.tree[1] + Math.sin(a) * r];
      if (Math.max(Math.abs(x), Math.abs(z)) > size / 2 + 0.1) continue;
      const leaf = part(g, geo('greenFallen', () => new THREE.CircleGeometry(0.02, 5).rotateX(-Math.PI / 2)), mat(['#d9a92e', '#c98a24', '#e3c04a', '#a8702a'][i % 4], { side: THREE.DoubleSide }), x, 0.022 + hash2(i, 23) * 0.012, z, [(hash2(i, 24) - 0.5) * 0.7, a, (hash2(i, 25) - 0.5) * 0.7]);
      leaf.castShadow = false;
    }
  mergeStatic(g); // hundreds of them, and the ghost of a building is drawn part by part
}

/** The green on an ordinary day, `GREEN.size` across, about its middle. */
export function buildGreen(season: Season): THREE.Group {
  const g = new THREE.Group();
  g.name = 'green';
  const tree = lindenTree(season);
  tree.position.set(GREEN.tree[0], -0.02, GREEN.tree[1]);
  g.add(tree);
  treeSeat(g, season);
  stage(g, season);
  for (const k of GREEN.benches.at) logBench(g, Math.PI * k, season);
  seasonFloor(g, season);
  return g;
}
