import * as THREE from 'three';
import type { Mark } from '../sim/places';
import type { Place } from '../sim/state';
import { markOverlay } from './aoLayer';
import { box, cyl, geo, markShared, mat, part } from './materials';
import { hash2 } from './noise';
import { gableRoof } from './roofs';
import { freeze } from './staticMatrix';

/** The hidden places of the land (`sim/places.ts`): a small scene for each, and the mark that floats over one still to be visited. */

const WOOD = '#7a5a3a';
const DARK = '#4a3220';
const STONE = '#9b958a';
const MOSS = '#6f7d4a';
const LEAF = '#5d8a3c';
const WATER = '#6fb3c9';
const EMBER = '#ff8a3a';
const CLOTH = '#d9cdb0';

const rock = (g: THREE.Object3D, x: number, z: number, size: number, color = STONE, h = 0.8) => {
  const m = part(g, geo('place-rock', () => new THREE.DodecahedronGeometry(0.5, 0)), mat(color, { flat: true }), x, size * h * 0.35, z, [0, (x * 7 + z * 11) % 6, 0]);
  m.scale.set(size * 1.2, size * h, size);
  return m;
};
const ball = (g: THREE.Object3D, x: number, y: number, z: number, r: number, color: string) => {
  const m = part(g, geo('place-ball', () => new THREE.IcosahedronGeometry(1, 1)), mat(color, { flat: true }), x, y, z);
  m.scale.setScalar(r);
  return m;
};
/** A fruit tree or old trunk with a round crown. */
const crown = (g: THREE.Object3D, x: number, z: number, h: number, r: number, color = LEAF) => {
  part(g, cyl(0.04, 0.06, h), mat(DARK), x, h / 2, z);
  ball(g, x, h + r * 0.6, z, r, color);
};
const log = (g: THREE.Object3D, x: number, y: number, z: number, len: number, r = 0.05, turn = 0) =>
  part(g, cyl(r, r, len), mat(WOOD), x, y, z, [Math.PI / 2, 0, turn]);
const pool = (g: THREE.Object3D, r: number, rim: string) => {
  part(g, cyl(r, r, 0.03, 14), mat(WATER, { rough: 0.25 }), 0, 0.025, 0);
  for (let i = 0; i < 9; i++) rock(g, Math.cos((i / 9) * Math.PI * 2) * (r + 0.04), Math.sin((i / 9) * Math.PI * 2) * (r + 0.04), 0.15 + (i % 3) * 0.03, rim);
};
const fire = (g: THREE.Object3D, x: number, z: number) => {
  for (let i = 0; i < 6; i++) rock(g, x + Math.cos(i) * 0.14, z + Math.sin(i) * 0.14, 0.08);
  part(g, cyl(0, 0.07, 0.2, 5), mat(EMBER, { flat: true }), x, 0.1, z);
};
const wheel = (g: THREE.Object3D, x: number, y: number, z: number, r: number, lean = 0) => {
  part(g, geo(`place-wheel${r}`, () => new THREE.TorusGeometry(r, r * 0.12, 5, 14)), mat(DARK), x, y, z, [lean, 0, 0]);
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) part(g, box(r * 2, r * 0.12, r * 0.1), mat(WOOD), x, y, z, [lean, 0, a]);
};
const cart = (g: THREE.Object3D, tilt: number) => {
  const c = new THREE.Group();
  part(c, box(0.62, 0.05, 0.34), mat(WOOD), 0, 0.2, 0);
  for (const z of [-0.17, 0.17]) part(c, box(0.62, 0.12, 0.02), mat(WOOD), 0, 0.27, z);
  for (const x of [-0.18, 0.2]) wheel(c, x, 0.13, 0.21, 0.12);
  part(c, cyl(0.015, 0.015, 0.5), mat(DARK), 0.52, 0.18, 0, [0, 0, Math.PI / 2]);
  c.rotation.z = tilt;
  g.add(c);
  return c;
};
const ewe = (g: THREE.Object3D, x: number, z: number) => {
  ball(g, x, 0.1, z, 0.075, '#efe9da');
  ball(g, x + 0.08, 0.12, z, 0.032, '#3a332c');
};

