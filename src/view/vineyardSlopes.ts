/**
 * The vineyard slopes of a wine region: rows of vines on the south-facing hills round the map. They are scenery only,
 * outside the playable ground, so they block nothing and nobody takes them for the village's own vineyard.
 * Laid out from the map seed, so nothing is saved.
 */
import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import { REGION_PRESETS } from '../sim/newGame';
import { createRng } from '../sim/rng';
import type { GameState } from '../sim/state';
import { naturalHeight, terrainHeight } from '../sim/terrain';
import { surroundScale } from './ground';
import { VINE_EARTH, VINE_LEAVES } from './looks';
import { mat } from './materials';

/** The ground one patch of vines takes: `w` along x, `d` along z. */
export const PATCH = { w: 9, d: 5 };
/** How far outside the map a patch's middle may lie. */
const REACH = { near: 4, far: 12 };
/** Vines want a slope: not flat, not a cliff, and this much of its fall toward the south. */
const SLOPE = { min: 0.15, max: 1, south: 0.7 };
const ROW_GAP = 0.6;
const VINE_GAP = 0.45;
const STAKE = 0.26;

export interface Patch {
  x: number;
  z: number;
}

/** Whether the land at a point falls gently enough toward the south (+z). */
function sunny(map: GameMap, x: number, z: number): boolean {
  const e = 0.5;
  const gx = (naturalHeight(map, x + e, z) - naturalHeight(map, x - e, z)) / (2 * e);
  const gz = (naturalHeight(map, x, z + e) - naturalHeight(map, x, z - e)) / (2 * e);
  const slope = Math.hypot(gx, gz);
  return slope >= SLOPE.min && slope <= SLOPE.max && -gz >= SLOPE.south * slope;
}

/** Up to `count` patches (more on a larger map) on sunny ground round the map, none touching it or another. */
export function vineyardPatches(map: GameMap, count: number): Patch[] {
  const { width, height } = map;
  const hw = PATCH.w / 2;
  const hd = PATCH.d / 2;
  const candidates: Patch[] = [];
  for (let x = -REACH.far; x <= width + REACH.far; x++) {
    for (let z = -REACH.far; z <= height + REACH.far; z++) {
      const out = Math.hypot(Math.max(0, -x, x - width), Math.max(0, -z, z - height));
      if (out < REACH.near || out > REACH.far) continue;
      if (x + hw >= 0 && x - hw <= width && z + hd >= 0 && z - hd <= height) continue;
      if ([[0, 0], [-4, -2.5], [4, -2.5], [-4, 2.5], [4, 2.5]].every(([dx, dz]) => sunny(map, x + dx, z + dz))) candidates.push({ x, z });
    }
  }
  const rnd = createRng((map.seed ?? 0) + 6101);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const most = Math.round(count * surroundScale(map));
  const patches: Patch[] = [];
  for (const c of candidates) {
    if (patches.length >= most) break;
    // A unit of grass at least between neighbours.
    if (patches.every((p) => Math.abs(p.x - c.x) >= PATCH.w + 1 || Math.abs(p.z - c.z) >= PATCH.d + 1)) patches.push(c);
  }
  return patches;
}

/** The village's vineyard slopes: none outside a region that has them. */
export function vineyardPatchesFor(state: GameState): Patch[] {
  const count = state.folkRegion === undefined ? undefined : REGION_PRESETS[state.folkRegion]?.vineSlopes;
  return count ? vineyardPatches(state.map, count) : [];
}

export function inVineyardPatch(patches: Patch[], x: number, z: number): boolean {
  return patches.some((p) => Math.abs(x - p.x) <= PATCH.w / 2 && Math.abs(z - p.z) <= PATCH.d / 2);
}

export function buildVineyardSlopes(state: GameState): {
  group: THREE.Group;
  setSeason: (season: Season) => void;
  /** Draws only the vines on explored ground, as the trees are. */
  applyFog: (seen: (x: number, z: number) => boolean) => void;
} {
  const group = new THREE.Group();
  group.name = 'vineyard-slopes';
  const patches = vineyardPatchesFor(state);
  if (!patches.length) return { group, setSeason: () => {}, applyFog: () => {} };

  const { map } = state;
  const vines: { x: number; z: number; foot: THREE.Vector3; lie: THREE.Quaternion }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const rows = Math.floor(PATCH.d / ROW_GAP);
  const perRow = Math.floor(PATCH.w / VINE_GAP);
  for (const p of patches) {
    for (let row = 0; row < rows; row++) {
      const z = p.z - PATCH.d / 2 + (row + 0.5) * (PATCH.d / rows);
      for (let i = 0; i < perRow; i++) {
        const x = p.x - PATCH.w / 2 + (i + 0.5) * (PATCH.w / perRow);
        const normal = new THREE.Vector3(
          terrainHeight(map, x - 0.2, z) - terrainHeight(map, x + 0.2, z),
          0.4,
          terrainHeight(map, x, z - 0.2) - terrainHeight(map, x, z + 0.2),
        ).normalize();
        vines.push({ x, z, foot: new THREE.Vector3(x, terrainHeight(map, x, z), z), lie: new THREE.Quaternion().setFromUnitVectors(up, normal) });
      }
    }
  }

  const earthMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
  const part = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(geometry, material, vines.length);
    mesh.name = name;
    mesh.receiveShadow = true;
    // The patches ring the whole map, so there is nothing to cull.
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const stakes = part('vine-stakes', new THREE.BoxGeometry(0.016, STAKE, 0.016).translate(0, STAKE / 2, 0), mat('#7a5a38'));
  const leaves = part('vine-leaves', new THREE.IcosahedronGeometry(0.085, 0).translate(0, STAKE - 0.05, 0), leafMat);
  const earth = part('vine-earth', new THREE.BoxGeometry(PATCH.w / perRow, 0.01, 0.16).translate(0, 0.01, 0), earthMat);

  const m = new THREE.Matrix4();
  const straight = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const applyFog = (seen: (x: number, z: number) => boolean) => {
    const live = vines.filter((v) => seen(v.x, v.z));
    live.forEach((v, i) => {
      m.compose(v.foot, straight, one);
      stakes.setMatrixAt(i, m);
      leaves.setMatrixAt(i, m);
      // The dug strip lies along the slope, or it would cut into the hill on one side and hang over it on the other.
      earth.setMatrixAt(i, m.compose(v.foot, v.lie, one));
    });
    for (const mesh of [stakes, leaves, earth]) {
      mesh.count = live.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  const setSeason = (season: Season) => {
    const leaf = VINE_LEAVES[season];
    leaves.visible = leaf !== null;
    if (leaf) leafMat.color.set(leaf);
    earthMat.color.set(VINE_EARTH[season]);
  };
  applyFog(() => true);
  setSeason('spring');
  return { group, setSeason, applyFog };
}
