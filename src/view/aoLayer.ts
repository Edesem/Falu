import * as THREE from 'three';

/**
 * The layer for game overlays (selection ring, placement fill, path ribbon, badges, idle markers), and the smoke,
 * snow and birds drawn with them. The screen effects draw it after the ambient occlusion, so the occlusion never
 * dims the signals the player reads, and the scene depth the occlusion reads never holds it.
 */
export const OVERLAY_LAYER = 2;

/** Moves an object (not its children) onto the overlay layer. */
export function markOverlay<T extends THREE.Object3D>(o: T): T {
  o.layers.set(OVERLAY_LAYER);
  return o;
}

/**
 * Lets the view camera and the pointer's raycaster see the overlay layer as well as the default one,
 * and puts the lights on every layer: three gathers lights by the camera's layers, so a pass that draws one
 * layer must still find the same lights, or three rebuilds every lit material's state each frame.
 */
export function seeAllLayers(camera: THREE.Camera, raycaster: THREE.Raycaster, lights: THREE.Light[]): void {
  camera.layers.enable(OVERLAY_LAYER);
  raycaster.layers.enable(OVERLAY_LAYER);
  for (const light of lights) light.layers.enableAll();
}
