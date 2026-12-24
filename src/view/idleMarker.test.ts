import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { IDLE_MARKER_RADIUS, placeIdleMarker } from './idleMarker';
import { labelHeight, VILLAGER_STYLE } from './nameSprites';

const VIEW = 800;
const HEAD = 0.48;
const CLEAR = 0.57;

/** A camera looking down on the village from `back` away, as the player does. */
function cameraAt(back: number) {
  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.1, 500);
  camera.position.set(0, back * 0.7, back * 0.7);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

/** Pixels down from the top of the view. */
const screenY = (p: THREE.Vector3, camera: THREE.Camera) => ((1 - p.clone().project(camera).y) / 2) * VIEW;

describe('the idle marker', () => {
  const feet = new THREE.Vector3(1, 0, -1);

  it.each([3, 8, 25, 80])('clears the name tag over the villager, %s units away', (back) => {
    const camera = cameraAt(back);
    for (const bob of [-1, 0, 1]) {
      const at = placeIdleMarker(new THREE.Vector3(), feet, camera, { named: true, viewHeight: VIEW, headClear: HEAD, markerClear: CLEAR, bob });
      // The marker's lowest point, against the top of the tag standing on the villager's head.
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const lowest = at.clone().addScaledVector(up, -IDLE_MARKER_RADIUS);
      const tagTop = screenY(new THREE.Vector3(feet.x, feet.y + HEAD, feet.z), camera) - labelHeight(VILLAGER_STYLE);
      expect(screenY(lowest, camera)).toBeLessThan(tagTop);
    }
  });

  it('sits just over the head when there are no name tags', () => {
    const at = placeIdleMarker(new THREE.Vector3(), feet, cameraAt(8), { named: false, viewHeight: VIEW, headClear: HEAD, markerClear: CLEAR, bob: 0 });
    expect(at.toArray()).toEqual([feet.x, feet.y + CLEAR, feet.z]);
  });
});
