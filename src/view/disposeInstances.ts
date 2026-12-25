import * as THREE from 'three';

/** Frees what a model owns for itself; shapes and materials shared between models are kept. */
export function disposeInstances(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.InstancedMesh) c.dispose();
    else if (c instanceof THREE.Mesh && c.userData.ownGeometry) c.geometry.dispose();
  });
}
