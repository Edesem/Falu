import balance from '../sim/balance.json';
import * as THREE from 'three';
import type { Culture, Job, Villager } from '../sim/state';
import { JOB_COLORS } from '../ui/labels';
import { box, cyl, geo, mat, part } from './materials';
import { hash2 } from './noise';
import { outfitFor, type Outfit } from './outfits';
import { mergeStatic } from './mergeStatic';
import { ADULT_HEIGHT } from './scale';
import { sexOf } from '../sim/names';

const SKIN = ['#f1c9a5', '#e0b08a', '#c99470', '#a8795a'];
const HAIR = ['#2a1d14', '#3b2717', '#1a1410', '#5a3a20', '#6e4a2a'];

/** Hats by culture: a fedora, a lambswool cap, a long-brimmed hat, a felt hat or a headscarf. */
function hat(g: THREE.Object3D, o: Outfit, hair: THREE.Material): void {
  const y = 0.325;
  const c = mat(o.hatColor || '#22201e', { rough: 0.8 });
  const band = mat(o.hatBand || o.hatColor || '#22201e');
  switch (o.hat) {
    case 'fedora':
      // Snap brim, a pinched crown and a dark grey ribbon.
      part(g, cyl(0.085, 0.088, 0.008, 16), c, 0, y + 0.004, 0);
      part(g, cyl(0.036, 0.048, 0.06, 12), c, 0, y + 0.036, 0);
      part(g, box(0.05, 0.012, 0.012), c, 0, y + 0.066, 0.012);
      part(g, cyl(0.0495, 0.0495, 0.014, 12), band, 0, y + 0.014, 0);
      break;
    case 'lambCap':
      part(g, cyl(0.05, 0.056, 0.095, 10), c, 0, y + 0.045, 0);
      part(g, geo('capTop', () => new THREE.SphereGeometry(0.05, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)), c, 0, y + 0.09, 0).scale.y = 0.35;
      break;
    case 'wideBrim':
      // A long, flat brim and a low round crown.
      part(g, cyl(0.125, 0.125, 0.007, 20), c, 0, y + 0.004, 0);
      part(g, cyl(0.042, 0.048, 0.07, 12), c, 0, y + 0.04, 0);
      part(g, geo('crownTop', () => new THREE.SphereGeometry(0.042, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2)), c, 0, y + 0.075, 0).scale.y = 0.4;
      break;
    case 'felt':
      part(g, cyl(0.075, 0.075, 0.01, 12), c, 0, y + 0.005, 0);
      part(g, cyl(0.042, 0.048, 0.05, 10), c, 0, y + 0.03, 0);
      part(g, cyl(0.049, 0.049, 0.014, 10), band, 0, y + 0.014, 0);
      break;
    case 'kerchief':
      // A headscarf over the hair, knotted at the nape.
      part(g, geo('scarf', () => new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), c, 0, 0.3, -0.004, [-0.75, 0, 0]);
      part(g, geo('scarfTail', () => new THREE.ConeGeometry(0.026, 0.06, 4)), c, 0, 0.26, -0.045, [Math.PI * 0.85, 0, 0]);
      break;
    default:
      // Hair parted in the middle and gathered in a bun.
      part(g, geo('hairCap', () => new THREE.SphereGeometry(0.048, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), hair, 0, 0.3, -0.003, [-0.55, 0, 0]);
      part(g, geo('bun', () => new THREE.SphereGeometry(0.024, 8, 6)), hair, 0, 0.312, -0.05);
  }
}

/** Moustache and beard, on the face (local +z). */
function facialHair(g: THREE.Object3D, o: Outfit, hair: THREE.Material): void {
  if (o.facialHair === 'none') return;
  const y = 0.288;
  const z = 0.041;
  if (o.facialHair === 'wideMoustache') {
    // A thick handlebar moustache sweeping out past the cheeks.
    part(g, box(0.05, 0.014, 0.016), hair, 0, y, z);
    for (const side of [-1, 1]) part(g, box(0.028, 0.011, 0.014), hair, side * 0.034, y + 0.004, z - 0.006, [0, side * -0.5, side * 0.35]);
  } else part(g, box(0.036, 0.011, 0.013), hair, 0, y, z);
  if (o.facialHair === 'beard') {
    const beard = part(g, geo('beard', () => new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65)), hair, 0, 0.29, 0.012);
    beard.scale.set(1, 1.15, 0.9);
  }
}

