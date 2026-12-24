import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import balance from '../sim/balance.json';
import { isExplored } from '../sim/fog';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';

/** The village's own geese (`sim/geese.ts`), wandering in their pens: one instanced mesh for all of them. */

/** Where each goose of a pen keeps to, in the pen's own frame: clear of the hut, the trough and each other. */
const SPOTS: readonly (readonly [number, number])[] = [[-0.42, -0.21], [0, -0.21], [0.4, -0.21], [-0.42, 0.04], [0, 0.04], [0.42, 0.04]];
/** How far from its spot a goose strays, along the pen and across it. */
const STRAY = [0.12, 0.07] as const;

interface Pen {
  id: number;
  x: number;
  y: number;
  rot: number;
}

/** Where a goose of this pen is and which way it goes, `time` seconds into its wandering. */
export function goosePose(pen: Pen, index: number, time: number): { x: number; y: number; heading: number } {
  const [sx, sy] = SPOTS[index % SPOTS.length];
  const seed = pen.id * 2.4 + index * 1.7;
  // Round and round its spot, one way or the other, hurrying and dawdling: never to a standstill, so it never turns on the spot.
  const way = index % 2 ? -1 : 1;
  const [pace, sway] = [0.22 + 0.02 * (index % 3), 0.07 + 0.01 * (index % 4)];
  const phase = way * (time * pace + 0.6 * Math.sin(time * sway + seed * 3)) + seed;
  const speed = way * (pace + 0.6 * sway * Math.cos(time * sway + seed * 3));
  const lx = sx + STRAY[0] * Math.cos(phase);
  const ly = sy + STRAY[1] * Math.sin(phase);
  const [vx, vy] = [-STRAY[0] * Math.sin(phase) * speed, STRAY[1] * Math.cos(phase) * speed];
  const [c, s] = [Math.cos(pen.rot), Math.sin(pen.rot)];
  return { x: pen.x + lx * c - ly * s, y: pen.y + lx * s + ly * c, heading: pen.rot + Math.atan2(vy, vx) };
}

/** A goose about 0.12 tall, facing its own +x: white, with an orange beak and feet. */
function gooseShape(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, color: string) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const n = flat.getAttribute('position').count;
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return flat;
  };
  const parts = [
    paint(new THREE.IcosahedronGeometry(0.035, 1).scale(1.35, 0.85, 0.9).translate(0, 0.052, 0), '#f2efe6'),
    paint(new THREE.CylinderGeometry(0.008, 0.012, 0.055, 6).rotateZ(-0.35).translate(0.042, 0.08, 0), '#f2efe6'),
    paint(new THREE.IcosahedronGeometry(0.014, 0).translate(0.054, 0.108, 0), '#f2efe6'),
    paint(new THREE.ConeGeometry(0.007, 0.022, 5).rotateZ(-Math.PI / 2).translate(0.075, 0.106, 0), '#e8871e'),
    ...[-0.013, 0.013].map((z) => paint(new THREE.BoxGeometry(0.006, 0.026, 0.006).translate(0, 0.013, z), '#e8871e')),
  ];
  return mergeGeometries(parts)!;
}

/** Room for this many geese before the mesh is rebuilt larger. */
const START_ROOM = 4 * balance.geese.perPen;

export class Geese {
  readonly group = new THREE.Group();
  mesh: THREE.InstancedMesh;
  /** Seconds the geese have been about: it stands still with the game. */
  private time = 0;
  private readonly shape = gooseShape();
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

  constructor() {
    this.group.name = 'geese';
    this.mesh = this.build(START_ROOM);
  }

  private build(room: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.shape, this.material, room);
    mesh.count = 0;
    mesh.frustumCulled = false; // they are spread over the village
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** What a save keeps, so that loading it finds the geese where they were. */
  kept(): number {
    return this.time;
  }

  restore(value: unknown): void {
    if (typeof value === 'number') this.time = value;
  }

  /** Call once a frame, `dt` being 0 while paused. */
  update(state: GameState, dt: number): void {
    this.time += dt;
    const pens = state.buildings.filter((b) => b.kind === 'goosePen' && b.done);
    const birds = Math.min(Math.floor((state.products.geese ?? 0) + 1e-9), pens.length * balance.geese.perPen);
    if (birds > this.mesh.instanceMatrix.count) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = this.build(birds * 2);
    }
    const at = new THREE.Object3D();
    let drawn = 0;
    // Dealt out in turn, so the pens fill evenly.
    for (let i = 0; i < birds; i++) {
      const pen = pens[i % pens.length];
      if (!isExplored(state, pen.x, pen.y)) continue;
      const pose = goosePose(pen, Math.floor(i / pens.length), this.time);
      at.position.set(pose.x, terrainHeight(state.map, pose.x, pose.y), pose.y);
      at.rotation.y = -pose.heading;
      at.updateMatrix();
      this.mesh.setMatrixAt(drawn++, at.matrix);
    }
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
