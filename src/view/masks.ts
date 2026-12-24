import * as THREE from 'three';
import { markShared } from './materials';
import { HEAD_MIDDLE } from './people';

/** The masks' parts, shared by every wearer, so none is ever disposed of (a material's shader would go with it). */
const PARTS = {
  face: markShared(new THREE.SphereGeometry(0.024, 8, 6)),
  eye: markShared(new THREE.SphereGeometry(0.0045, 6, 5)),
  horn: markShared(new THREE.ConeGeometry(0.006, 0.026, 5)),
  dark: markShared(new THREE.MeshStandardMaterial({ color: '#1c130d', roughness: 0.9 })),
  horns: markShared(new THREE.MeshStandardMaterial({ color: '#e3d8bc', roughness: 0.8 })),
  // Painted wood, red-faced, black goat and sheepskin white.
  faces: ['#8a5a32', '#b03a2e', '#2b2522', '#ddd5c4'].map((color) => markShared(new THREE.MeshStandardMaterial({ color, roughness: 0.85 }))),
};

/** A carved carnival mask, in front of the face of a head whose middle is at the origin. `variant` picks its colour and horns. */
function buildMask(variant: number): THREE.Group {
  const g = new THREE.Group();
  g.userData.carnivalMask = true;
  const face = new THREE.Mesh(PARTS.face, PARTS.faces[variant % PARTS.faces.length]);
  face.scale.set(1, 1.25, 0.45);
  face.position.z = 0.022;
  g.add(face);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(PARTS.eye, PARTS.dark);
    eye.position.set(side * 0.009, 0.004, 0.0325);
    g.add(eye);
    if (variant % 2 === 0) {
      const horn = new THREE.Mesh(PARTS.horn, PARTS.horns);
      horn.position.set(side * 0.017, 0.033, 0.018);
      horn.rotation.z = -side * 0.45;
      g.add(horn);
    }
  }
  return g;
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
