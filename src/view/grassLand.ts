import * as THREE from 'three';
import { shapeDistance } from '../sim/fieldShape';
import { beyondLawn } from './greenGround';
import balance from '../sim/balance.json';
import { aabbOfObb, obbPointDistance, type Aabb } from '../sim/geom';
import { foundLayouts } from '../sim/neighbourLayout';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { fbm, noise2 } from './noise';
import { PATCH, vineyardPatchesFor } from './vineyardSlopes';

const G = balance.grass;
/** Texels per world unit: the land is smooth, the edge of a house is not. */
export const LAND_PER_UNIT = 2;
export const CLEAR_PER_UNIT = 6;
/** How far the grass keeps off a wall. */
const WALL_GAP = 0.04;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * What the blades have to know about the place they stand on, as two textures over the map and its margin:
 *  - `land` (floats, a texel on every half unit): R the ground's height, G how much of the grass is tall hay meadow, B how
 *    many wildflowers grow there.
 *  - `clear` (bytes): 0 under buildings and round tree trunks. Paths, plots, water, woods and fog are in the ground's own maps.
 * Because the shader looks them up, building something repaints a few texels and never touches the grass itself.
 */
export class GrassLand {
  readonly land: THREE.DataTexture;
  readonly clear: THREE.DataTexture;
  private readonly landData: Float32Array;
  private readonly clearData: Uint8Array<ArrayBuffer>;
  private readonly landW: number;
  private readonly landH: number;
  private readonly clearW: number;
  private readonly clearH: number;

  constructor(s: GameState) {
    const w = s.map.width + 2 * G.margin;
    const h = s.map.height + 2 * G.margin;
    this.landW = w * LAND_PER_UNIT + 1;
    this.landH = h * LAND_PER_UNIT + 1;
    this.clearW = w * CLEAR_PER_UNIT;
    this.clearH = h * CLEAR_PER_UNIT;
    this.landData = new Float32Array(this.landW * this.landH * 4);
    this.clearData = new Uint8Array(this.clearW * this.clearH);
    this.land = new THREE.DataTexture(this.landData, this.landW, this.landH, THREE.RGBAFormat, THREE.FloatType);
    // Read with texelFetch and blended in the shader: not every graphics card can filter float textures.
    this.land.magFilter = this.land.minFilter = THREE.NearestFilter;
    this.clear = new THREE.DataTexture(this.clearData, this.clearW, this.clearH, THREE.RedFormat, THREE.UnsignedByteType);
    this.clear.magFilter = this.clear.minFilter = THREE.LinearFilter;
    // One byte a texel: rows are not padded to four bytes.
    this.clear.unpackAlignment = 1;
    this.update(s, [{ minX: -G.margin, minY: -G.margin, maxX: s.map.width + G.margin, maxY: s.map.height + G.margin }]);
  }

  /** Repaints the parts of both textures inside the boxes, after a building, tree, plot or levelled site changed there. */
  update(s: GameState, boxes: readonly Aabb[]): void {
    for (const box of boxes) {
      // A plot or tree grows tall grass this far round it.
      const reach = G.tall.edgeRadius;
      this.paintLand(s, { minX: box.minX - reach, minY: box.minY - reach, maxX: box.maxX + reach, maxY: box.maxY + reach });
      this.paintClear(s, box);
    }
    if (!boxes.length) return;
    this.land.needsUpdate = true;
    this.clear.needsUpdate = true;
  }

