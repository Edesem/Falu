import * as THREE from 'three';

/** The one method of `THREE.PMREMGenerator` the bake uses, so tests can stand in for the renderer. */
export interface EnvBaker {
  fromScene(scene: THREE.Scene, sigma?: number): { texture: THREE.Texture };
}

/**
 * Bakes a season's reflection map from a sky texture on a throwaway sphere, then frees the sphere's
 * geometry and material and the sky texture: only the baked map is kept.
 */
export function bakeSkyEnv(pmrem: EnvBaker, sky: THREE.Texture): THREE.Texture {
  const geometry = new THREE.SphereGeometry(10, 32, 16);
  const material = new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const env = pmrem.fromScene(scene, 0.02).texture;
  geometry.dispose();
  material.dispose();
  sky.dispose();
  return env;
}
