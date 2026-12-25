import * as THREE from 'three';
import type { Pt } from '../sim/geom';

/** The longest piece of a band before it is bent to the ground again. */
const STEP = 0.25;

/** A flat band along every ring of an outline, following the ground, for showing a field's edge. */
export function outlineGeometry(rings: readonly (readonly Pt[])[], width: number, heightAt: (x: number, y: number) => number): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  for (const ring of rings)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) return;
      const [nx, ny] = [((a[1] - b[1]) / length) * (width / 2), ((b[0] - a[0]) / length) * (width / 2)];
      const n = Math.ceil(length / STEP);
      const first = at.length / 3;
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n;
        const y = a[1] + ((b[1] - a[1]) * k) / n;
        for (const side of [1, -1]) at.push(x + nx * side, heightAt(x + nx * side, y + ny * side), y + ny * side);
      }
      for (let k = 0; k < n; k++) {
        const v = first + 2 * k;
        index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}
