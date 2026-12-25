/** The small things of the neighbouring villages: haystacks, carts, beehives, a churchyard and the like, built from boxes and rounds. */
import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { PropKind } from '../sim/neighbourLayout';
import type { Culture } from '../sim/state';
import { box, cyl, geo, mat, part } from './materials';
import { hash2 } from './noise';
import { villageTree } from './plantedTrees';
import { DARK_WOOD, SNOW } from './roofs';

const WOOD = '#8a6a45';
const STAKE = '#6b4a2e';
const BLOOMS = ['#c4342c', '#e0a92a', '#cf5c98', '#e6e0d0', '#6a4aa6'];
const LAWN: Record<Season, string> = { spring: '#6a8a40', summer: '#6c8439', autumn: '#7c7b42', winter: '#eef3f7' };

type Make = (g: THREE.Group, id: number, season: Season) => void;
const ball = (r: number) => geo(`propBall${r}`, () => new THREE.IcosahedronGeometry(r, 1));
/** A log lying along x. */
const log = (g: THREE.Object3D, r: number, len: number, x: number, y: number, z: number, colour = '#8a6844') => {
  part(g, cyl(r, r, len, 7), mat(colour, { map: 'logs' }), x, y, z, [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) part(g, cyl(r * 0.85, r * 0.85, 0.006, 7), mat('#d8b884'), x + (s * len) / 2, y, z, [0, 0, Math.PI / 2]);
};

const PROPS: Record<PropKind, Make> = {
  linden(g, id, season) {
    const size = 0.42 + hash2(id, 1) * 0.2;
    g.add(villageTree(id, season, size));
    // A ring of stones round its foot.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + id;
      part(g, geo('ringStone', () => new THREE.IcosahedronGeometry(0.045, 0)), mat(i % 2 ? '#a39d92' : '#8f897e', { flat: true }), Math.cos(a) * 0.24, 0.015, Math.sin(a) * 0.24);
    }
  },
  /** Hay built up round a pole, as it is in the hills. */
  haystack(g, id, season) {
    const tall = 0.62 + hash2(id, 2) * 0.16;
    const hay = mat(season === 'spring' ? '#b9a565' : '#cdb068', { map: 'thatch' });
    part(g, geo('hayFoot', () => new THREE.CylinderGeometry(0.3, 0.23, 0.32, 12)), hay, 0, 0.16, 0);
    part(g, geo(`hayTop${tall}`, () => new THREE.ConeGeometry(0.31, tall - 0.3, 12)), season === 'winter' ? mat(SNOW) : hay, 0, 0.32 + (tall - 0.3) / 2, 0);
    part(g, cyl(0.012, 0.016, tall + 0.14, 5), mat(STAKE), 0, (tall + 0.14) / 2, 0);
  },
  woodpile(g, _id, season) {
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 9 - row; i++) {
        const x = -0.36 + i * 0.09 + row * 0.045;
        part(g, cyl(0.042, 0.042, 0.26, 6), mat(i % 2 ? '#8a6844' : '#9a7650'), x, 0.042 + row * 0.074, 0, [Math.PI / 2, 0, 0]);
        part(g, cyl(0.036, 0.036, 0.266, 6), mat('#d8b884'), x, 0.042 + row * 0.074, 0, [Math.PI / 2, 0, 0]);
      }
    if (season === 'winter') part(g, box(0.62, 0.02, 0.26), mat(SNOW), 0, 0.24, 0);
  },
  /** A farm cart with ladder sides, sometimes with hay on. */
  cart(g, id, season) {
    const wood = mat(WOOD, { map: 'planks' });
    part(g, box(0.62, 0.03, 0.28), wood, -0.12, 0.17, 0);
    for (const s of [-1, 1]) {
      part(g, box(0.66, 0.02, 0.02), mat(DARK_WOOD), -0.12, 0.31, s * 0.18);
      for (let i = 0; i < 5; i++) part(g, box(0.016, 0.16, 0.016), mat(DARK_WOOD), -0.39 + i * 0.135, 0.24, s * 0.16, [s * 0.2, 0, 0]);
      for (const x of [-0.32, 0.1]) {
        part(g, geo('cartRim', () => new THREE.TorusGeometry(0.115, 0.016, 5, 14)), mat(DARK_WOOD), x, 0.13, s * 0.21);
        for (let k = 0; k < 3; k++) part(g, box(0.014, 0.21, 0.012), wood, x, 0.13, s * 0.21, [0, 0, (k * Math.PI) / 3]);
      }
    }
    part(g, cyl(0.014, 0.018, 0.38, 5), mat(DARK_WOOD), 0.35, 0.12, 0, [0, 0, Math.PI / 2 - 0.2]);
    if (hash2(id, 3) < 0.6 && season !== 'winter') part(g, ball(0.2), mat('#cdb068', { map: 'thatch' }), -0.12, 0.27, 0).scale.set(1.35, 0.7, 0.75);
    else if (season === 'winter') part(g, box(0.6, 0.02, 0.26), mat(SNOW), -0.12, 0.195, 0);
  },
  /** Straw skeps on a bench. */
  beehives(g, _id, season) {
    part(g, box(0.86, 0.025, 0.2), mat(WOOD, { map: 'planks' }), 0, 0.1, 0);
    for (const x of [-0.36, 0.36]) part(g, box(0.03, 0.1, 0.18), mat(DARK_WOOD), x, 0.05, 0);
    for (const x of [-0.29, 0, 0.29]) {
      part(g, geo('skep', () => new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat('#d2ac5c', { map: 'thatch' }), x, 0.11, 0).scale.y = 1.35;
      part(g, box(0.03, 0.025, 0.02), mat('#2a1f18'), x, 0.125, -0.095);
      if (season === 'winter') part(g, ball(0.05), mat(SNOW), x, 0.23, 0).scale.y = 0.5;
    }
  },
  /** Rows of cabbages and beans on poles. */
  vegetables(g, id, season) {
    for (const z of [-0.2, 0, 0.2]) part(g, box(0.96, 0.03, 0.13), mat(season === 'winter' ? '#dfe3e6' : '#6b4d33'), 0, 0.015, z);
    for (let i = 0; i < 7; i++) {
      const x = -0.42 + i * 0.14;
      part(g, cyl(0.007, 0.007, 0.3, 4), mat(STAKE), x, 0.15, 0.2);
      // Only the bean poles stand through the winter.
      if (season === 'winter') continue;
      part(g, ball(0.045), mat(hash2(i, id) < 0.4 ? '#8fb06a' : '#6f9a4a', { flat: true }), x, 0.05, -0.2);
      part(g, ball(0.03), mat(season === 'autumn' ? '#d98a2e' : '#4f8a35', { flat: true }), x, 0.045, 0);
      if (season !== 'spring') part(g, ball(0.035), mat('#5a9040', { flat: true }), x, 0.16, 0.2).scale.y = 2.6;
    }
  },
  /** A small clump of garden flowers. */
  flowers(g, id, season) {
    for (let i = 0; i < 8; i++) {
      const x = (hash2(i, 1, id) - 0.5) * 0.4;
      const z = (hash2(i, 2, id) - 0.5) * 0.14;
      const h = 0.05 + hash2(i, 3, id) * 0.07;
      if (season === 'winter') {
        part(g, cyl(0.004, 0.006, h, 4), mat('#8a7a5c'), x, h / 2, z);
        continue;
      }
      part(g, ball(0.032), mat('#4f8036', { flat: true }), x, h * 0.45, z);
      part(g, geo('propBloom', () => new THREE.IcosahedronGeometry(0.02, 0)), mat(BLOOMS[Math.floor(hash2(i, 4, id) * BLOOMS.length)], { flat: true }), x, h + 0.015, z);
    }
    if (season === 'winter') part(g, ball(0.05), mat(SNOW), 0, 0.02, 0).scale.set(2.4, 0.7, 1);
  },
  logPile(g, id, season) {
    for (const x of [-0.4, 0.4]) part(g, box(0.04, 0.05, 0.62), mat(DARK_WOOD), x, 0.025, 0);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) log(g, 0.07, 1.1 + hash2(id, row * 4 + i) * 0.12, 0, 0.12 + row * 0.125, -0.22 + i * 0.145 + row * 0.072);
    if (season === 'winter') part(g, box(1, 0.03, 0.3), mat(SNOW), 0, 0.42, 0);
  },
  /** Bundles of cut reed stood together. */
  reedStack(g, _id, season) {
    const reed = mat(season === 'winter' ? '#d8c89a' : '#c2ab66', { map: 'thatch' });
    for (const [x, z] of [[-0.33, -0.1], [-0.11, 0.08], [0.11, -0.08], [0.33, 0.1], [0, -0.18]]) {
      part(g, geo('reedBundle', () => new THREE.CylinderGeometry(0.06, 0.12, 0.55, 8)), reed, x, 0.275, z);
      part(g, cyl(0.094, 0.098, 0.025, 8), mat('#7a5a38'), x, 0.28, z);
      part(g, geo('reedPlume', () => new THREE.CylinderGeometry(0.1, 0.058, 0.12, 8)), mat('#8a6a48', { map: 'thatch' }), x, 0.6, z);
    }
  },
  brickStack(g, _id, season) {
    for (let row = 0; row < 5; row++)
      for (let i = 0; i < 5; i++) part(g, box(0.14, 0.055, 0.34), mat((row + i) % 3 ? '#b5683a' : '#a85a32'), -0.32 + i * 0.16, 0.03 + row * 0.058, row % 2 ? 0.02 : -0.02);
    // Roof tiles leaning beside them, and pots.
    part(g, cyl(0.05, 0.035, 0.1, 8), mat('#c07a48'), 0.3, 0.05, -0.24);
    part(g, cyl(0.038, 0.028, 0.08, 8), mat('#a85a32'), 0.19, 0.04, -0.25);
    if (season === 'winter') part(g, box(0.78, 0.025, 0.36), mat(SNOW), 0, 0.31, 0);
  },
  stoneBlocks(g, id) {
    for (let i = 0; i < 8; i++) {
      const up = i > 4;
      const x = up ? -0.24 + (i - 5) * 0.27 : -0.38 + (i % 3) * 0.36;
      const z = up ? 0 : i < 3 ? -0.16 : 0.16;
      part(g, box(0.27, 0.15, 0.22), mat(['#a39d92', '#8f897e', '#b3aca0'][i % 3], { map: 'stone' }), x, 0.075 + (up ? 0.15 : 0), z, [0, (hash2(i, id) - 0.5) * 0.3, 0]);
    }
  },
  /** Woven cloth hung out to bleach. */
  clothRack(g, id) {
    for (const x of [-0.6, 0, 0.6]) part(g, cyl(0.014, 0.018, 0.48, 5), mat(STAKE), x, 0.24, 0);
    part(g, box(1.22, 0.014, 0.014), mat(STAKE), 0, 0.46, 0);
    const colours = ['#f4efe2', '#a63a2a', '#f1e8d2', '#2f4f7a'];
    [-0.44, -0.16, 0.16, 0.44].forEach((x, i) => {
      const long = 0.26 + hash2(i, id) * 0.1;
      part(g, box(0.22, +long.toFixed(3), 0.01), mat(colours[i]), x, 0.46 - long / 2, 0);
      part(g, box(0.222, 0.02, 0.012), mat(i % 2 ? '#f4efe2' : '#a63a2a'), x, 0.46 - long + 0.05, 0);
    });
  },
};

