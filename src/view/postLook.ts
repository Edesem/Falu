import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { Daylight } from './daylight';
import { LOOKS } from './looks';

type Rgb = [number, number, number];

/** Everything the post-processing passes need for one moment of one season. */
export interface LookParams {
  grade: { highlight: Rgb; shadow: Rgb; saturation: number; contrast: number; vignette: number };
  haze: { density: number; sunGlow: number; rays: number };
  bloom: { strength: number; radius: number; threshold: number };
  ao: { radius: number; thickness: number; intensity: number };
}

/** The amber the highlights lean towards at sunrise and sunset. */
const DUSK_HIGHLIGHT: Rgb = [1.16, 0.96, 0.76];
/** The blue the whole frame leans towards at night. */
const NIGHT_TINT: Rgb = [0.86, 0.92, 1.12];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/**
 * The season's screen look adjusted for the time of day: warmer at dawn and dusk, bluer and greyer
 * by night with no sun glow, and with more bloom at night so lit windows glow.
 */
export function lookParams(season: Season, d: Daylight): LookParams {
  const { grade, haze, bloom, ao } = LOOKS[season];
  const sunUp = d.sun * (1 - d.night);
  return {
    grade: {
      highlight: mixRgb(mixRgb(grade.highlight, DUSK_HIGHLIGHT, d.warmth * 0.8), NIGHT_TINT, d.night),
      shadow: mixRgb(grade.shadow, NIGHT_TINT, d.night),
      saturation: mix(grade.saturation + d.warmth * 0.08, 0.75, d.night),
      contrast: grade.contrast,
      vignette: grade.vignette + d.night * 0.15,
    },
    haze: {
      density: haze.density,
      sunGlow: haze.sunGlow * sunUp * (1 + d.warmth * 0.6),
      rays: haze.rays * sunUp * (1 + d.warmth),
    },
    bloom: {
      strength: bloom.strength * (1 + d.night * 1.5),
      radius: bloom.radius,
      threshold: mix(bloom.threshold, bloom.threshold * 0.6, d.night),
    },
    // The AO multiplies the whole frame, lit windows included, so it eases off at night.
    ao: { ...ao, intensity: ao.intensity * (1 - 0.5 * d.night) },
  };
}

const tmp = new THREE.Vector3();

/**
 * Where the sun sits on screen (0..1 from the bottom left, may run past the edges) and how much the
 * light shafts should show: 1 inside the frame, fading out beyond it, 0 when the sun is behind the camera.
 */
export function sunOnScreen(camera: THREE.Camera, dir: readonly [number, number, number]): { x: number; y: number; weight: number } {
  const facing = tmp.set(...dir).transformDirection(camera.matrixWorldInverse).z;
  if (facing >= 0) return { x: 0.5, y: 0.5, weight: 0 };
  tmp.set(...dir).add(camera.position).project(camera);
  const x = tmp.x * 0.5 + 0.5;
  const y = tmp.y * 0.5 + 0.5;
  const out = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) - 0.5;
  const weight = Math.max(0, Math.min(1, 1 - out / 0.6));
  return { x, y, weight };
}
