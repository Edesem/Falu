import * as THREE from 'three';

/** Below this light intensity nothing is lit, so no shadow is worth drawing. */
export const DARK_INTENSITY = 0.01;
/** A light turn (degrees) since the last redraw that forces one at once, so fast clocks never step. */
export const JUMP_ANGLE = 0.5;
/** A light turn (degrees) since the last redraw that is worth a (rate-capped) redraw. */
export const MIN_ANGLE = 0.05;
/** The shadow map is redrawn at most about this often when only motion asks for it. */
const MAX_RATE = 30;
/** Slack so a 60 Hz display gets 30 redraws a second, not 20. */
const SLACK = 0.004;
const MIN_INTERVAL = 1 / MAX_RATE - SLACK;

export interface ShadowFrame {
  /** Real time in seconds. */
  now: number;
  /** Unit vector towards the light. */
  dir: readonly [number, number, number];
  intensity: number;
  byMoon: boolean;
  /** Changes whenever casters, ground, season or graphics change. */
  staticKey: number | string;
  /** Something that casts a shadow is animating in real time. */
  dynamic: boolean;
}

function angleBetween(a: readonly number[], b: readonly number[]): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  return (Math.atan2(Math.hypot(cx, cy, cz), dot) * 180) / Math.PI;
}

/** Decides each frame whether the shadow map must be redrawn; see docs for the rules. */
export class ShadowSchedule {
  private last: ShadowFrame | null = null;
  /** Set while dark: the map is stale, so the first lit frame redraws. */
  private owed = false;

  decide(f: ShadowFrame): boolean {
    if (f.intensity < DARK_INTENSITY) {
      this.owed = true;
      return false;
    }
    const last = this.last;
    let redraw = false;
    if (!last || this.owed || f.staticKey !== last.staticKey || f.byMoon !== last.byMoon) redraw = true;
    else {
      const turn = angleBetween(f.dir, last.dir);
      if (turn >= JUMP_ANGLE) redraw = true;
      else if ((f.dynamic || turn >= MIN_ANGLE) && f.now - last.now >= MIN_INTERVAL) redraw = true;
    }
    if (redraw) {
      this.owed = false;
      this.last = { ...f, dir: [f.dir[0], f.dir[1], f.dir[2]] };
    }
    return redraw;
  }
}

/** Stops three redrawing the shadow map every frame, and owes it one redraw. */
export function shadowsOnDemand(renderer: THREE.WebGLRenderer): void {
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

/** Whether any visible shadow caster animates its own shape with real time (field crops sway via a custom depth material). */
export function hasSwayingCasters(root: THREE.Object3D): boolean {
  if (!root.visible) return false;
  const mesh = root as THREE.Mesh;
  if (mesh.castShadow && mesh.customDepthMaterial && !mesh.customDepthMaterial.userData.still) return true;
  for (const child of root.children) if (hasSwayingCasters(child)) return true;
  return false;
}
