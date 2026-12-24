import * as THREE from 'three';
import { geo } from './materials';

/** A flat outline (x, z) at a height. */
export interface Ring {
  y: number;
  at: readonly (readonly [number, number])[];
}

/** World units one repeat of a wall or roof texture covers. */
const TEXTURE_SIZE = 0.5;

/**
 * A faceted solid's skin stretched over outlines stacked from the bottom up: walls, towers, spires and hipped roofs.
 * Every ring has the same number of points, in the same order round; points may fall together, as at the tip of a spire.
 * `open` leaves out the facet between the last point and the first. `along` says how a texture lies: 'wall' runs it along the
 * wall, 'roof' down the slope (as the thatch and shingle pictures are drawn).
 */
export function loft(key: string, rings: readonly Ring[], along: 'wall' | 'roof' = 'wall', open = false): THREE.BufferGeometry {
  // The heights are part of the name: a raised tower has the same parts, higher up.
  return geo(`loft|${key}|${rings.map((r) => r.y)}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const n = rings[0].at.length;
    const p = (r: Ring, i: number) => new THREE.Vector3(r.at[i % n][0], r.y, r.at[i % n][1]);
    const normal = new THREE.Vector3();
    // Which way round the outlines run, so that every facet can face outwards.
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [a, b] = [rings[0].at[i], rings[0].at[(i + 1) % n]];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const turn = area > 0 ? 1 : -1;
    for (let k = 0; k + 1 < rings.length; k++) {
      const [lo, hi] = [rings[k], rings[k + 1]];
      for (let i = 0; i < (open ? n - 1 : n); i++) {
        const corners = [p(lo, i), p(lo, i + 1), p(hi, i + 1), p(hi, i)];
        // The facet's own axes: along its lower (or, on a flaring part, upper) edge, and up its slope.
        const edge = corners[1].clone().sub(corners[0]);
        if (edge.lengthSq() < 1e-10) edge.copy(corners[2]).sub(corners[3]);
        if (edge.lengthSq() < 1e-10) continue;
        edge.normalize();
        const up = corners[3].clone().sub(corners[0]);
        up.addScaledVector(edge, -up.dot(edge)).normalize();
        const at = (c: THREE.Vector3): [number, number] => {
          const d = c.clone().sub(corners[0]);
          const [s, t] = [d.dot(edge) / TEXTURE_SIZE, d.dot(up) / TEXTURE_SIZE];
          return along === 'wall' ? [s, t] : [t, s];
        };
        for (const tri of [[0, 1, 2], [0, 2, 3]]) {
          const [a, b, c] = tri.map((j) => corners[j]);
          normal.copy(b).sub(a).cross(c.clone().sub(a));
          if (normal.lengthSq() < 1e-14) continue;
          for (const q of turn > 0 ? [a, c, b] : [a, b, c]) {
            pos.push(q.x, q.y, q.z);
            uv.push(...at(q));
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    g.setIndex(pos.map((_, i) => i).slice(0, pos.length / 3)); // indexed like the boxes, so they merge together
    return g;
  });
}

/** A square outline `half` each way from the middle, at height `y`. */
export const square = (half: number, y: number): Ring => ({ y, at: [[half, -half], [half, half], [-half, half], [-half, -half]] });

/** A regular outline of `sides` sides whose flat sides stand `half` from the middle, at height `y`. */
export function polygon(sides: number, half: number, y: number): Ring {
  const r = half / Math.cos(Math.PI / sides);
  return { y, at: Array.from({ length: sides }, (_, i) => { const a = ((i + 0.5) / sides) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] as const; }) };
}