/** A skirt flaring from the waist, in horizontal bands of colour. */
function skirt(g: THREE.Object3D, bands: string[]): void {
  const top = 0.175;
  const bottom = 0.035;
  const rt = 0.055;
  const rb = 0.088;
  const n = bands.length;
  for (let i = 0; i < n; i++) {
    const y0 = top - ((top - bottom) * i) / n;
    const y1 = top - ((top - bottom) * (i + 1)) / n;
    const r0 = rt + ((rb - rt) * i) / n;
    const r1 = rt + ((rb - rt) * (i + 1)) / n;
    const h = y0 - y1;
    part(g, cyl(+r0.toFixed(4), +r1.toFixed(4), +h.toFixed(4), 14), mat(bands[i]), 0, y1 + h / 2, 0);
  }
}

const TOOL: Partial<Record<Job, (g: THREE.Object3D) => void>> = {
  woodcutter: (g) => {
    part(g, box(0.012, 0.16, 0.012), mat('#6b4428'), 0, -0.06, 0);
    part(g, box(0.05, 0.035, 0.008), mat('#9aa3aa', { rough: 0.4 }), 0.02, -0.13, 0);
  },
  farmer: (g) => {
    part(g, box(0.01, 0.3, 0.01), mat('#8a6a45'), 0, 0.02, 0);
    part(g, box(0.12, 0.012, 0.006), mat('#b8c0c6', { rough: 0.4 }), 0.05, 0.16, 0);
  },
  fisher: (g) => {
    part(g, box(0.008, 0.36, 0.008), mat('#8a6a45'), 0, 0.08, 0.05, [0.5, 0, 0]);
  },
  musician: (g) => {
    part(g, box(0.035, 0.08, 0.015), mat('#9a4a20'), 0, 0.02, 0.03);
  },
  builder: (g) => {
    part(g, box(0.01, 0.1, 0.01), mat('#6b4428'), 0, -0.04, 0);
    part(g, box(0.04, 0.025, 0.025), mat('#555', { rough: 0.5 }), 0, -0.09, 0);
  },
};

export interface Person extends THREE.Group {
  userData: { villagerId: number; familyId: number; legs: THREE.Object3D[]; arms: THREE.Object3D[]; job: Job; last: THREE.Vector2; heading: number; size: number };
}

/** How tall the figure is modelled, feet to crown (without the hat). */
const MODEL_HEIGHT = 0.345;
/** A grown-up's figure scale: 1.7 m tall in the world's scale (see scale.ts). */
const ADULT_SCALE = ADULT_HEIGHT / MODEL_HEIGHT;

/** How big a figure is drawn: babies small, growing to grown-up size when they come of age. */
export function figureScale(age: number): number {
  const grown = balance.comingOfAgeYears;
  if (age >= grown) return ADULT_SCALE;
  return (0.4 + (0.8 - 0.4) * (age / (grown - 1))) * (ADULT_SCALE / 1.15);
}

/** Skin runs in the family someone was born into, so it stays the same through marriage. */
export function skinTone(v: Pick<Villager, 'familyId' | 'bornInto'>): string {
  return SKIN[Math.floor(hash2(v.bornInto ?? v.familyId, 1) * SKIN.length)];
}

/** A figure shows its villager's job and family dress, so either changing means a new figure. */
export function needsRebuild(p: Person, v: Pick<Villager, 'job' | 'familyId'>): boolean {
  return p.userData.job !== v.job || p.userData.familyId !== v.familyId;
}

