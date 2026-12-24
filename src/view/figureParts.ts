import * as THREE from 'three';
import { geo } from './materials';
import { hash2 } from './noise';

/** Shared, cached shapes for the villagers' bodies and clothes, in the figure's own units (a grown man is 0.345 tall). */

/** A profile point: height, then radius. */
export type Ring = [y: number, r: number];

interface Revolve {
  seg?: number;
  /** Depth over width: bodies and heads are not round. */
  depth?: number;
  /** An opening at the front, as a half-angle in radians. */
  gap?: number;
  /** Only the part this half-angle either side of the front, like an apron. */
  front?: number;
  /** Where the middle of that part is, in radians round from the front. */
  turn?: number;
  /** Folds running down the cloth, deeper towards the bottom. */
  pleats?: { n: number; depth: number };
}

/** Cloth or limb turned from a profile, given bottom to top. */
export function revolve(rings: Ring[], o: Revolve = {}): THREE.BufferGeometry {
  return geo(`rev${JSON.stringify([rings, o])}`, () => {
    const seg = o.seg ?? 14;
    const start = o.front !== undefined ? (o.turn ?? 0) - o.front : (o.gap ?? 0);
    const length = o.front !== undefined ? o.front * 2 : Math.PI * 2 - 2 * (o.gap ?? 0);
    const g = new THREE.LatheGeometry(rings.map(([y, r]) => new THREE.Vector2(r, y)), seg, start, length);
    const p = g.getAttribute('position');
    const top = rings[rings.length - 1][0];
    const height = top - rings[0][0];
    for (let i = 0; i < p.count; i++) {
      let k = 1;
      if (o.pleats) k += Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * o.pleats.n) * o.pleats.depth * ((top - p.getY(i)) / height);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k * (o.depth ?? 1));
    }
    if (o.pleats || o.depth) {
      const old = g.getAttribute('normal').clone();
      g.computeVertexNormals();
      // A closed turn meets itself at a seam: average the two edges so it does not show as a crease.
      if (o.front === undefined && !o.gap) {
        const n = g.getAttribute('normal');
        const last = seg * rings.length;
        for (let i = 0; i < rings.length; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(n, i).add(new THREE.Vector3().fromBufferAttribute(n, last + i)).normalize();
          if (!Number.isFinite(v.x) || v.lengthSq() === 0) v.fromBufferAttribute(old, i);
          n.setXYZ(i, v.x, v.y, v.z);
          n.setXYZ(last + i, v.x, v.y, v.z);
        }
      }
    }
    return g;
  });
}

/** Where a band of embroidery lies on a turned piece of clothing. */
export interface Band {
  /** Its foot and head, and the cloth's radius at each. */
  from: [y: number, r: number];
  to: [y: number, r: number];
  /** The half-angle either side of the front; a whole band goes right round (π). */
  front: number;
  depth: number;
  /** How many times the motif is stitched along it. */
  repeat: number;
}

