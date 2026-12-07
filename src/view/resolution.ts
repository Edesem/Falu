import type { ResolutionMode } from './graphics';

/** Sharpest render scale: full resolution on screens up to 2x. */
export const MAX_PIXEL_RATIO = 2;
/** Default ceiling with lighting effects on, where each pixel costs several passes. */
export const EFFECTS_PIXEL_RATIO_CAP = 1.5;
/** Standard resolution: the lowest the adaptive scale goes. */
export const MIN_PIXEL_RATIO = 1;

const STEP = 0.25;
const WINDOW_MS = 1000;
const HITCH_MS = 250;
const SLOW_MS = 33;
const FAST_MS = 20;
const SLOW_WINDOWS = 2;
const FAST_WINDOWS = 3;
const COOLDOWN_WINDOWS = 2;

/** The highest render pixel ratio the settings allow on a screen with this device pixel ratio. */
export function pixelRatioCap(devicePixelRatio: number, settings: { effects: boolean; resolution: ResolutionMode }): number {
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (settings.resolution === 'fast') return Math.min(device, MIN_PIXEL_RATIO);
  if (settings.resolution === 'sharp') return Math.min(device, MAX_PIXEL_RATIO);
  return Math.min(device, settings.effects ? EFFECTS_PIXEL_RATIO_CAP : MAX_PIXEL_RATIO);
}

/**
 * Lowers the render pixel ratio when frames run slow and raises it again when they run fast, in
 * steps, over windows of about a second. A band between the two thresholds and a cooldown after
 * every change keep it from flipping back and forth.
 */
export class AdaptiveResolution {
  private cap: number;
  private current: number;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;
  private cooldown = 0;

  constructor({ cap }: { cap: number }) {
    this.cap = cap;
    this.current = cap;
  }

  get ratio(): number {
    return this.current;
  }

  setCap(cap: number): void {
    this.cap = cap;
    this.current = cap;
    this.elapsed = 0;
    this.frames = 0;
    this.slow = 0;
    this.fast = 0;
    this.cooldown = 0;
  }

  /** Call once per animation frame with the real time since the last one; returns the new ratio when it changed. */
  frame(frameMs: number): number | null {
    if (!(frameMs > 0) || frameMs > HITCH_MS) return null;
    this.elapsed += frameMs;
    this.frames++;
    if (this.elapsed < WINDOW_MS) return null;
    const average = this.elapsed / this.frames;
    this.elapsed = 0;
    this.frames = 0;
    if (this.cooldown > 0) {
      this.cooldown--;
      return null;
    }
    if (average > SLOW_MS) {
      this.slow++;
      this.fast = 0;
    } else if (average < FAST_MS) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = 0;
      this.fast = 0;
    }
    const floor = Math.min(MIN_PIXEL_RATIO, this.cap);
    let next = this.current;
    if (this.slow >= SLOW_WINDOWS) next = Math.max(floor, this.current - STEP);
    else if (this.fast >= FAST_WINDOWS) next = Math.min(this.cap, this.current + STEP);
    if (next === this.current) return null;
    this.current = next;
    this.slow = 0;
    this.fast = 0;
    this.cooldown = COOLDOWN_WINDOWS;
    return next;
  }
}
