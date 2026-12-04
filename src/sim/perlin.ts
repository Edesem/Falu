import { createRng } from './rng';

/** A 2D noise field: smooth, deterministic, roughly in [-1, 1]. */
export type Noise2 = (x: number, y: number) => number;

const GRADIENTS: [number, number][] = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Classic 2D Perlin gradient noise, with the permutation shuffled from `seed`.
 * Zero on the integer lattice, smooth in between, and within [-1, 1].
 */
export function createPerlin(seed: number): Noise2 {
  const rng = createRng(seed ^ 0x2c1b3c6d);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const p = new Uint8Array(512);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const dot = (h: number, x: number, y: number) => {
    const g = GRADIENTS[h & 7];
    return g[0] * x + g[1] * y;
  };
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const u = fade(xf);
    const v = fade(yf);
    const a = dot(p[p[X] + Y], xf, yf);
    const b = dot(p[p[X + 1] + Y], xf - 1, yf);
    const c = dot(p[p[X] + Y + 1], xf, yf - 1);
    const d = dot(p[p[X + 1] + Y + 1], xf - 1, yf - 1);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    // Unit gradients keep the raw value within ±√2/2; scale it out to ±1.
    return Math.max(-1, Math.min(1, (top + (bottom - top) * v) * Math.SQRT2));
  };
}

/** Several octaves of `noise`, each twice as fine and half as strong; within [-1, 1]. */
export function fractalNoise(noise: Noise2, x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    // Offset each octave so the lattice zeros do not line up.
    sum += noise(x * freq + i * 17.3, y * freq + i * 31.7) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
