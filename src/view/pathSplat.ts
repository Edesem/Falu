/** Pure typed-array math for splatting path distance fields into ground texture buffers. */

export type Point = [number, number];

/** Pixel rectangle: x0/y0 inclusive, x1/y1 exclusive. */
export interface PixelRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface SplatInput {
  polylines: Point[][];
  /** Half the path width, in world units. */
  halfWidth: number;
  /** Each polyline's own half width, where it is not `halfWidth`. */
  halfWidths?: number[];
  /** Half the width of the soft edge band, in world units. */
  soft: number;
  /** Pixels per world unit (groundWeights.ts WEIGHT_PX). */
  px: number;
  /** Region of the buffers that may be written, in pixel coordinates. */
  rect: PixelRect;
  /** Buffer dimensions in pixels (row-major, index = y * width + x). */
  width: number;
  height: number;
}

export interface SplatBuffers {
  /** Minimum distance to any path, world units; Infinity where untouched. */
  dist: Float32Array;
  /** Arc length (world units, from the start of its polyline) at the nearest point. */
  along: Float32Array;
}

const smoothstep = (a: number, b: number, x: number): number => {
  if (b <= a) return x < a ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Path coverage 0..1 for a distance from the centreline. `noise` (0..1, 0.5 neutral)
 * moves the edge by up to half the soft band so the border looks broken, not ruled.
 */
export function coverage(d: number, halfWidth: number, soft: number, noise = 0.5): number {
  return 1 - smoothstep(halfWidth - soft, halfWidth + soft, d + (noise - 0.5) * soft);
}

/**
 * Splats every polyline segment into `out`, visiting only pixels inside the segment's
 * bounding box grown by halfWidth + soft (clipped to rect and buffers). Pixel (ix, iy)
 * samples world point (ix / px, iy / px), matching groundWeights.ts. Keeps the per-pixel minimum
 * distance and the arc-length parameter at the nearest point. A wider or narrower line has the difference taken off its distances,
 * so `coverage` at `halfWidth` gives every line its own width.
 */
export function splatPaths(input: SplatInput, out: SplatBuffers): void {
  const { polylines, halfWidth, halfWidths, soft, px, rect, width, height } = input;
  const cx0 = Math.max(0, rect.x0);
  const cy0 = Math.max(0, rect.y0);
  const cx1 = Math.min(width, rect.x1);
  const cy1 = Math.min(height, rect.y1);
  const { dist, along } = out;

  for (const [n, line] of polylines.entries()) {
    const extra = (halfWidths?.[n] ?? halfWidth) - halfWidth;
    const reach = halfWidth + extra + soft;
    let base = 0;
    for (let s = 0; s < Math.max(1, line.length - 1); s++) {
      if (line.length === 0) break;
      const [ax, ay] = line[s];
      const [bx, by] = line[Math.min(s + 1, line.length - 1)];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const len = Math.sqrt(len2);
      const x0 = Math.max(cx0, Math.floor((Math.min(ax, bx) - reach) * px));
      const x1 = Math.min(cx1 - 1, Math.ceil((Math.max(ax, bx) + reach) * px));
      const y0 = Math.max(cy0, Math.floor((Math.min(ay, by) - reach) * px));
      const y1 = Math.min(cy1 - 1, Math.ceil((Math.max(ay, by) + reach) * px));
      for (let iy = y0; iy <= y1; iy++) {
        const wy = iy / px;
        for (let ix = x0; ix <= x1; ix++) {
          const wx = ix / px;
          const t = len2 > 0 ? Math.min(1, Math.max(0, ((wx - ax) * dx + (wy - ay) * dy) / len2)) : 0;
          const ex = wx - (ax + dx * t);
          const ey = wy - (ay + dy * t);
          const d = Math.sqrt(ex * ex + ey * ey) - extra;
          const i = iy * width + ix;
          if (d < dist[i]) {
            dist[i] = d;
            along[i] = base + t * len;
          }
        }
      }
      base += len;
    }
  }
}
