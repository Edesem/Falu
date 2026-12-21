import type { ResolutionMode } from './graphics';

/** Sharpest render scale: full resolution on screens up to 2x. */
export const MAX_PIXEL_RATIO = 2;
/** Default ceiling with lighting effects on, where each pixel costs several passes. */
export const EFFECTS_PIXEL_RATIO_CAP = 1.5;
/** Standard resolution: the lowest the adaptive scale goes. */
export const MIN_PIXEL_RATIO = 1;
/** In the pixel look one art pixel is this many CSS pixels, the same size as in the menus. */
export const PIXEL_LOOK_SIZE = 3;

interface RenderChoice {
  effects: boolean;
  resolution: ResolutionMode;
  pixelLook?: boolean;
}

const STEP = 0.25;
const WINDOW_MS = 1000;
/** Frames longer than this are a gap (hidden tab, resume), not load, and are discarded. */
const GAP_MS = 1000;
/** Average frame time above which a window is slow: a bit above a 30 Hz frame so a 30 fps refresh cap isn't mistaken for load. */
export const SLOW_FRAME_MS = 36;
const FAST_MS = 20;
const SLOW_WINDOWS = 2;
const FAST_WINDOWS = 3;
/** After a raised ratio fails again, the fast windows needed before the next raise grow by this factor, up to the max. */
const BACKOFF_FACTOR = 4;
const MAX_FAST_WINDOWS = 48;
/** Windows without slowness after which a raise counts as having held, so its backoff is forgotten. */
const CALM_WINDOWS = 30;
const COOLDOWN_WINDOWS = 2;

/** The highest render pixel ratio the settings allow on a screen with this device pixel ratio. */
export function pixelRatioCap(devicePixelRatio: number, settings: RenderChoice): number {
  // The pixel look draws a small buffer that the browser blows up with hard edges (canvasRendering).
  if (settings.pixelLook) return 1 / PIXEL_LOOK_SIZE;
  const device = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (settings.resolution === 'fast') return Math.min(device, MIN_PIXEL_RATIO);
  if (settings.resolution === 'sharp') return Math.min(device, MAX_PIXEL_RATIO);
  return Math.min(device, settings.effects ? EFFECTS_PIXEL_RATIO_CAP : MAX_PIXEL_RATIO);
}

/**
 * The pixel ratio the grass sizes and thins its blades by. In adaptive mode it is the screen's density, so a lower render
 * scale does not thin the meadow (a cheaper frame would then raise the scale again). With a fixed scale there is no such
 * loop, and the blades must be sized by the pixels actually drawn: sized for a sharper screen than the buffer, distant
 * blades come out thinner than a pixel and shimmer like film grain.
 */
export function grassPixelRatio(deviceRatio: number, renderRatio: number, settings: RenderChoice): number {
  return isAdaptiveMode(settings) ? deviceRatio : renderRatio;
}

/** Whether the render scale follows the frame rate: only Auto with the effects on, and never in the pixel look, whose pixel size is fixed. */
export function isAdaptiveMode(settings: RenderChoice): boolean {
  return settings.effects && settings.resolution === 'auto' && !settings.pixelLook;
}

/** The canvas's CSS image-rendering: hard square pixels in the pixel look, the browser's smooth scaling otherwise. */
export function canvasRendering(settings: RenderChoice): 'pixelated' | 'auto' {
  return settings.pixelLook ? 'pixelated' : 'auto';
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
  private fastNeeded = FAST_WINDOWS;
  private lastWasUp = false;
  private calm = 0;

  constructor({ cap }: { cap: number }) {
    this.cap = cap;
    this.current = cap;
  }

  get ratio(): number {
    return this.current;
  }

  /** A new ceiling restarts at that ceiling with no history; the same ceiling changes nothing. */
  setCap(cap: number): void {
    if (cap === this.cap) return;
    this.cap = cap;
    this.restore();
  }

  /** Back to the cap with no history, e.g. when the mode stops being adaptive. */
  restore(): void {
    this.current = this.cap;
    this.reset();
    this.cooldown = 0;
    this.fastNeeded = FAST_WINDOWS;
    this.lastWasUp = false;
    this.calm = 0;
  }

  /** Forgets the current partial window and streaks (after the tab was hidden), keeping the ratio. */
  reset(): void {
    this.elapsed = 0;
    this.frames = 0;
    this.slow = 0;
    this.fast = 0;
  }

  /** Call once per animation frame with the real time since the last one; returns the new ratio when it changed. */
  frame(frameMs: number): number | null {
    if (!(frameMs > 0) || frameMs > GAP_MS) return null;
    this.elapsed += frameMs;
    this.frames++;
    if (this.elapsed < WINDOW_MS) return null;
    const average = this.elapsed / this.frames;
    this.elapsed = 0;
    this.frames = 0;
    if (average > SLOW_FRAME_MS) this.calm = 0;
    else if (++this.calm >= CALM_WINDOWS && this.lastWasUp) {
      this.lastWasUp = false;
      this.fastNeeded = FAST_WINDOWS;
    }
    if (this.cooldown > 0) {
      this.cooldown--;
      return null;
    }
    if (average > SLOW_FRAME_MS) {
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
    else if (this.fast >= this.fastNeeded) next = Math.min(this.cap, this.current + STEP);
    if (next === this.current) return null;
    const up = next > this.current;
    // A raise that fails again must wait much longer before the next try.
    if (!up && this.lastWasUp) this.fastNeeded = Math.min(MAX_FAST_WINDOWS, this.fastNeeded * BACKOFF_FACTOR);
    this.lastWasUp = up;
    this.calm = 0;
    this.current = next;
    this.slow = 0;
    this.fast = 0;
    this.cooldown = COOLDOWN_WINDOWS;
    return next;
  }
}
