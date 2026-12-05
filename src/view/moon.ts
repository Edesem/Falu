import * as THREE from 'three';
import { excludeFromAo } from './aoLayer';

/**
 * The moon's disc. It writes no depth, like the stars, so the haze pass reads it as open sky and
 * leaves it bright instead of fading it into the distance fog.
 */
export function makeMoon(): THREE.Mesh {
  return excludeFromAo(
    new THREE.Mesh(new THREE.CircleGeometry(4, 24), new THREE.MeshBasicMaterial({ color: '#f6f1dc', fog: false, transparent: true, depthWrite: false })),
  );
}
