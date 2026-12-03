import * as THREE from 'three';
import type { Culture, Job, Villager } from '../sim/state';
import { CULTURE_COLORS, JOB_COLORS } from '../ui/labels';
import { box, cyl, geo, mat, part } from './materials';
import { hash2 } from './noise';

const SKIN = ['#f1c9a5', '#e0b08a', '#c99470', '#a8795a'];

function hat(g: THREE.Object3D, culture: Culture, y: number): void {
  const band = mat(CULTURE_COLORS[culture]);
  if (culture === 'romanian') {
    // Tall lambswool cap.
    part(g, cyl(0.05, 0.055, 0.09, 10), mat('#3a332e'), 0, y + 0.045, 0);
    part(g, cyl(0.056, 0.056, 0.015, 10), band, 0, y + 0.01, 0);
  } else if (culture === 'roma') {
    // Wide brim.
    part(g, cyl(0.1, 0.1, 0.01, 12), mat('#2b2420'), 0, y + 0.005, 0);
    part(g, cyl(0.045, 0.05, 0.06, 10), mat('#2b2420'), 0, y + 0.035, 0);
    part(g, cyl(0.051, 0.051, 0.015, 10), band, 0, y + 0.015, 0);
  } else {
    // Small felt hat with a coloured band.
    part(g, cyl(0.075, 0.075, 0.01, 12), mat('#22201e'), 0, y + 0.005, 0);
    part(g, cyl(0.042, 0.048, 0.05, 10), mat('#22201e'), 0, y + 0.03, 0);
    part(g, cyl(0.049, 0.049, 0.014, 10), band, 0, y + 0.014, 0);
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
  userData: { villagerId: number; legs: THREE.Object3D[]; arms: THREE.Object3D[]; job: Job; last: THREE.Vector2; heading: number };
}

/** A little villager: boots, trousers, shirt in the colour of their work, hat by culture. */
export function makePerson(v: Villager, culture: Culture): Person {
  const g = new THREE.Group() as Person;
  const skin = mat(SKIN[Math.floor(hash2(v.familyId, 1) * SKIN.length)]);
  const shirt = mat(JOB_COLORS[v.job]);
  const trousers = mat(v.id % 2 ? '#2f2a26' : '#3a3a48');
  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.028, 0.13, 0);
    part(hip, box(0.035, 0.12, 0.04), trousers, 0, -0.06, 0);
    part(hip, box(0.04, 0.025, 0.055), mat('#1e1a17'), 0, -0.115, 0.008);
    g.add(hip);
    legs.push(hip);
  }
  part(g, cyl(0.05, 0.062, 0.13, 8), shirt, 0, 0.19, 0);
  part(g, cyl(0.064, 0.064, 0.02, 8), mat('#3a2a1e'), 0, 0.135, 0);
  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.068, 0.245, 0);
    part(sh, box(0.03, 0.11, 0.03), mat('#f1ece2'), 0, -0.05, 0);
    part(sh, geo('hand', () => new THREE.SphereGeometry(0.017, 6, 4)), skin, 0, -0.11, 0);
    if (side === 1 && TOOL[v.job]) {
      const t = new THREE.Group();
      t.position.set(0, -0.11, 0.01);
      TOOL[v.job]!(t);
      sh.add(t);
    }
    g.add(sh);
    arms.push(sh);
  }
  part(g, geo('head', () => new THREE.SphereGeometry(0.045, 10, 8)), skin, 0, 0.3, 0);
  hat(g, culture, 0.33);
  g.userData = { villagerId: v.id, legs, arms, job: v.job, last: new THREE.Vector2(NaN, NaN), heading: 0 };
  return g;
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