/** The figure as many small parts, with each limb marked as a merge unit. See `makePerson` for the drawable one. */
export function makePersonUnmerged(v: Villager, culture: Culture): Person {
  const g = new THREE.Group() as Person;
  const woman = sexOf(v) === 'f';
  const o = outfitFor(culture, woman, v.id);
  const skin = mat(skinTone(v));
  const hair = mat(HAIR[Math.floor(hash2(v.id, 4) * HAIR.length)], { rough: 1 });
  const shirt = mat(o.shirt);
  const legsMat = mat(o.legs);
  const boots = mat('#1e1a17');
  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.028, 0.13, 0);
    part(hip, box(woman ? 0.026 : 0.035, 0.12, woman ? 0.03 : 0.04), legsMat, 0, -0.06, 0);
    part(hip, box(0.038, 0.025, 0.055), boots, 0, -0.115, 0.008);
    if (!woman) part(hip, box(0.04, 0.04, 0.045), boots, 0, -0.095, 0);
    hip.userData.mergeUnit = true;
    g.add(hip);
    legs.push(hip);
  }
  if (woman) {
    skirt(g, o.skirt ?? ['#2c3f5c']);
    if (o.apron) part(g, box(0.045, 0.1, 0.006), mat(o.apron), 0, 0.125, 0.066, [-0.2, 0, 0]);
    part(g, cyl(0.045, 0.056, 0.11, 10), shirt, 0, 0.225, 0);
  } else part(g, cyl(0.05, 0.062, 0.13, 10), shirt, 0, 0.19, 0);
  if (o.vest) {
    // Open at the front so the white shirt shows.
    const vest = geo('vest', () => new THREE.CylinderGeometry(0.054, 0.066, 0.11, 12, 1, true, 0.55, Math.PI * 2 - 1.1));
    part(g, vest, mat(o.vest, { side: THREE.DoubleSide }), 0, 0.2, 0);
    for (let i = 0; i < 3; i++) part(g, geo('button', () => new THREE.SphereGeometry(0.004, 4, 3)), mat('#c9b27a', { rough: 0.4 }), 0.032, 0.17 + i * 0.025, 0.054);
  }
  const waistY = woman ? 0.178 : 0.135;
  part(g, cyl(woman ? 0.057 : 0.064, woman ? 0.057 : 0.064, woman ? 0.016 : 0.022, 10), mat(o.belt ?? '#3a2a1e'), 0, waistY, 0);
  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(side * (woman ? 0.058 : 0.068), woman ? 0.262 : 0.245, 0);
    part(sh, box(woman ? 0.032 : 0.03, 0.11, woman ? 0.032 : 0.03), shirt, 0, -0.05, 0);
    part(sh, geo('hand', () => new THREE.SphereGeometry(0.017, 6, 4)), skin, 0, -0.11, 0);
    if (side === 1 && TOOL[v.job]) {
      const t = new THREE.Group();
      t.position.set(0, -0.11, 0.01);
      TOOL[v.job]!(t);
      sh.add(t);
    }
    sh.userData.mergeUnit = true;
    g.add(sh);
    arms.push(sh);
  }
  // A neckerchief in the colour of their work, matching the job board.
  const kerchief = mat(JOB_COLORS[v.job]);
  part(g, cyl(0.026, 0.036, 0.022, 10), kerchief, 0, woman ? 0.272 : 0.258, 0);
  part(g, geo('kerchiefTip', () => new THREE.ConeGeometry(0.018, 0.04, 3)), kerchief, 0, woman ? 0.252 : 0.238, 0.03, [Math.PI, 0, 0]);
  part(g, geo('head', () => new THREE.SphereGeometry(0.045, 12, 10)), skin, 0, 0.3, 0);
  for (const side of [-1, 1]) part(g, geo('eye', () => new THREE.SphereGeometry(0.0055, 5, 4)), mat('#1a1410'), side * 0.016, 0.307, 0.041);
  if (!woman && o.hat !== 'none') part(g, geo('hairBack', () => new THREE.SphereGeometry(0.046, 10, 6, Math.PI * 0.6, Math.PI * 0.8, Math.PI * 0.3, Math.PI * 0.35)), hair, 0, 0.3, 0);
  facialHair(g, o, hair);
  hat(g, o, hair);
  g.userData = { villagerId: v.id, familyId: v.familyId, legs, arms, job: v.job, last: new THREE.Vector2(NaN, NaN), heading: 0, size: woman ? 0.94 : 1 };
  return g;
}

/** A villager in the folk costume of their culture: trousers and hats for men, skirts and scarves for women. Merged to a handful of meshes. */
export function makePerson(v: Villager, culture: Culture): Person {
  const g = makePersonUnmerged(v, culture);
  for (const limb of g.userData.legs) mergeStatic(limb);
  for (const limb of g.userData.arms) mergeStatic(limb);
  mergeStatic(g);
  return g;
}

/** Frees the merged geometry a figure owns. Shared, cached geometry and materials are left alone. */
export function disposePerson(p: THREE.Object3D): void {
  p.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.userData.ownGeometry) m.geometry.dispose();
  });
}

/** Swing limbs while walking; bob gently in place otherwise. */
export function animatePerson(p: Person, x: number, z: number, t: number, dancing: boolean): void {
  const d = p.userData;
  const dx = x - d.last.x;
  const dz = z - d.last.y;
  const moving = Number.isFinite(dx) && Math.hypot(dx, dz) > 0.0005;
  if (moving) d.heading = Math.atan2(dx, dz);
  if (!Number.isFinite(d.last.x)) d.heading = hash2(p.userData.villagerId, 2) * 6.28;
  d.last.set(x, z);
  // Turn smoothly towards the heading.
  let diff = d.heading - p.rotation.y;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  p.rotation.y += diff * 0.2;
  const phase = t * 11 + p.userData.villagerId;
  const swing = moving ? Math.sin(phase) * 0.6 : 0;
  d.legs[0].rotation.x = swing;
  d.legs[1].rotation.x = -swing;
  const working = !moving && d.job !== 'idle' && !dancing;
  d.arms[0].rotation.x = moving ? -swing * 0.8 : 0;
  d.arms[1].rotation.x = moving ? swing * 0.8 : working ? -0.6 + Math.sin(t * 4 + p.userData.villagerId) * 0.5 : dancing ? -2.6 : 0;
  d.arms[0].rotation.z = dancing ? -2.4 : 0;
}
