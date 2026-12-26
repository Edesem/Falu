import * as THREE from 'three';
import type { Parts } from './parts';
import { LOOKS, surface, type Surface } from './surfaces';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];
/** A colour as light, and how worn the coat of it is: 1 is bare material with no coat, 0 a fresh one. */
export type Paint = readonly [number, number, number, number];

const colours = new Map<string, readonly [number, number, number]>();

/** Tinted bare material (`worn` left out), or a coat of paint or plaster that has come off where `worn` says. */
export function paint(hex: string, worn = 1, shade = 1): Paint {
  let c = colours.get(hex);
  if (!c) {
    const { r, g, b } = new THREE.Color(hex);
    colours.set(hex, (c = [r, g, b]));
  }
  return [c[0] * shade, c[1] * shade, c[2] * shade, worn];
}
export const shaded = (p: Paint, k: number): Paint => [p[0] * k, p[1] * k, p[2] * k, p[3]];
export const blend = (a: Paint, b: Paint, t: number): Paint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => add(a, sub(b, a), t);

/** The corners, normals, picture coordinates and paint of everything of one surface. */
interface Skin {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

/**
 * A house in the making. Every piece is added to the skin of its surface, so the finished house is one mesh a surface,
 * however many boards and bundles it has. Pieces are placed as if the yard were on the right (+x); `finish` mirrors
 * the ones whose yard is on the left.
 */
export class HouseMesh {
  readonly parts: Parts = {};
  private readonly skins = new Map<Surface, Skin>();
  private at?: THREE.Matrix4;
  private turn?: THREE.Matrix3;
  private seed: number;
  private readonly props: THREE.Object3D[] = [];

  constructor(seed: number) {
    this.seed = seed | 0;
  }

  /** The next of this house's own row of random numbers, 0 to 1. */
  rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** A random number from `a` to `b`. */
  vary(a: number, b: number): number {
    return a + (b - a) * this.rand();
  }
  pick<T>(from: readonly T[]): T {
    return from[Math.floor(this.rand() * from.length)];
  }

  /** Places what `make` adds turned and moved, within any place already set. */
  placed(position: V3, make: () => void, rotY = 0, rotZ = 0, rotX = 0): void {
    const [at, turn] = [this.at, this.turn];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')), new THREE.Vector3(1, 1, 1));
    this.at = at ? at.clone().multiply(m) : m;
    this.turn = new THREE.Matrix3().setFromMatrix4(this.at);
    make();
    [this.at, this.turn] = [at, turn];
  }

  /** A point of the place being worked in, in the house's frame. */
  here(p: V3): V3 {
    return this.at ? (new THREE.Vector3(...p).applyMatrix4(this.at).toArray() as unknown as V3) : p;
  }

  mark(name: string, from: V3, to: V3): void {
    const box = new THREE.Box3(new THREE.Vector3(...from).min(new THREE.Vector3(...to)), new THREE.Vector3(...from).max(new THREE.Vector3(...to)));
    if (this.at) box.applyMatrix4(this.at);
    (this.parts[name] ??= []).push(box);
  }

  /** Adds a thing with materials of its own (a pane, a flower, a name board), standing where it says in the place being worked in. */
  prop(o: THREE.Object3D): void {
    o.updateMatrix();
    if (this.at) o.applyMatrix4(this.at);
    this.props.push(o);
  }

  private skin(name: Surface): Skin {
    let s = this.skins.get(name);
    if (!s) this.skins.set(name, (s = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    return s;
  }

  private vertex(s: Skin, p: V3, n: V3, u: number, v: number, c: Paint): number {
    if (this.at && this.turn) {
      const [e, t] = [this.at.elements, this.turn.elements];
      p = [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]];
      n = [t[0] * n[0] + t[3] * n[1] + t[6] * n[2], t[1] * n[0] + t[4] * n[1] + t[7] * n[2], t[2] * n[0] + t[5] * n[1] + t[8] * n[2]];
    }
    s.pos.push(p[0], p[1], p[2]);
    s.nor.push(n[0], n[1], n[2]);
    s.uv.push(u, v);
    s.col.push(c[0], c[1], c[2], c[3]);
    return s.pos.length / 3 - 1;
  }

  /**
   * A flat face of any corners, wound anticlockwise seen from outside. `uv` gives each corner's place on the picture in
   * world units (v along the grain); `normals` rounds the face off; `paints` is one for all or one a corner.
   */
  face(name: Surface, corners: readonly V3[], uv: readonly V2[], paints: Paint | readonly Paint[], normals?: readonly V3[]): void {
    const flat = normals ? undefined : unit(cross(sub(corners[1], corners[0]), sub(corners[corners.length - 1], corners[0])));
    const s = this.skin(name);
    const { tile } = LOOKS[name];
    const each = typeof paints[0] !== 'number';
    const first = s.pos.length / 3;
    corners.forEach((p, i) => this.vertex(s, p, normals ? normals[i] : flat!, uv[i][0] / tile, uv[i][1] / tile, each ? (paints as readonly Paint[])[i] : (paints as Paint)));
    for (let i = 1; i + 1 < corners.length; i++) {
      // A piece trimmed along a hip can fold over on itself at its tip: leave that sliver out.
      const n = cross(sub(corners[i], corners[0]), sub(corners[i + 1], corners[0]));
      const out = normals ? normals[0] : flat!;
      if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 1e-12) s.idx.push(first, first + i, first + i + 1);
    }
  }

