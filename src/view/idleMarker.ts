import * as THREE from 'three';
import { labelHeight, VILLAGER_STYLE } from './nameSprites';

/** The idle marker's size, in world units. */
export const IDLE_MARKER_RADIUS = 0.07;
/** How far the marker bobs each way. */
const BOB = 0.03;
/** Screen pixels left between a name tag and the marker over it. */
const GAP = 3;

const up = new THREE.Vector3();
const view = new THREE.Vector3();

export interface MarkerSpot {
  /** Whether villagers carry name tags, which stand on `headClear` and keep one size on screen. */
  named: boolean;
  /** The view's height in CSS pixels. */
  viewHeight: number;
  /** How far above the feet a name tag stands. */
  headClear: number;
  /** How far above the feet the marker floats when there is no tag. */
  markerClear: number;
  /** -1 to 1: where the marker is in its bobbing. */
  bob: number;
}

/**
 * Puts the marker over an idle villager into `out`. Name tags are drawn over the whole picture at a fixed size in
 * pixels, so with them on the marker goes up the screen past the tag, however near or far the camera is.
 */
export function placeIdleMarker(out: THREE.Vector3, feet: THREE.Vector3, camera: THREE.PerspectiveCamera, spot: MarkerSpot): THREE.Vector3 {
  if (!spot.named) return out.copy(feet).setY(feet.y + spot.markerClear + spot.bob * BOB);
  out.copy(feet).setY(feet.y + spot.headClear);
  const depth = -view.copy(out).applyMatrix4(camera.matrixWorldInverse).z;
  const unitsPerPixel = (2 * depth) / (camera.projectionMatrix.elements[5] * Math.max(1, spot.viewHeight));
  up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const lift = (labelHeight(VILLAGER_STYLE) + GAP) * unitsPerPixel + IDLE_MARKER_RADIUS + BOB * (1 + spot.bob);
  return out.addScaledVector(up, lift);
}
