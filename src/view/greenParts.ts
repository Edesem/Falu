/** The small parts the green and its festivals are made of (`greenModel.ts`, `greenDress.ts`): sticks, garlands, wreaths and ribbons. */
import * as THREE from 'three';
import { geo, mat, part } from './materials';
import { hash2 } from './noise';

export type V3 = [number, number, number];
export const WOODS = ['#8d6c47', '#7f5f3d', '#99784f', '#866643'];
const LEAVES = ['#47762d', '#5b8c38', '#3c6627'];
export const RED = '#b3282d';
export const LINEN = '#efe6d2';
export const STRAW = '#d3b060';
export const EGGS = [RED, '#2c6ea3', '#e0a92a', '#6d3b86', '#efe6d2'];
export const PETALS = ['#c4342c', '#f0ead8', '#e0a92a', '#cf5c98', '#4f6fb5'];

export const lump = (r: number) => geo(`greenLump${r}`, () => new THREE.IcosahedronGeometry(r, 1));
export const chip = (r: number) => geo(`greenChip${r}`, () => new THREE.OctahedronGeometry(r, 0));
export const hoop = (r: number, tube: number, seg = 24) => geo(`greenHoop${r},${tube},${seg}`, () => new THREE.TorusGeometry(r, tube, 6, seg));
export const turned = (key: string, at: [number, number][], seg = 10) => geo(`greenTurned${key}`, () => new THREE.LatheGeometry(at.map(([r, y]) => new THREE.Vector2(r, y)), seg));
export const flat: V3 = [Math.PI / 2, 0, 0];

export function group(g: THREE.Object3D, name: string, x: number, z: number, make: (p: THREE.Group) => void, turn = 0): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.position.set(x, 0, z);
  p.rotation.y = turn;
  make(p);
  g.add(p);
  return p;
}

/** A pole, stick or rope from one point to another. */
export function stick(g: THREE.Object3D, a: V3, b: V3, r: number, material: THREE.Material, tip = r): THREE.Mesh {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const m = part(g, geo(`greenStick${r},${tip}`, () => new THREE.CylinderGeometry(tip, r, 1, 7)), material);
  m.position.copy(from).add(to).multiplyScalar(0.5);
  m.scale.y = from.distanceTo(to);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return m;
}

/** The points of something hanging between two others. */
export function swag(a: V3, b: V3, sag: number, n: number): V3[] {
  return Array.from({ length: n + 1 }, (_, i): V3 => {
    const t = i / n;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  });
}

/** One bunch of leaves in a garland or wreath, with now and then a flower, an ear of wheat or a grape. */
export function bunch(g: THREE.Object3D, [x, y, z]: V3, i: number, size: number, extra?: readonly string[], every = 3): void {
  for (let k = 0; k < 2; k++) {
    const leaf = part(g, chip(size), mat(LEAVES[(i + k) % 3], { flat: true }), x + (hash2(i, k, 1) - 0.5) * size, y + (hash2(i, k, 2) - 0.5) * size, z + (hash2(i, k, 3) - 0.5) * size, [hash2(i, k, 4) * 3, hash2(i, k, 5) * 3, 0]);
    leaf.scale.set(1.3, 0.55, 0.9);
  }
  if (extra && i % every === 0) part(g, lump(size * 0.62), mat(extra[(i / every) % extra.length]), x, y - size * 0.3, z + size * 0.5);
}

export function garland(g: THREE.Object3D, a: V3, b: V3, sag: number, extra?: readonly string[], size = 0.026): void {
  const n = Math.max(6, Math.round(new THREE.Vector3(...a).distanceTo(new THREE.Vector3(...b)) / (size * 1.25)));
  swag(a, b, sag, n).forEach((p, i) => bunch(g, p, i, size, extra));
}

/** A wreath about the origin of its own group, standing up (`lying` false) or hung level. */
export function wreath(g: THREE.Object3D, at: V3, r: number, extra: readonly string[], opts: { lying?: boolean; straw?: boolean; size?: number } = {}): THREE.Group {
  const w = new THREE.Group();
  w.position.set(...at);
  const size = opts.size ?? 0.024;
  const n = Math.round((r * 2 * Math.PI) / (size * 1.1));
  if (opts.straw) part(w, hoop(r, size * 1.05), mat(STRAW, { map: 'thatch' }));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (opts.straw) {
      const ear = part(w, geo('greenEar', () => new THREE.ConeGeometry(0.009, 0.06, 5)), mat(i % 2 ? '#dcbc6c' : '#c49f4e'), Math.cos(a) * (r + size), Math.sin(a) * (r + size), 0, [0, 0, a - 0.9]);
      ear.position.z = (hash2(i, 3) - 0.5) * size * 2;
      if (i % 6 === 0) bunch(w, [Math.cos(a) * r, Math.sin(a) * r, size], i, size * 0.8, extra, 6);
    } else bunch(w, [Math.cos(a) * r, Math.sin(a) * r, 0], i, size, extra, 4);
  }
  if (opts.lying) w.rotation.x = Math.PI / 2;
  g.add(w);
  return w;
}

/** A cloth ribbon along a line of points, `wide` across, twisting a little as it goes. */
export function ribbon(g: THREE.Object3D, pts: V3[], color: string, wide = 0.026, twist = 0): void {
  const at: number[] = [];
  const index: number[] = [];
  pts.forEach((p, i) => {
    const next = pts[Math.min(i + 1, pts.length - 1)];
    const last = pts[Math.max(i - 1, 0)];
    const a = Math.atan2(next[2] - last[2], next[0] - last[0]) + Math.PI / 2 + twist * i;
    const [cx, cz] = [(Math.cos(a) * wide) / 2, (Math.sin(a) * wide) / 2];
    at.push(p[0] - cx, p[1], p[2] - cz, p[0] + cx, p[1], p[2] + cz);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  part(g, shape, mat(color, { side: THREE.DoubleSide }));
}

/** Two short tails hanging from a bow. */
export const tails = (g: THREE.Object3D, [x, y, z]: V3, colors: readonly string[], len = 0.17) =>
  colors.forEach((c, i) => {
    const out = (i - (colors.length - 1) / 2) * 0.035;
    ribbon(g, [0, 0.35, 0.7, 1].map((t): V3 => [x + out * (0.4 + t), y - len * t, z + 0.012 * Math.sin(t * 5 + i)]), c, 0.02);
  });