/** One of the small things at the origin, its front towards -z. */
export function villageProp(kind: PropKind, id: number, season: Season): THREE.Group {
  const g = new THREE.Group();
  PROPS[kind](g, Math.abs(id), season);
  return g;
}

/** A bed of flowers in a low wicker edge, with room for every colour; only a mound of snow in winter. */
export function gardenBed(id: number, season: Season): THREE.Group {
  const g = new THREE.Group();
  const [w, d] = [1.06, 0.66];
  for (const s of [-1, 1]) {
    part(g, box(w, 0.07, 0.035), mat(WOOD, { map: 'planks' }), 0, 0.035, s * (d / 2 - 0.018));
    part(g, box(0.035, 0.07, d), mat(WOOD, { map: 'planks' }), s * (w / 2 - 0.018), 0.035, 0);
  }
  if (season === 'winter') {
    part(g, box(w - 0.06, 0.08, d - 0.06), mat(SNOW), 0, 0.04, 0);
    return g;
  }
  part(g, box(w - 0.06, 0.05, d - 0.06), mat('#5a4330'), 0, 0.025, 0);
  const green = season === 'autumn' ? ['#6f7a3a', '#7d7a3c'] : ['#4f7a35', '#5d8a3e'];
  const [across, deep] = [9, 5];
  for (let i = 0; i < across; i++)
    for (let k = 0; k < deep; k++) {
      const n = i * deep + k;
      const x = ((i + 0.5) / across - 0.5) * (w - 0.14) + (hash2(id + n, 5) - 0.5) * 0.04;
      const z = ((k + 0.5) / deep - 0.5) * (d - 0.14) + (hash2(id + n, 6) - 0.5) * 0.04;
      // The tallest stand in the middle.
      const tall = 0.09 + (1 - Math.abs(k - 2) / 2) * 0.07 + hash2(id + n, 7) * 0.03;
      part(g, ball(0.055), mat(green[n % 2], { flat: true }), x, 0.07, z).scale.y = 0.9;
      part(g, ball(0.036), mat(BLOOMS[Math.floor(hash2(id + n, 8) * BLOOMS.length)], { flat: true }), x, tall, z);
    }
  return g;
}

