/** Half the width and depth (world units) of the box the sun's shadow map covers around its focus. */
export const SHADOW_HALF_WIDTH = 30;
export const SHADOW_HALF_HEIGHT = 26;
/** The camera target may drift this far (world units) from the focus before the focus follows. */
const FOLLOW_DISTANCE = 4;

/**
 * Where the sun's shadow box is centred. A box fixed on the map centre leaves shadows missing wherever the
 * camera looks beyond it (they vanish along an invisible edge, worst at noon when the light is overhead),
 * so the box follows the camera target. It moves in whole-unit steps and only after the target drifts a
 * few units, so the shadow map is redrawn rarely and never shimmers while the camera sits still.
 */
export class ShadowFocus {
  x: number;
  z: number;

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
}
