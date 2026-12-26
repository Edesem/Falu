import * as THREE from 'three';
import { isShared } from './materials';

/** Marks the shapes made for this one house, and not merged into bigger ones, as its own to free. */
export function ownShapes<T extends THREE.Object3D>(root: T): T {
  root.traverse((c) => {
    if (c instanceof THREE.Mesh && c.name.startsWith('house-') && !isShared(c.geometry)) c.userData.ownGeometry = true;
  });
  return root;
}

/** Frees what a model owns for itself; shapes and materials shared between models are kept. */
export function disposeInstances(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.InstancedMesh) c.dispose();
    else if (c instanceof THREE.Mesh && c.userData.ownGeometry) c.geometry.dispose();
  });
}
