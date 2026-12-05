import * as THREE from 'three';

/**
 * The layer for things the ambient occlusion pass must not draw into its depth and normals: it draws everything
 * solid, so smoke would be a square and the lake's faded shore a hard edge; points (stars, snow) never occlude.
 * The AO pass's camera leaves this layer out; the view camera and the pointer see it like any other.
 */
export const NO_AO_LAYER = 1;

/**
 * The layer for game overlays (selection ring, placement fill, path ribbon, badges, idle markers), and the smoke
 * and snow that sort with them. The screen effects draw it after the ambient occlusion, so the occlusion never
 * dims the signals the player reads, and the AO's depth pass never sees it.
 */
export const OVERLAY_LAYER = 2;

/** Moves an object (not its children) onto the overlay layer. */
export function markOverlay<T extends THREE.Object3D>(o: T): T {
  o.layers.set(OVERLAY_LAYER);
  return o;
}

/** Moves an object (not its children) onto the no-AO layer. */
export function excludeFromAo<T extends THREE.Object3D>(o: T): T {
  o.layers.set(NO_AO_LAYER);
  return o;
}

/**
 * Lets the view camera and the pointer's raycaster see the no-AO and overlay layers as well as the default one,
 * and puts the lights on every layer: three gathers lights by the camera's layers, so a pass that draws one
 * layer must still find the same lights, or three rebuilds every lit material's state each frame.
 */
export function seeAllLayers(camera: THREE.Camera, raycaster: THREE.Raycaster, lights: THREE.Light[]): void {
  for (const l of [NO_AO_LAYER, OVERLAY_LAYER]) {
    camera.layers.enable(l);
    raycaster.layers.enable(l);
  }
  for (const light of lights) light.layers.enableAll();
}
