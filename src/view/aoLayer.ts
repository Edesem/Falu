import * as THREE from 'three';

/**
 * The layer for things the ambient occlusion pass must not draw into its depth and normals: it draws everything
 * solid and unbent, so smoke would be a square, the lake's faded shore a hard edge and swaying plants static.
 * The AO pass's camera leaves this layer out; the view camera and the pointer see it like any other.
 */
export const NO_AO_LAYER = 1;

/** Moves an object (not its children) onto the no-AO layer. */
export function excludeFromAo<T extends THREE.Object3D>(o: T): T {
  o.layers.set(NO_AO_LAYER);
  return o;
}

/** Lets the view camera and the pointer's raycaster see the no-AO layer as well as the default one. */
export function seeAllLayers(camera: THREE.Camera, raycaster: THREE.Raycaster): void {
  camera.layers.enable(NO_AO_LAYER);
  raycaster.layers.enable(NO_AO_LAYER);
}
