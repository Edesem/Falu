/** Where the player listens from: the point on the ground the camera looks at, and how far away it is. */
export interface Listener {
  x: number;
  y: number;
  /** From the camera to the point it looks at, in world units. */
  distance: number;
  /** The direction on the ground that points right on the screen, one unit long. */
  right: readonly [number, number];
}

/** How a sound in the village reaches the player. */
export interface Heard {
  /** 0 (nothing) to 1 (close by). */
  gain: number;
  /** -1 (left) to 1 (right). */
  pan: number;
}

/** Work is at its loudest with the camera this close or closer, and out of hearing from this far. */
const CLOSE = 6;
const TOO_HIGH = 28;
/** The ground within hearing, for each unit of the camera's distance: a little more than fits on the screen to either side. */
const REACH = 0.8;
const MIN_REACH = 4;
/** Sounds never sit wholly in one ear. */
const WIDEST_PAN = 0.7;
/** Quieter than this is not worth playing. */
const FAINT = 0.02;

/** 1 up to `from`, easing down to 0 at `to`. */
function fade(v: number, from: number, to: number): number {
  const k = Math.min(1, Math.max(0, (to - v) / (to - from)));
  return k * k * (3 - 2 * k);
}

/** How a sound at a point on the ground is heard, or null when it is out of hearing. */
export function heardFrom(listener: Listener, x: number, y: number): Heard | null {
  const dx = x - listener.x, dy = y - listener.y;
  const reach = Math.max(MIN_REACH, listener.distance * REACH);
  const gain = fade(listener.distance, CLOSE, TOO_HIGH) * fade(Math.hypot(dx, dy), 0, reach);
  if (gain < FAINT) return null;
  const side = (dx * listener.right[0] + dy * listener.right[1]) / reach;
  return { gain, pan: side * WIDEST_PAN };
}
