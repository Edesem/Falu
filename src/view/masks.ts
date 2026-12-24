import * as THREE from 'three';
import { cone } from './figureParts';
import { geo, mat, part, vertexColoured } from './materials';
import { mergeStatic } from './mergeStatic';
import { HEAD_MIDDLE } from './people';

// Painted wood, red-faced, black goat and sheepskin white.
const FACES = ['#8a5a32', '#b03a2e', '#2b2522', '#ddd5c4'];

/** A carved carnival mask, in front of the face of a head whose middle is at the origin: its colour, and horns on every other one. */
function carveMask(variant: number): THREE.BufferGeometry {
  const g = new THREE.Group();
  const face = part(g, geo('maskFace', () => new THREE.SphereGeometry(0.024, 8, 6)), mat(FACES[variant]), 0, 0, 0.022);
  face.scale.set(1, 1.25, 0.45);
  const eye = geo('maskEye', () => new THREE.SphereGeometry(0.0045, 6, 5));
  // Long goat horns, up, out and forward from the brow, so they stand clear of any hat.
  const length = 0.055;
  for (const side of [-1, 1]) {
    part(g, eye, mat('#1c130d'), side * 0.009, 0.004, 0.0325);
    if (variant % 2 === 0) {
      const along = new THREE.Vector3(side * 0.55, 1, 0.45).normalize();
      const at = new THREE.Vector3(side * 0.012, 0.018, 0.028).addScaledVector(along, length / 2);
      part(g, cone(0.007, length, 5), mat('#e3d8bc'), at.x, at.y, at.z).quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, along);
    }
  }
  mergeStatic(g);
  return (g.children[0] as THREE.Mesh).geometry;
}

/** A mask as one mesh, so each wearer adds one draw call. `variant` picks which; the geometry is shared by all who wear it. */
function buildMask(variant: number): THREE.Mesh {
  const v = variant % FACES.length;
  const mask = new THREE.Mesh(geo(`mask${v}`, () => carveMask(v)), vertexColoured(mat(FACES[v])));
  mask.userData.carnivalMask = true;
  return mask;
}

/** Puts a mask on a villager's face for the carnival, and takes it off after. It turns with the head. */
export function wearCarnivalMask(villager: THREE.Object3D, on: boolean, variant: number): void {
  const head = villager.userData.head as THREE.Object3D | undefined;
  if (!head) return;
  const worn = head.children.find((c) => c.userData.carnivalMask);
  if (worn && !on) head.remove(worn);
  else if (!worn && on) {
    const mask = buildMask(variant);
    mask.position.set(0, HEAD_MIDDLE, 0.003);
    head.add(mask);
  }
}