/**
 * The yard round a church, `w` by `d`: mown grass, a gate on the street side and a path to the door, grave markers behind, and
 * its people's kind of wall. A Saxon church stands in a stone ring wall with a small gate tower; the others have a low fence.
 */
export function churchyard(w: number, d: number, culture: Culture, season: Season): THREE.Group {
  const g = new THREE.Group();
  const [hw, hd] = [w / 2 - 0.06, d / 2 - 0.06];
  const way = 0.3;
  part(g, box(+w.toFixed(2), 0.04, +d.toFixed(2)), mat(LAWN[season]), 0, 0, 0).castShadow = false;
  part(g, box(0.42, 0.012, +(d * 0.3).toFixed(2)), mat(season === 'winter' ? '#d9d6d0' : '#b09a78'), 0, 0.02, -d * 0.35).castShadow = false;
  const saxon = culture === 'saxon';
  // A Saxon church stands inside its own ring wall; the others have a paling and a gate.
  if (!saxon) paling(g, hw, hd, way, season);
  // Markers along both sides: carved posts for Hungarians, crosses for the others.
  const count = Math.max(2, Math.floor(d / 0.75));
  for (const s of [-1, 1])
    for (let i = 0; i < count; i++) {
      const x = s * (hw - (saxon ? 0.06 : 0.17));
      const z = -hd * 0.55 + (i / count) * hd * 1.6;
      if (culture === 'hungarian') {
        part(g, box(0.035, 0.24, 0.035), mat(i % 2 ? '#6b4a2e' : '#7f5c3c'), x, 0.12, z);
        part(g, box(0.05, 0.03, 0.05), mat(DARK_WOOD), x, 0.18, z, [0, Math.PI / 4, 0]);
        part(g, geo('graveTop', () => new THREE.ConeGeometry(0.03, 0.06, 4)), mat(DARK_WOOD), x, 0.27, z);
      } else {
        const stone = mat(saxon ? '#a8a296' : '#8a6a48');
        part(g, box(0.026, 0.2, 0.026), stone, x, 0.1, z);
        part(g, box(0.1, 0.026, 0.026), stone, x, 0.15, z);
      }
      if (season !== 'winter' && i % 2 === 0) part(g, ball(0.03), mat(BLOOMS[i % BLOOMS.length], { flat: true }), x, 0.03, z - 0.08);
    }
  return g;
}

