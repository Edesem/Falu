/** The models of the workshops and ponds added for the village's products (epic #60), built in code like the others in `buildings.ts`. */
import * as THREE from 'three';
import type { Building } from '../sim/map';
import type { BuildingLook } from './buildings';
import { hash2 } from './noise';
import { box, cyl, geo, mat, part } from './materials';
import { DARK_WOOD, gableRoof, roofMaterial } from './roofs';

/** The salt works: a plank boiling shed, the wide brine pan over its fire, and heaps of white salt. */
export function saltWorks(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.24;
  const len = 0.5;
  const wallH = 0.28;
  part(g, box(hw * 2, wallH, len), mat('#9c7b55', { map: 'planks' }), 0.1, wallH / 2, 0);
  const roof = new THREE.Group();
  roof.position.x = 0.1;
  gableRoof(roof, hw, len, wallH, 0.24, roofMaterial('shingle', look.season), mat('#9c7b55', { map: 'planks', side: THREE.DoubleSide }), 0.08);
  g.add(roof);
  part(g, box(0.1, 0.26, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0.1, 0.13, -len / 2 - 0.006).name = 'door';
  // The pan on its stone hearth, with the brine gone white at the edges and the fire's glow below.
  part(g, box(0.26, 0.07, 0.3), mat('#8f8a80', { flat: true }), -0.36, 0.035, -0.1);
  part(g, box(0.06, 0.03, 0.02), mat('#e8772e', { rough: 0.5 }), -0.36, 0.025, -0.255);
  part(g, box(0.28, 0.03, 0.32), mat('#4b4f55', { rough: 0.5 }), -0.36, 0.085, -0.1);
  part(g, box(0.24, 0.01, 0.28), mat('#dfe8ea', { rough: 0.3 }), -0.36, 0.103, -0.1);
  for (const [x, z, r] of [[-0.42, 0.18, 0.075], [-0.28, 0.24, 0.055]] as const) {
    part(g, geo(`salt${r}`, () => new THREE.ConeGeometry(r, r * 1.3, 8)), mat('#f2f1ec', { rough: 0.7 }), x, r * 0.65, z);
  }
  part(g, cyl(0.045, 0.04, 0.1, 8), mat('#8a5a30', { map: 'planks' }), -0.08, 0.05, -len / 2 - 0.07);
}

/**
 * The fish pond: a dug pool inside a clay bank with reeds at its edge, iced over in winter. `fill` is how much of the
 * water has been let in.
 */
export function fishPond(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  const pond = new THREE.Group();
  pond.name = 'pond';
  g.add(pond);
  const rx = b.w / 2 - 0.08;
  const rz = b.h / 2 - 0.08;
  const disc = geo('pondDisc', () => new THREE.CircleGeometry(1, 24));
  const flat = (r: number, color: THREE.Material, y: number) => {
    const m = part(pond, disc, color, 0, y, 0, [-Math.PI / 2, 0, 0]);
    m.scale.set(rx * r, rz * r, 1);
    m.castShadow = false;
  };
  flat(1, mat(winter ? '#e4e0da' : '#9c6a3c'), 0.012);
  if (fill < 0.5) return;
  flat(0.82, winter ? mat('#cfe3ee', { rough: 0.25 }) : mat('#3a77a0', { rough: 0.15 }), 0.018);
  const stalk = geo('pondReed', () => new THREE.ConeGeometry(0.012, 1, 4));
  const green = mat(winter ? '#cdb98a' : look.season === 'autumn' ? '#b9a05a' : '#6f9a45', { flat: true });
  // Clumps along the far and side banks; the near bank stays open for the keeper.
  for (let i = 0; i < 36; i++) {
    const a = 0.15 + (Math.floor(i / 6) / 6) * Math.PI * 1.5 + hash2(i, 1, b.id) * 0.3;
    const r = 0.84 + hash2(i, 2, b.id) * 0.08;
    const h = 0.12 + hash2(i, 3, b.id) * 0.12;
    part(pond, stalk, green, Math.cos(a) * rx * r, h / 2, Math.sin(a) * rz * r).scale.y = h;
  }
}
