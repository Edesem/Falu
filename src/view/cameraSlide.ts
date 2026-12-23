type Ground = { x: number; z: number };

/** How long the camera takes to get to a place it slides to. */
export const SLIDE_SECONDS = 0.6;

/** Carries the point the camera looks at from one place to another over a few frames. */
export class CameraSlide {
  private way: { from: Ground; to: Ground; t: number } | null = null;

  start(from: Ground, to: Ground): void {
    this.way = { from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, t: 0 };
  }

  cancel(): void {
    this.way = null;
  }

  /** Where to look after `dt` seconds more, or null when there is no slide on. */
  step(dt: number): Ground | null {
    const way = this.way;
    if (!way) return null;
    way.t += dt / SLIDE_SECONDS;
    if (way.t >= 1) {
      this.way = null;
      return way.to;
    }
    const e = way.t * way.t * (3 - 2 * way.t);
    return { x: way.from.x + (way.to.x - way.from.x) * e, z: way.from.z + (way.to.z - way.from.z) * e };
  }
}