/** The fence round a churchyard: pales on a stone foot, and a gate of two posts under a little shingled roof. */
function paling(g: THREE.Group, hw: number, hd: number, way: number, season: Season): void {
  const runs: [number, number, number, number][] = [
    [-(hw + way) / 2, -hd, hw - way, 0],
    [(hw + way) / 2, -hd, hw - way, 0],
    [0, hd, hw * 2, 0],
    [-hw, 0, hd * 2, Math.PI / 2],
    [hw, 0, hd * 2, Math.PI / 2],
  ];
  for (const [x, z, long, turn] of runs) {
    const run = new THREE.Group();
    run.position.set(x, 0, z);
    run.rotation.y = turn;
    g.add(run);
    const len = +long.toFixed(3);
    part(run, box(len, 0.07, 0.07), mat('#9a9286', { map: 'stone' }), 0, 0.035, 0);
    part(run, box(len, 0.018, 0.018), mat('#8b6a45'), 0, 0.17, 0);
    const n = Math.max(2, Math.round(len / 0.11));
    for (let i = 0; i <= n; i++) part(run, box(0.026, 0.17, 0.014), mat('#a5835a'), (i / n - 0.5) * len, 0.145, 0);
  }
  const high = 0.5;
  for (const s of [-1, 1]) {
    part(g, box(0.05, high, 0.05), mat(WOOD, { map: 'planks' }), s * way, high / 2, -hd);
    part(g, box(way * 2 + 0.26, 0.025, 0.17), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, high + 0.04, -hd + s * 0.06, [s * 0.6, 0, 0]);
  }
}
