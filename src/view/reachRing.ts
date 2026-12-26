import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import { markOverlay } from './aoLayer';

const AROUND = 96;
/** How wide the bright rim of the circle is. */
const RIM = 0.15;
/** How far above the ground it lies, so the two do not flicker. */
const LIFT = 0.06;

/** A flat band between two shares of the radius, cut into enough rows to follow the lie of the land. */
function band(rows: number, opacity: number, depthTest: boolean): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((rows + 1) * (AROUND + 1) * 3), 3));
  const index: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let a = 0; a < AROUND; a++) {
      const i = r * (AROUND + 1) + a;
      const j = i + AROUND + 1;
      index.push(i, i + 1, j, i + 1, j + 1, j);
    }
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity, depthWrite: false, depthTest, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function lay(mesh: THREE.Mesh, map: GameMap, at: { x: number; y: number }, from: number, to: number): void {
  const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const rows = position.count / (AROUND + 1) - 1;
  for (let r = 0; r <= rows; r++) {
    const d = from + ((to - from) * r) / rows;
    for (let a = 0; a <= AROUND; a++) {
      const turn = (a / AROUND) * Math.PI * 2;
      const x = at.x + Math.cos(turn) * d;
      const z = at.y + Math.sin(turn) * d;
      position.setXYZ(r * (AROUND + 1) + a, x, terrainHeight(map, x, z) + LIFT, z);
    }
  }
  position.needsUpdate = true;
}

/** The circle on the ground showing what a building will work, shown while it is being placed. */
export function createReachRing() {
  // Rows enough for the widest circle, the woodcutters', to follow the hills.
  const fill = band(16, 0.14, true);
  // The rim shows through trees and rocks, so the whole circle can be read.
  const rim = band(1, 0.85, false);
  const group = new THREE.Group();
  group.add(fill, rim);
  group.traverse((o) => markOverlay(o));
  group.visible = false;
  return {
    group,
    show(map: GameMap, at: { x: number; y: number }, radius: number): void {
      lay(fill, map, at, 0, radius);
      lay(rim, map, at, radius - RIM, radius);
      group.visible = true;
    },
    hide(): void {
      group.visible = false;
    },
  };
}