const MODELS: Record<string, (g: THREE.Group) => void> = {
  'old-orchard': (g) => {
    for (const [x, z] of [[-0.45, -0.35], [0.4, -0.45], [0, 0.15], [-0.5, 0.45], [0.5, 0.4]]) {
      crown(g, x, z, 0.32, 0.22);
      for (let i = 0; i < 4; i++) ball(g, x + Math.cos(i * 1.7) * 0.2, 0.42 + (i % 2) * 0.1, z + Math.sin(i * 1.7) * 0.2, 0.028, '#c8321e');
    }
    part(g, cyl(0.1, 0.07, 0.1), mat(WOOD), 0.25, 0.05, -0.05);
  },
  'wild-bees': (g) => {
    part(g, cyl(0.14, 0.2, 0.95), mat(DARK), 0, 0.475, 0);
    part(g, cyl(0.08, 0.08, 0.03), mat('#1c130b'), 0, 0.6, 0.155, [Math.PI / 2, 0, 0]);
    part(g, box(0.05, 0.22, 0.02), mat('#e3a21f', { rough: 0.3 }), 0.02, 0.47, 0.175);
    ball(g, 0, 1.1, 0, 0.34, LEAF);
    for (let i = 0; i < 7; i++) ball(g, Math.cos(i * 2.1) * 0.3, 0.5 + (i % 4) * 0.09, 0.2 + Math.sin(i * 2.1) * 0.14, 0.014, '#e8b52a');
  },
  'ruined-chapel': (g) => {
    const s = mat('#cfc7b4', { map: 'stone' });
    part(g, box(0.06, 0.6, 1), s, -0.35, 0.3, 0);
    part(g, box(0.06, 0.34, 0.6), s, 0.35, 0.17, -0.2);
    part(g, box(0.7, 0.45, 0.06), s, 0, 0.225, -0.5);
    for (const x of [-0.25, 0.25]) part(g, box(0.2, 0.85, 0.08), s, x, 0.425, 0.5);
    part(g, box(0.7, 0.14, 0.08), s, 0, 0.9, 0.5);
    part(g, box(0.04, 0.26, 0.03), mat(DARK), 0, 1.1, 0.5);
    part(g, box(0.15, 0.04, 0.03), mat(DARK), 0, 1.14, 0.5);
    for (const [x, z, k] of [[0.45, 0.25, 0.18], [0.15, 0, 0.13], [0.5, 0.05, 0.12]]) rock(g, x, z, k, '#cfc7b4');
  },
  'charcoal-camp': (g) => {
    part(g, cyl(0.06, 0.36, 0.42, 10), mat('#2c2622', { flat: true }), -0.25, 0.21, -0.1);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) log(g, 0.22 + i * 0.11 + row * 0.055, 0.05 + row * 0.095, 0.1, 0.5);
    part(g, cyl(0.03, 0.03, 0.2), mat(WOOD), 0.05, 0.1, 0.5);
  },
  'lookout-rock': (g) => {
    rock(g, 0, 0, 1.1, STONE, 1.5);
    rock(g, 0.42, 0.25, 0.7, '#8c877c', 1);
    rock(g, -0.45, 0.2, 0.55, MOSS, 0.9);
    rock(g, 0.08, -0.05, 0.62, '#a8a296', 3.4);
  },
  'sweet-spring': (g) => {
    pool(g, 0.3, '#b98a5c');
    for (let i = 0; i < 5; i++) ball(g, Math.cos(i * 2.4) * 0.12, 0.05, Math.sin(i * 2.4) * 0.12, 0.03, '#eaf6f8');
    part(g, cyl(0.07, 0.07, 0.2), mat(WOOD), 0.5, 0.1, 0.15);
    part(g, cyl(0.05, 0.03, 0.12), mat('#b5653a'), 0.42, 0.06, 0.4);
  },
  'old-cellar': (g) => {
    ball(g, 0, -0.06, -0.15, 0.55, MOSS).scale.set(0.6, 0.5, 0.55);
    part(g, box(0.3, 0.32, 0.06), mat('#120c07'), 0, 0.16, 0.36);
    for (const x of [-0.19, 0.19]) part(g, box(0.09, 0.36, 0.12), mat(STONE, { map: 'stone' }), x, 0.18, 0.38);
    part(g, box(0.5, 0.08, 0.14), mat(STONE, { map: 'stone' }), 0, 0.39, 0.38);
    part(g, box(0.28, 0.05, 0.14), mat(STONE), 0, 0.025, 0.52);
    ball(g, 0.06, 0.07, 0.42, 0.025, '#f3d463');
  },
  'giant-oak': (g) => {
    part(g, cyl(0.22, 0.34, 1), mat(DARK), 0, 0.5, 0);
    for (let i = 0; i < 6; i++) ball(g, Math.cos(i) * 0.5, 1.25 + (i % 2) * 0.22, Math.sin(i) * 0.5, 0.42, i % 2 ? LEAF : '#4d7a33');
    ball(g, 0, 1.65, 0, 0.5, LEAF);
    log(g, 0.65, 0.1, 0.55, 0.8, 0.09, 0.5);
  },
  'salt-spring': (g) => {
    pool(g, 0.34, '#f2f0ea');
    for (let i = 0; i < 6; i++) rock(g, Math.cos(i * 1.1) * 0.52, Math.sin(i * 1.1) * 0.52, 0.12, '#ffffff', 0.4);
    part(g, cyl(0.02, 0.02, 0.55), mat(DARK), -0.45, 0.275, -0.3);
  },
  'roman-stone': (g) => {
    part(g, cyl(0.12, 0.14, 0.8, 10), mat('#d8d2c2'), 0, 0.4, 0);
    part(g, box(0.34, 0.09, 0.34), mat(STONE), 0, 0.045, 0);
    for (let i = 0; i < 4; i++) part(g, box(0.13, 0.012, 0.02), mat('#6d675a'), 0, 0.42 + i * 0.08, 0.13);
    for (let i = 0; i < 10; i++) part(g, box(0.2, 0.04, 0.17), mat(i % 3 ? '#b3ad9e' : '#a39d8e'), 0.38 + (i % 2) * 0.22, 0.012, -0.5 + Math.floor(i / 2) * 0.22);
  },
  'shepherd-hut': (g) => {
    part(g, box(0.5, 0.32, 0.55), mat(WOOD, { map: 'logs' }), -0.2, 0.16, -0.1);
    part(g, box(0.14, 0.24, 0.03), mat(DARK), -0.2, 0.12, 0.18);
    const roof = new THREE.Group();
    roof.position.set(-0.2, 0, -0.1);
    gableRoof(roof, 0.25, 0.55, 0.32, 0.26, mat('#c9a463', { map: 'thatch' }), mat(WOOD));
    g.add(roof);
    ewe(g, 0.4, 0.2);
    ewe(g, 0.55, -0.15);
    ewe(g, 0.3, 0.5);
  },
  'mill-wreck': (g) => {
    part(g, box(0.5, 0.3, 0.45), mat(WOOD, { map: 'planks' }), -0.25, 0.15, -0.15);
    for (const [x, z] of [[-0.48, 0.05], [-0.02, 0.05], [-0.48, -0.35]]) part(g, box(0.05, 0.66, 0.05), mat(DARK), x, 0.33, z);
    part(g, box(0.56, 0.05, 0.05), mat(DARK), -0.25, 0.64, 0.05, [0, 0, 0.12]);
    wheel(g, 0.42, 0.26, 0.2, 0.34, -0.5);
  },
  'travellers-fire': (g) => {
    fire(g, 0.35, 0.3);
    const c = cart(g, 0.1);
    c.position.set(-0.2, 0, -0.2);
    part(c, geo('place-hood', () => new THREE.CylinderGeometry(0.19, 0.19, 0.5, 10, 1, false, 0, Math.PI)), mat(CLOTH), -0.03, 0.31, 0, [0, 0, Math.PI / 2]);
  },
  'stray-sheep': (g) => {
    for (const [x, z] of [[-0.25, 0], [0.1, -0.25], [0.3, 0.1]]) ball(g, x, 0.12, z, 0.2, MOSS);
    ewe(g, 0, 0.2);
    ewe(g, -0.3, 0.35);
  },
  'mushroom-ring': (g) => {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const h = 0.08 + (i % 3) * 0.03;
      part(g, cyl(0.018, 0.022, h), mat('#f1e8d6'), Math.cos(a) * 0.42, h / 2, Math.sin(a) * 0.42);
      part(g, cyl(0.02, 0.065, 0.045), mat(i % 4 ? '#a8683a' : '#c8321e'), Math.cos(a) * 0.42, h + 0.015, Math.sin(a) * 0.42);
    }
  },
  'stuck-cart': (g) => {
    cart(g, -0.4).position.y = 0.06;
    for (const [x, z, c] of [[0.35, 0.4, '#b5653a'], [0.15, 0.5, '#4f78c8'], [-0.3, 0.45, '#c8321e'], [0.5, 0.2, '#b5653a']] as const) part(g, cyl(0.045, 0.03, 0.08), mat(c), x, 0.04, z);
  },
  'deer-tracks': (g) => {
    log(g, 0, 0.12, -0.1, 1.1, 0.11, 0.4);
    for (let i = 0; i < 8; i++) part(g, box(0.035, 0.012, 0.055), mat('#8fa0b5'), -0.5 + i * 0.13, 0.012, 0.32 + (i % 2) * 0.07);
    for (let i = 0; i < 5; i++) ball(g, 0.1 + (i % 3) * 0.05, 0.03, 0.12 + Math.floor(i / 3) * 0.05, 0.026, '#8a5520');
  },
};

