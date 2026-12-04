/** Pure geometry for the path-tool preview ribbon (no three.js dependency). */

export interface RibbonGeometry {
  /** x, y (height + lift), z (sim y) per vertex. */
  positions: Float32Array;
  /** u across the ribbon (0..1), v along it in world units. */
  uvs: Float32Array;
  /** 0 on the soft outer edge, 1 on the solid inner edge. */
  alpha: Float32Array;
  /** 0 for valid samples, 1 from `invalidFromIndex` onwards. */
  colorMix: Float32Array;
  indices: Uint32Array;
}

/** Vertices emitted per sample: outer-left, inner-left, inner-right, outer-right. */
const VERTS_PER_SAMPLE = 4;

function empty(): RibbonGeometry {
  return {
    positions: new Float32Array(0),
    uvs: new Float32Array(0),
    alpha: new Float32Array(0),
    colorMix: new Float32Array(0),
    indices: new Uint32Array(0),
  };
}

/**
 * Left-hand unit normal of each segment, in sim (x, y) space. Zero-length
 * segments reuse the previous normal (or the next one at the start).
 */
function segmentNormals(samples: [number, number][]): [number, number][] {
  const normals: [number, number][] = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const dx = samples[i + 1][0] - samples[i][0];
    const dy = samples[i + 1][1] - samples[i][1];
    const len = Math.hypot(dx, dy);
    normals.push(len > 1e-9 ? [-dy / len, dx / len] : [NaN, NaN]);
  }
  for (let i = 0; i < normals.length; i++) {
    if (Number.isNaN(normals[i][0])) normals[i] = i > 0 ? normals[i - 1] : [0, 1];
  }
  // Leading degenerate segments may have copied a fallback; prefer a real one.
  for (let i = normals.length - 2; i >= 0; i--) {
    const dx = samples[i + 1][0] - samples[i][0];
    const dy = samples[i + 1][1] - samples[i][1];
    if (Math.hypot(dx, dy) <= 1e-9) normals[i] = normals[i + 1];
  }
  return normals;
}

/**
 * Builds a flat ribbon along `samples` (sim x, y). Each sample yields four
 * vertices at offsets -(width/2+soft), -width/2, +width/2, +(width/2+soft)
 * along the mitred left normal; the outer pair has alpha 0 for a soft edge.
 * Mitres are clamped so no vertex lies more than 2*width from its sample.
 * Vertices sit at heightAt + lift; samples at index >= invalidFromIndex get
 * colorMix 1 (the "past the cut" tint). Fewer than 2 samples gives empty arrays.
 */
export function ribbonGeometry(
  samples: [number, number][],
  width: number,
  soft: number,
  heightAt: (x: number, y: number) => number,
  lift = 0.03,
  invalidFromIndex?: number,
): RibbonGeometry {
  const n = samples.length;
  if (n < 2) return empty();

  const half = width / 2;
  const outer = half + soft;
  const maxLen = 2 * width;
  const offsets = [-outer, -half, half, outer];
  const alphaPer = [0, 1, 1, 0];
  const uPer = offsets.map((o) => (o + outer) / (2 * outer));

  const segN = segmentNormals(samples);
  const positions = new Float32Array(n * VERTS_PER_SAMPLE * 3);
  const uvs = new Float32Array(n * VERTS_PER_SAMPLE * 2);
  const alpha = new Float32Array(n * VERTS_PER_SAMPLE);
  const colorMix = new Float32Array(n * VERTS_PER_SAMPLE);

  let along = 0;
  for (let i = 0; i < n; i++) {
    const [x, y] = samples[i];
    if (i > 0) along += Math.hypot(x - samples[i - 1][0], y - samples[i - 1][1]);

    // Mitre direction and scale (1 / cos of half the turn angle).
    let nx: number;
    let ny: number;
    let scale = 1;
    if (i === 0) [nx, ny] = segN[0];
    else if (i === n - 1) [nx, ny] = segN[n - 2];
    else {
      const [ax, ay] = segN[i - 1];
      const [bx, by] = segN[i];
      const sx = ax + bx;
      const sy = ay + by;
      const sl = Math.hypot(sx, sy);
      if (sl < 1e-6) {
        // Near-U-turn: no usable bisector, fall back to one segment's normal.
        nx = bx;
        ny = by;
      } else {
        nx = sx / sl;
        ny = sy / sl;
        scale = 1 / Math.max(nx * bx + ny * by, 1e-6);
      }
    }

    const mix = invalidFromIndex !== undefined && i >= invalidFromIndex ? 1 : 0;
    for (let v = 0; v < VERTS_PER_SAMPLE; v++) {
      const o = offsets[v];
      const len = Math.min(Math.abs(o) * scale, maxLen) * Math.sign(o);
      const vx = x + nx * len;
      const vy = y + ny * len;
      const k = i * VERTS_PER_SAMPLE + v;
      positions[k * 3] = vx;
      positions[k * 3 + 1] = heightAt(vx, vy) + lift;
      positions[k * 3 + 2] = vy;
      uvs[k * 2] = uPer[v];
      uvs[k * 2 + 1] = along;
      alpha[k] = alphaPer[v];
      colorMix[k] = mix;
    }
  }

  // Three quads (soft-left, core, soft-right) per segment, two triangles each.
  const indices = new Uint32Array((n - 1) * 3 * 6);
  let w = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = i * VERTS_PER_SAMPLE;
    const b = a + VERTS_PER_SAMPLE;
    for (let q = 0; q < 3; q++) {
      indices[w++] = a + q;
      indices[w++] = b + q;
      indices[w++] = a + q + 1;
      indices[w++] = a + q + 1;
      indices[w++] = b + q;
      indices[w++] = b + q + 1;
    }
  }

  return { positions, uvs, alpha, colorMix, indices };
}
