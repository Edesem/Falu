import * as THREE from 'three';

/**
 * The moon's disc. It writes no depth, like the stars, so the final pass's haze reads it as open sky and
 * leaves it bright instead of fading it into the distance fog, and the ambient occlusion (which reads
 * the scene's depth) ignores it.
 */
export function makeMoon(): THREE.Mesh {
  return new THREE.Mesh(new THREE.CircleGeometry(4, 24), new THREE.MeshBasicMaterial({ color: '#f6f1dc', fog: false, transparent: true, depthWrite: false }));
}
