import type * as THREE from 'three';

/**
 * Freezes the local matrices of an object and everything under it, for things that never move on their own.
 * three.js rebuilds every node's local matrix (a compose of position, rotation and scale) each frame unless
 * `matrixAutoUpdate` is off, which is the dominant per-frame cost of a big, static scene.
 *
 * Only `matrixAutoUpdate` is switched off. `matrixWorldAutoUpdate` stays on: with it off, a parent that moves, or
 * an object that is added to a parent later, would no longer reach the world matrix, and every mover would have
 * to maintain world matrices by hand. World matrices are still recomputed only when `matrixWorldNeedsUpdate` is
 * set or a parent forces it, so a frozen subtree costs almost nothing per frame.
 *
 * Moving a frozen object (position, rotation or scale) needs `refreeze` afterwards.
 */
export function freeze<T extends THREE.Object3D>(obj: T): T {
  obj.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  obj.updateMatrixWorld(true);
  // Whatever this object is added to later is not known yet: have the next scene update recompute its world matrix.
  obj.matrixWorldNeedsUpdate = true;
  return obj;
}

/** Brings a frozen object's matrices up to date after it was moved. Does nothing to an object that is not frozen. */
export function refreeze(obj: THREE.Object3D): void {
  if (obj.matrixAutoUpdate) return;
  obj.updateMatrix();
  obj.updateMatrixWorld(true);
  // The object may not have its parent yet (seat() runs before it is added): keep the next scene update recomputing it.
  obj.matrixWorldNeedsUpdate = true;
}
