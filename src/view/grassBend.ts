import * as THREE from 'three';
import balance from '../sim/balance.json';

/** Texels per world unit, and texels a side: the window follows the view, 32 units across. */
export const BEND_PER_UNIT = 10;
export const BEND_SIZE = 320;
const SPAN = BEND_SIZE / BEND_PER_UNIT;
/** A walker who covers more than this between two frames was moved (a loaded game, a skipped day), not walking. */
const JUMP = 2;

export interface Walker {
  /** Lets the trail be joined up between frames. */
  id?: number;
  x: number;
  z: number;
}

/**
 * Where people and sheep push the grass aside: a small texture over the land in view that the blades look up at their
 * root. R and G hold the push (world x and z, 128 is none), B how flat the blade lies. The skill's version loops over a
 * few pushers for every blade; a texture costs the same however many walk, and lets the grass close slowly behind them.
 */
export class GrassBend {
  readonly texture: THREE.DataTexture;
  /** World x and z of the texture's corner, and the length of its side. */
  readonly window = new THREE.Vector3(-1e6, -1e6, SPAN);
  private readonly data = new Uint8Array(BEND_SIZE * BEND_SIZE * 4);
  private strength = new Float32Array(BEND_SIZE * BEND_SIZE);
  private dirX = new Float32Array(BEND_SIZE * BEND_SIZE);
  private dirZ = new Float32Array(BEND_SIZE * BEND_SIZE);
  /** This frame's push, for the texels in `touched`. */
  private readonly fresh = new Float32Array(BEND_SIZE * BEND_SIZE);
  private touched: number[] = [];
  /** Texels whose grass is not standing yet. */
  private active = new Set<number>();
  private readonly last = new Map<number, { x: number; z: number }>();

  constructor() {
    for (let i = 0; i < this.data.length; i += 4) this.data[i] = this.data[i + 1] = 128;
    this.texture = new THREE.DataTexture(this.data, BEND_SIZE, BEND_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** One frame: centres the window on the view, presses the grass round the walkers and lets the rest rise. */
  step(dt: number, viewX: number, viewZ: number, walkers: readonly Walker[]): void {
    let changed = this.recentre(viewX, viewZ);
    const present = new Set<number>();
    for (const w of walkers) {
      const was = w.id === undefined ? undefined : this.last.get(w.id);
      const far = was ? Math.hypot(w.x - was.x, w.z - was.z) : 0;
      const steps = was && far < JUMP ? Math.max(1, Math.ceil(far / (balance.grass.part.radius / 2))) : 1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        this.press(was && steps > 1 ? was.x + (w.x - was.x) * t : w.x, was && steps > 1 ? was.z + (w.z - was.z) * t : w.z);
      }
      if (w.id !== undefined) {
        present.add(w.id);
        this.last.set(w.id, { x: w.x, z: w.z });
      }
    }
    for (const id of this.last.keys()) if (!present.has(id)) this.last.delete(id);

    const keep = Math.exp(-dt / balance.grass.part.recover);
    for (const k of this.touched) this.active.add(k);
    for (const k of this.active) {
      let v = Math.max(this.fresh[k], this.strength[k] * keep);
      if (v < 0.02) {
        v = 0;
        this.active.delete(k);
      }
      this.strength[k] = v;
      changed = this.write(k) || changed;
    }
    for (const k of this.touched) this.fresh[k] = 0;
    this.touched = [];
    if (changed) this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }

  /** Pushes the grass out from a spot, hardest in the middle. */
  private press(x: number, z: number): void {
    const { radius } = balance.grass.part;
    const cx = (x - this.window.x) * BEND_PER_UNIT;
    const cz = (z - this.window.y) * BEND_PER_UNIT;
    const r = radius * BEND_PER_UNIT;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(BEND_SIZE - 1, Math.ceil(cz + r)); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(BEND_SIZE - 1, Math.ceil(cx + r)); i++) {
        const dx = i + 0.5 - cx;
        const dz = j + 0.5 - cz;
        const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        // Flat underfoot, easing up to the edge.
        const t = Math.max(0, (d / r - 0.25) / 0.75);
        const push = 1 - t * t * (3 - 2 * t);
        const k = j * BEND_SIZE + i;
        if (push <= this.fresh[k]) continue;
        if (!this.fresh[k]) this.touched.push(k);
        this.fresh[k] = push;
        // A blade already lying flatter than this keeps the way it lies.
        if (push >= this.strength[k]) {
          this.dirX[k] = dx / (d || 1);
          this.dirZ[k] = dz / (d || 1);
        }
      }
  }

  /** Writes a texel's bytes; whether they changed. */
  private write(k: number): boolean {
    const s = this.strength[k];
    const o = k * 4;
    const r = Math.round(128 + 127 * this.dirX[k] * s);
    const g = Math.round(128 + 127 * this.dirZ[k] * s);
    const b = Math.round(255 * s);
    if (this.data[o] === r && this.data[o + 1] === g && this.data[o + 2] === b) return false;
    this.data[o] = r;
    this.data[o + 1] = g;
    this.data[o + 2] = b;
    return true;
  }

  /** Moves the window in whole units when the view has moved, taking the trails still inside it along. */
  private recentre(viewX: number, viewZ: number): boolean {
    const x = Math.floor(viewX - SPAN / 2);
    const z = Math.floor(viewZ - SPAN / 2);
    // A little slack, so panning does not shift it every frame.
    if (Math.abs(x - this.window.x) < 3 && Math.abs(z - this.window.y) < 3) return false;
    const di = (x - this.window.x) * BEND_PER_UNIT;
    const dj = (z - this.window.y) * BEND_PER_UNIT;
    const kept: [number, number, number, number][] = [];
    for (const k of this.active) {
      const i = (k % BEND_SIZE) - di;
      const j = Math.floor(k / BEND_SIZE) - dj;
      if (i >= 0 && j >= 0 && i < BEND_SIZE && j < BEND_SIZE) kept.push([j * BEND_SIZE + i, this.strength[k], this.dirX[k], this.dirZ[k]]);
      this.strength[k] = 0;
      this.write(k);
    }
    this.active = new Set();
    for (const [k, s, dx, dz] of kept) {
      this.strength[k] = s;
      this.dirX[k] = dx;
      this.dirZ[k] = dz;
      this.active.add(k);
      this.write(k);
    }
    this.window.x = x;
    this.window.y = z;
    return true;
  }
}
