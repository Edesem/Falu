import * as THREE from 'three';
import { markOverlay } from './aoLayer';

/** How much larger than the object its halo shell is drawn (a fraction). */
export const OUTLINE_GROW = 0.07;

const material = new THREE.MeshBasicMaterial({
  color: '#ffd35a',
  side: THREE.BackSide,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
  fog: false,
});

/**
 * A golden halo for a selected object: each of its meshes is drawn again a little larger, back faces only, so
 * only a rim shows around the silhouette. Shares the source's geometry and takes its place and size, so the caller
 * only has to keep it where the object stands. Not pickable, so it never steals a click.
 */
export function buildOutline(source: THREE.Object3D): THREE.Group {
  const out = new THREE.Group();
  source.updateWorldMatrix(true, true);
  out.position.copy(source.position);
  out.quaternion.copy(source.quaternion);
  out.scale.copy(source.scale);
  const inverse = new THREE.Matrix4().copy(source.matrixWorld).invert();
  const local = new THREE.Matrix4();
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const shell = new THREE.Mesh(o.geometry, material);
    local.multiplyMatrices(inverse, o.matrixWorld).decompose(shell.position, shell.quaternion, shell.scale);
    shell.scale.multiplyScalar(1 + OUTLINE_GROW);
    shell.raycast = () => {};
    markOverlay(shell);
    out.add(shell);
  });
  return out;
}