/** Changes whenever the place should be built again. */
export function placeKey(p: Place): string {
  return `${p.kind}|${p.x}|${p.y}`;
}

/** The place as it stands in the land, tagged so a click finds it. */
export function placeModel(p: Place): THREE.Group {
  const g = new THREE.Group();
  g.userData.placeId = p.id;
  MODELS[p.kind]?.(g);
  g.position.set(p.x, 0, p.y);
  g.rotation.y = (hash2(p.x, p.y, 3) - 0.5) * 1.2;
  return freeze(g);
}

/** How high the mark floats, and how big it is: large enough to find from a village's distance. */
export const MARK_HEIGHT = 2.1;
const MARK_SIZE = 1.1;

const materials = new Map<Mark, THREE.SpriteMaterial>();
function markMaterial(mark: Mark): THREE.SpriteMaterial {
  let m = materials.get(mark);
  if (m) return m;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const block = (color: string, x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(x * 4, y * 4, w * 4, h * 4);
    };
    // A parchment tag with a point below, in the HUD's palette and pixels.
    block('#4a1210', 2, 0, 12, 12);
    block('#4a1210', 1, 1, 14, 10);
    block('#4a1210', 5, 12, 6, 2);
    block('#4a1210', 7, 14, 2, 2);
    const fill = mark === '?' ? '#f0e3b8' : '#efc073';
    block(fill, 2, 1, 12, 10);
    block(fill, 6, 11, 4, 2);
    if (mark === '?') {
      block('#d62a1e', 6, 2, 4, 1);
      block('#d62a1e', 5, 3, 2, 2);
      block('#d62a1e', 9, 3, 2, 2);
      block('#d62a1e', 8, 5, 2, 1);
      block('#d62a1e', 7, 6, 2, 2);
    } else block('#d62a1e', 7, 2, 2, 6);
    block('#d62a1e', 7, 9, 2, 2);
  }
  const map = markShared(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  m = markShared(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  materials.set(mark, m);
  return m;
}

/** The mark over a place, tagged like the place so it can be clicked too. */
export function markSprite(p: Place, mark: Mark): THREE.Sprite {
  const s = markOverlay(new THREE.Sprite(markMaterial(mark)));
  s.scale.setScalar(MARK_SIZE);
  s.renderOrder = 5;
  s.userData.placeId = p.id;
  s.position.set(p.x, 0, p.y);
  return s;
}
