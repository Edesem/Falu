import { distanceToPolygon } from '../sim/geom';
import type { Season } from '../sim/calendar';
import { fbm, hash2 } from './noise';
import { LOOKS } from './looks';

export type RGB = [number, number, number];

/** A '#rrggbb' colour as sRGB components in 0..1. */
export function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The meadow's colour at a world point (sRGB 0..1). Patches of lush and dry grass at
 * several scales, so neither the painted map nor the hills look like flat squares.
 */
export function meadowColor(x: number, z: number, season: Season): RGB {
  const look = LOOKS[season];
  const big = fbm(x * 0.09, z * 0.09, 3, 51);
  const mid = fbm(x * 0.45, z * 0.45, 3, 52);
  const dry = fbm(x * 0.22 + 7, z * 0.22, 2, 53);
  let c = mix(rgb(look.meadow), rgb(look.meadowDark), clamp01((big - 0.35) * 1.8) * 0.75);
  c = mix(c, rgb(look.meadowDry), clamp01((dry - 0.55) * 3) * 0.5);
  const shade = 0.93 + (mid - 0.5) * 0.18;
  return [clamp01(c[0] * shade), clamp01(c[1] * shade), clamp01(c[2] * shade)];
}

/**
 * The colour of the land around the map at height y. It starts as exactly the meadow at the
 * map's edge and fades into wooded hills and strip fields further out, so there is no seam.
 */
export function hillColor(x: number, z: number, y: number, season: Season, width: number, height: number): RGB {
  const dx = Math.max(0, -x, x - width);
  const dz = Math.max(0, -z, z - height);
  const dist = Math.hypot(dx, dz);
  const meadow = meadowColor(x, z, season);
  if (dist <= 0) return meadow;
  const look = LOOKS[season];
  const winter = season === 'winter';
  let c = mix(meadow, rgb(look.hills), clamp01(y / 6) * 0.5);
  const f = fbm(x * 0.08, z * 0.08, 3, 4);
  if (y > 0.6 && (f > 0.55 || x < 0)) c = mix(c, rgb(winter ? '#d8e0e6' : '#4a6534'), 0.6);
  else if (y > 0.8 && fbm(x * 0.05, z * 0.05, 2, 31) > 0.45) {
    // Rotated bands a few units wide, each its own crop.
    const a = Math.floor(x * 0.05) + Math.floor(z * 0.05) * 7;
    const u = x * Math.cos(a) + z * Math.sin(a);
    const band = Math.floor(u / 2.2);
    const strips = look.strips;
    c = mix(c, rgb(strips[Math.floor(hash2(band, a, 2) * strips.length)]), 0.7);
  }
  const shade = 0.94 + (fbm(x * 0.3, z * 0.3, 2, 8) - 0.5) * 0.16;
  const far: RGB = [clamp01(c[0] * shade), clamp01(c[1] * shade), clamp01(c[2] * shade)];
  // Ease from the meadow over the first few units beyond the edge.
  const t = clamp01(dist / 6);
  return mix(meadow, far, t * t * (3 - 2 * t));
}

/** How much of a region's ground a point is, 0..1: 1 well inside the polygon, 0 outside, falling smoothly across its edge. */
export function regionWeight(poly: readonly [number, number][], x: number, y: number, soft = 0.3): number {
  return weightAtDistance(distanceToPolygon([x, y], poly), soft);
}

/** `regionWeight` from a signed distance to the polygon (negative inside). */
export function weightAtDistance(d: number, soft = 0.3): number {
  const t = clamp01(0.5 - d / soft);
  return t * t * (3 - 2 * t);
}
