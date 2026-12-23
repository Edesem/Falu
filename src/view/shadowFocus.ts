import type * as THREE from 'three';

/** Half the width and depth (world units) of the box the sun's shadow map covers around its focus, at scale 1. */
export const SHADOW_HALF_WIDTH = 30;
export const SHADOW_HALF_HEIGHT = 26;
/** The camera target may drift this far (world units) from the focus before the focus follows. */
const FOLLOW_DISTANCE = 4;
/** The box grows at most this much when zoomed out or tilted: beyond it the shadow texels get too coarse. */
export const SHADOW_MAX_SCALE = 2;
const SCALE_STEP = 0.25;
/** The box only shrinks once the view is this far inside the smaller step, so a zoom hovering at a step does not flip it. */
const SHRINK_MARGIN = 0.1;
/** How far the light stands from the focus, and how deep its box reaches, at scale 1. */
const LIGHT_DISTANCE = 30;
const LIGHT_DEPTH = 80;
const NORMAL_BIAS = 0.02;

/**
 * Where the sun's shadow box is centred. A box fixed on the map centre leaves shadows missing wherever the
 * camera looks beyond it (they vanish along an invisible edge, worst at noon when the light is overhead),
 * so the box follows the camera target. It moves in whole-unit steps and only after the target drifts a
 * few units, so the shadow map is redrawn rarely and never shimmers while the camera sits still.
 * The box also grows in coarse steps when the camera sees further than it covers: see `zoom`.
 */
export class ShadowFocus {
  x: number;
  z: number;
  /** How many times its smallest size the box is now. */
  scale = 1;

  constructor(x: number, z: number) {
    this.x = x;
    this.z = z;
  }

  /** Moves the focus after the camera target; true when it moved (the shadow map is then stale). */
  follow(targetX: number, targetZ: number): boolean {
    if (Math.hypot(targetX - this.x, targetZ - this.z) < FOLLOW_DISTANCE) return false;
    this.x = Math.round(targetX);
    this.z = Math.round(targetZ);
    return true;
  }

  /**
   * Sizes the box for a camera `distance` from its target, tilted `polar` radians from straight down; true when the
   * size changed. A tilted camera sees further past its target, so it counts as further away (at most twice).
   */
  zoom(distance: number, polar: number): boolean {
    const reach = distance / Math.max(0.5, Math.cos(polar));
    const step = (raw: number) => Math.min(SHADOW_MAX_SCALE, Math.max(1, Math.ceil(raw / SCALE_STEP) * SCALE_STEP));
    const raw = reach / SHADOW_HALF_WIDTH;
    const scale = step(raw) > this.scale ? step(raw) : Math.min(this.scale, step(raw + SHRINK_MARGIN));
    if (scale === this.scale) return false;
    this.scale = scale;
    return true;
  }
}

/** Puts the light over the focus, towards `dir` (a unit vector), with its shadow box sized to the focus's scale. */
export function placeShadowLight(light: THREE.DirectionalLight, focus: ShadowFocus, dir: THREE.Vector3): void {
  const k = focus.scale;
  light.target.position.set(focus.x, 0, focus.z);
  light.position.copy(light.target.position).addScaledVector(dir, LIGHT_DISTANCE * k);
  const camera = light.shadow.camera;
  Object.assign(camera, { left: -SHADOW_HALF_WIDTH * k, right: SHADOW_HALF_WIDTH * k, top: SHADOW_HALF_HEIGHT * k, bottom: -SHADOW_HALF_HEIGHT * k, near: 1, far: LIGHT_DEPTH * k });
  camera.updateProjectionMatrix();
  light.shadow.normalBias = NORMAL_BIAS * k;
}