  /** A block `size` big round `centre`, its picture's grain along the longest side (or `grain`), from a random spot of it. */
  block(name: Surface, centre: V3, size: V3, p: Paint, grain: 0 | 1 | 2 = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2): void {
    const [u0, v0] = [this.rand() * 4, this.rand() * 4];
    const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
    for (let axis = 0; axis < 3; axis++) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const out of [-1, 1]) {
        const corners: V3[] = [];
        const uv: V2[] = [];
        for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const c = [0, 0, 0];
          c[axis] = centre[axis] + out * h[axis];
          c[a] = centre[a] + sa * h[a];
          c[b] = centre[b] + sb * h[b] * out;
          corners.push(c as unknown as V3);
          const along = grain === axis ? b : grain;
          const over = along === a ? b : a;
          uv.push([u0 + c[over], v0 + c[along]]);
        }
        // The ends of a board show its rings, darker.
        this.face(name, corners, uv, axis === grain && name === 'wood' ? shaded(p, 0.8) : p);
      }
    }
  }

  /** A round (or `sides`-sided) pole from `a` to `b`, `ra` and `rb` thick at its ends. */
  pole(name: Surface, a: V3, b: V3, ra: number, rb: number, p: Paint, sides = 6, ends = true): void {
    const along = unit(sub(b, a));
    const x = unit(cross(along, Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const y = cross(along, x);
    const length = Math.hypot(...sub(b, a));
    const [u0, v0] = [this.rand() * 4, this.rand() * 4];
    const ring = Array.from({ length: sides + 1 }, (_, i): V3 => {
      const t = ((i % sides) / sides) * Math.PI * 2;
      return add([x[0] * Math.cos(t), x[1] * Math.cos(t), x[2] * Math.cos(t)], y, Math.sin(t));
    });
    const round = Math.PI * (ra + rb);
    for (let i = 0; i < sides; i++) {
      const [n, m] = [ring[i], ring[i + 1]];
      const [u, w] = [u0 + (i / sides) * round, u0 + ((i + 1) / sides) * round];
      this.face(name, [add(a, n, ra), add(a, m, ra), add(b, m, rb), add(b, n, rb)], [[u, v0], [w, v0], [w, v0 + length], [u, v0 + length]], p, [n, m, m, n]);
    }
    if (!ends) return;
    const uv = ring.slice(0, sides).map((r): V2 => [u0 + r[0] * ra, v0 + r[2] * ra]);
    this.face(name, ring.slice(0, sides).map((r) => add(a, r, ra)).reverse(), uv, shaded(p, 0.8));
    this.face(name, ring.slice(0, sides).map((r) => add(b, r, rb)), uv, shaded(p, 0.9));
  }

  /** A post turned on a lathe: `profile` is its height and radius, from the foot up. */
  turned(name: Surface, foot: V3, profile: readonly V2[], p: Paint, sides = 8): void {
    for (let i = 0; i + 1 < profile.length; i++) this.pole(name, add(foot, [0, profile[i][0], 0]), add(foot, [0, profile[i + 1][0], 0]), profile[i][1], profile[i + 1][1], p, sides, i + 2 === profile.length);
  }

  /** A flat board cut to any outline (x and y), `depth` thick from `z` back, its grain upwards. */
  cutout(name: Surface, outline: readonly V2[], z: number, depth: number, p: Paint): void {
    const [u, v] = [this.rand() * 4, this.rand() * 4];
    const { tile } = LOOKS[name];
    const rim = outline.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.area(rim) < 0) rim.reverse();
    const s = this.skin(name);
    const triangles = THREE.ShapeUtils.triangulateShape(rim, []);
    for (const out of [-1, 1]) {
      const at = rim.map(({ x, y }) => this.vertex(s, [x, y, out < 0 ? z : z + depth], [0, 0, out], (u + x) / tile, (v + y) / tile, p));
      for (const [i, j, k] of triangles) s.idx.push(...(out > 0 ? [at[i], at[j], at[k]] : [at[i], at[k], at[j]]));
    }
    rim.forEach(({ x, y }, i) => {
      const q = rim[(i + 1) % rim.length];
      const l = Math.hypot(q.x - x, q.y - y);
      if (l < 1e-6) return;
      this.face(name, [[x, y, z], [q.x, q.y, z], [q.x, q.y, z + depth], [x, y, z + depth]], [[u, v], [u, v + l], [u + depth, v + l], [u + depth, v]], shaded(p, 0.85));
    });
  }

  /** Adds the finished skins to `into`, mirrored if the yard is on the left. */
  finish(into: THREE.Object3D, side: 1 | -1, snowy: boolean): void {
    for (const [name, s] of this.skins) {
      if (side < 0) {
        for (let i = 0; i < s.pos.length; i += 3) {
          s.pos[i] = -s.pos[i];
          s.nor[i] = -s.nor[i];
        }
        for (let i = 0; i < s.idx.length; i += 3) [s.idx[i + 1], s.idx[i + 2]] = [s.idx[i + 2], s.idx[i + 1]];
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 4));
      g.setIndex(s.idx);
      const m = new THREE.Mesh(g, surface(name, snowy));
      m.name = `house-${name}`;
      m.castShadow = m.receiveShadow = true;
      into.add(m);
    }
    for (const o of this.props) {
      if (side < 0) {
        // Moved to the other side and turned the other way about, not turned inside out: a name on it still reads.
        o.position.x *= -1;
        o.quaternion.set(o.quaternion.x, -o.quaternion.y, -o.quaternion.z, o.quaternion.w);
      }
      into.add(o);
    }
    if (side < 0) for (const list of Object.values(this.parts)) for (const b of list) [b.min.x, b.max.x] = [-b.max.x, -b.min.x];
  }
}