/** One thread colour's stitches of a motif repeated along a band, as small squares lying on the cloth. */
export function stitches(key: string, grid: (string | null)[][], thread: string, band: Band): THREE.BufferGeometry | undefined {
  if (!grid.some((row) => row.includes(thread))) return undefined;
  return geo(`stitch|${key}|${thread}|${JSON.stringify(band)}`, () => {
    const { from, to, front, depth, repeat } = band;
    const across = grid.length * repeat;
    const points: number[] = [];
    const index: number[] = [];
    const at = (col: number, row: number) => {
      const a = -front + (col / across) * front * 2;
      // The grid's first row is the band's head.
      const k = 1 - row / grid.length;
      const r = from[1] + (to[1] - from[1]) * k;
      return [Math.sin(a) * r, from[0] + (to[0] - from[0]) * k, Math.cos(a) * r * depth];
    };
    for (let row = 0; row < grid.length; row++) {
      for (let col = 0; col < across; col++) {
        if (grid[row][col % grid.length] !== thread) continue;
        const [a, b, c, d] = [at(col, row), at(col + 1, row), at(col + 1, row + 1), at(col, row + 1)];
        const n = points.length / 3;
        points.push(...a, ...b, ...c, ...d);
        // Indexed like every other part, or the figure's merging would give the stitches meshes of their own.
        index.push(n, n + 3, n + 2, n, n + 2, n + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  });
}

/** An ellipsoid. */
export const blob = (rx: number, ry: number, rz: number, seg = 8): THREE.BufferGeometry =>
  geo(`blob${rx},${ry},${rz},${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.7))).scale(rx, ry, rz));

export const cone = (r: number, h: number, seg = 6): THREE.BufferGeometry => geo(`cone${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));

/** Half the head's width, height and depth. */
export const HEAD = { x: 0.0225, y: 0.0295, z: 0.0265 };

const bump = (x: number, y: number, cx: number, cy: number, w: number) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w * w));

/** Where a point of the unit sphere lies on the head: a flat face with a brow, eye sockets, cheekbones and a chin, and a narrow nape. */
function onHead(v: THREE.Vector3): THREE.Vector3 {
  const { x, y, z } = v;
  let px = x * HEAD.x;
  const py = y * HEAD.y;
  let pz = z * HEAD.z;
  // A squarer jaw than an egg has.
  if (y < 0) px *= 1 + 0.16 * Math.min(1, -y * 1.4);
  if (z > 0) {
    if (z > 0.72) pz = HEAD.z * (0.72 + (z - 0.72) * 0.6);
    const ax = Math.abs(x);
    pz += 0.0034 * bump(x, y, 0, -0.82, 0.24) * Math.min(1, z * 2);
    pz += 0.0014 * bump(ax * 0.5, y, 0.12, 0.3, 0.13);
    pz -= 0.0028 * bump(ax, y, 0.36, 0.08, 0.13);
    pz += 0.0012 * bump(ax, y, 0.5, -0.2, 0.16);
  } else if (y < -0.2) pz *= 1 + 0.45 * (y + 0.2);
  return v.set(px, py, pz);
}

/** The bare head. */
export const headGeometry = (): THREE.BufferGeometry =>
  geo('personHead', () => {
    const g = new THREE.SphereGeometry(1, 24, 18);
    const p = g.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      onHead(v.fromBufferAttribute(p, i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    // The sphere's own seam is at -x, hidden by an ear.
    g.computeVertexNormals();
    return g;
  });

/** What lies over the head, by the direction from its middle: above 0 it covers, below 0 the skin shows, with a soft edge between. */
type Cover = (x: number, y: number, z: number) => number;

/** Cloth or hair over the head: the head's own shape grown a little, sunk under the skin where it does not cover. */
function headShell(key: string, grow: number, covers: Cover, shape?: (v: THREE.Vector3, unit: THREE.Vector3) => void): THREE.BufferGeometry {
  return geo(`shell${key}`, () => {
    const g = new THREE.SphereGeometry(1, 26, 20);
    const p = g.getAttribute('position');
    const v = new THREE.Vector3();
    const unit = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      unit.fromBufferAttribute(p, i);
      const on = covers(unit.x, unit.y, unit.z);
      const k = Math.min(1, Math.max(0, on / 0.24 + 0.5));
      onHead(v.copy(unit)).multiplyScalar(0.9 + (0.1 + grow) * k);
      if (on > 0) shape?.(v, unit);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Short hair: over the top and round the back, clear of the whole face, with sideburns to the ears. */
export const mensHair = () => headShell('mensHair', 0.07, (x, y, z) => Math.min(Math.max(y - 0.8, 0.08 - z, Math.min(Math.abs(x) - 0.84, y + 0.15, 0.42 - z)), y + 0.62));

/** Long hair drawn back from a middle parting. */
export const womensHair = () =>
  headShell('womensHair', 0.09, (x, y, z) => Math.max(0.05 - z, y - 0.6 + Math.abs(x) * 0.55), (v, u) => {
    if (u.y > 0.3 && Math.abs(u.x) < 0.08 && u.z > -0.2) v.multiplyScalar(0.965);
  });

/** A headscarf: snug round the face, and drawn in at the neck. */
export const headscarf = () =>
  headShell('headscarf', 0.13, (x, y, z) => Math.max(0.1 - z, Math.hypot(x / 0.76, (y + 0.14) / 0.74) - 1), (v, u) => {
    if (u.z < 0 && u.y < 0.2) v.z -= 0.004 * Math.min(1, (0.2 - u.y) * 1.5);
  });

/** A full beard along the jaw, longest at the chin, leaving the mouth and cheeks clear. */
export const fullBeard = () =>
  headShell('beard', 0.12, (x, y, z) => Math.min(z + 0.05, -0.42 - y + Math.max(0, Math.abs(x) - 0.5) * 1.1), (v, u) => {
    if (u.y < -0.5) v.y -= 0.013 * Math.min(1, (-u.y - 0.5) * 2.5) * Math.max(0, u.z + 0.2);
  });

/** One half of a moustache, thick at the lip and thinning out to a tip; `curl` lifts the tip. */
export const moustacheHalf = (length: number, curl: number): THREE.BufferGeometry =>
  geo(`tache${length},${curl}`, () => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(length * 0.6, -0.0028, -0.0005), new THREE.Vector3(length, curl, -0.006));
    const rows = 6;
    const g = new THREE.TubeGeometry(curve, rows, 1, 6, false);
    const p = g.getAttribute('position');
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const u = Math.floor(i / 7) / rows;
      curve.getPointAt(u, c);
      v.fromBufferAttribute(p, i).sub(c).multiplyScalar(0.0034 * (1 - u) ** 0.7 + 0.0004).add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });

/** Curly lambskin: a tall soft cap with an uneven surface. */
export const lambskinCap = (): THREE.BufferGeometry =>
  geo('lambskin', () => {
    const g = revolve([[0, 0.0262], [0.002, 0.029], [0.014, 0.0296], [0.028, 0.0282], [0.037, 0.0235], [0.0415, 0.013], [0.0425, 0]], { seg: 22, depth: 1.14 }).clone();
    const p = g.getAttribute('position');
    const seg = 22;
    for (let i = 0; i < p.count; i++) {
      const ring = i % 7;
      if (ring === 6) continue;
      const k = 1 + (hash2(Math.floor(i / 7) % seg, ring, 77) - 0.5) * 0.09;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  });

/** A foot in a boot or shoe: flat sole, rounded toe, a heel behind the ankle. The ankle is at the origin, the sole `drop` below. */
export const footGeometry = (drop: number): THREE.BufferGeometry =>
  geo(`foot${drop}`, () => {
    const g = new THREE.SphereGeometry(1, 12, 9);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      // Lower towards the toe, square underneath.
      const h = y > 0 ? y * (z > 0 ? 0.013 - z * 0.006 : 0.013) : Math.max(-1, y * 1.8) * 0.0075;
      p.setXYZ(i, x * (0.0108 + z * 0.0012), h - drop + 0.0075, z * 0.0235 + 0.0105);
    }
    g.computeVertexNormals();
    return g;
  });

/** A sickle's hooked blade, tapering to its point, lying in the plane of the handle and the forward direction. */
export const sickleBlade = (): THREE.BufferGeometry =>
  geo('sickle', () => {
    const g = new THREE.TorusGeometry(0.021, 0.0032, 4, 12, 3.7);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const a = Math.atan2(y, x);
      const along = (a < -0.01 ? a + Math.PI * 2 : a) / 3.7;
      const k = 1 + (Math.hypot(x, y) / 0.021 - 1) * (1 - along * 0.85);
      p.setXYZ(i, x * k, y * k, p.getZ(i) * 0.3);
    }
    // From the end of the handle, forward and round.
    g.rotateZ(Math.PI).rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