  /** The lowest and highest ground in a box. */
  heightRange(minX: number, minZ: number, maxX: number, maxZ: number): [number, number] {
    let lo = Infinity;
    let hi = -Infinity;
    const at = (v: number, max: number) => Math.min(max, Math.max(0, Math.round((v + G.margin) * LAND_PER_UNIT)));
    for (let j = at(minZ, this.landH - 1); j <= at(maxZ, this.landH - 1); j++)
      for (let i = at(minX, this.landW - 1); i <= at(maxX, this.landW - 1); i++) {
        const y = this.landData[(j * this.landW + i) * 4];
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    return [lo, hi];
  }

  dispose(): void {
    this.land.dispose();
    this.clear.dispose();
  }

  private paintLand(s: GameState, box: Aabb): void {
    const i0 = Math.max(0, Math.floor((box.minX + G.margin) * LAND_PER_UNIT));
    const i1 = Math.min(this.landW - 1, Math.ceil((box.maxX + G.margin) * LAND_PER_UNIT));
    const j0 = Math.max(0, Math.floor((box.minY + G.margin) * LAND_PER_UNIT));
    const j1 = Math.min(this.landH - 1, Math.ceil((box.maxY + G.margin) * LAND_PER_UNIT));
    if (i1 < i0 || j1 < j0) return;
    const cols = i1 - i0 + 1;
    // Tall grass grows along the edges of woods and fields.
    const edge = new Uint8Array(cols * (j1 - j0 + 1));
    const R = G.tall.edgeRadius;
    const mark = (a: Aabb, inside: (x: number, z: number) => boolean) => {
      for (let j = Math.max(j0, Math.floor((a.minY - R + G.margin) * LAND_PER_UNIT)); j <= Math.min(j1, Math.ceil((a.maxY + R + G.margin) * LAND_PER_UNIT)); j++)
        for (let i = Math.max(i0, Math.floor((a.minX - R + G.margin) * LAND_PER_UNIT)); i <= Math.min(i1, Math.ceil((a.maxX + R + G.margin) * LAND_PER_UNIT)); i++)
          if (inside(i / LAND_PER_UNIT - G.margin, j / LAND_PER_UNIT - G.margin)) edge[(j - j0) * cols + i - i0] = 1;
    };
    for (const n of s.nodes) if (n.kind === 'tree') mark({ minX: n.x, minY: n.y, maxX: n.x, maxY: n.y }, (x, z) => (x - n.x) ** 2 + (z - n.y) ** 2 < R * R);
    for (const p of [...s.plots, ...foundLayouts(s).flatMap(({ layout }) => layout.plots)]) mark(aabbOfObb(p), (x, z) => obbPointDistance(p, [x, z]) < R);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i / LAND_PER_UNIT - G.margin;
        const z = j / LAND_PER_UNIT - G.margin;
        const o = (j * this.landW + i) * 4;
        this.landData[o] = terrainHeight(s.map, x, z);
        this.landData[o + 1] = Math.min(1, smoothstep(G.tall.from, G.tall.from + G.tall.range, fbm(x * 0.3, z * 0.3, 3, 47)) + edge[(j - j0) * cols + i - i0] * G.tall.edgeBonus);
        this.landData[o + 2] = smoothstep(G.flower.patchFrom, G.flower.patchFrom + 0.15, noise2(x * G.flower.patchScale, z * G.flower.patchScale, 83));
      }
  }

  private paintClear(s: GameState, box: Aabb): void {
    const i0 = Math.max(0, Math.floor((box.minX + G.margin) * CLEAR_PER_UNIT));
    const i1 = Math.min(this.clearW - 1, Math.ceil((box.maxX + G.margin) * CLEAR_PER_UNIT));
    const j0 = Math.max(0, Math.floor((box.minY + G.margin) * CLEAR_PER_UNIT));
    const j1 = Math.min(this.clearH - 1, Math.ceil((box.maxY + G.margin) * CLEAR_PER_UNIT));
    for (let j = j0; j <= j1; j++) this.clearData.fill(255, j * this.clearW + i0, j * this.clearW + Math.max(i0, i1 + 1));
    const cut = (a: Aabb, reach: number, distance: (x: number, z: number) => number) => {
      for (let j = Math.max(j0, Math.floor((a.minY - reach + G.margin) * CLEAR_PER_UNIT)); j <= Math.min(j1, Math.ceil((a.maxY + reach + G.margin) * CLEAR_PER_UNIT)); j++)
        for (let i = Math.max(i0, Math.floor((a.minX - reach + G.margin) * CLEAR_PER_UNIT)); i <= Math.min(i1, Math.ceil((a.maxX + reach + G.margin) * CLEAR_PER_UNIT)); i++)
          if (distance((i + 0.5) / CLEAR_PER_UNIT - G.margin, (j + 0.5) / CLEAR_PER_UNIT - G.margin) < reach) this.clearData[j * this.clearW + i] = 0;
    };
    for (const b of [...s.buildings, ...foundLayouts(s).flatMap(({ layout }) => layout.pieces.filter((p) => p.kind !== 'linden'))])
      cut(aabbOfObb(b), WALL_GAP, b.kind === 'green' ? (x, z) => beyondLawn(b, x, z) : 'shape' in b && b.shape ? (x, z) => Math.max(0, shapeDistance([x, z], b.shape!)) : (x, z) => obbPointDistance(b, [x, z]));
    // Only the trunk's foot: the wood's own floor is in the ground's map.
    const trunk = balance.nodes.treeClearance / 2;
    for (const n of s.nodes) if (n.kind === 'tree') cut({ minX: n.x, minY: n.y, maxX: n.x, maxY: n.y }, trunk, (x, z) => Math.hypot(x - n.x, z - n.y));
    // The vineyard slopes are dug ground, where they come within the meadow's reach.
    for (const p of vineyardPatchesFor(s))
      cut({ minX: p.x - PATCH.w / 2, minY: p.z - PATCH.d / 2, maxX: p.x + PATCH.w / 2, maxY: p.z + PATCH.d / 2 }, WALL_GAP, (x, z) =>
        Math.hypot(Math.max(0, Math.abs(x - p.x) - PATCH.w / 2), Math.max(0, Math.abs(z - p.z) - PATCH.d / 2)),
      );
  }
}
