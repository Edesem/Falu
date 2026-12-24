// @vitest-environment jsdom
import * as THREE from 'three';
import { REGIONS } from '../sim/newGame';
import { createInitialState, type GameState } from '../sim/state';
import { naturalHeight } from '../sim/terrain';
import { buildTrees } from './nature';
import { buildVineyardSlopes, inVineyardPatch, vineyardPatches, vineyardPatchesFor, PATCH } from './vineyardSlopes';

const village = (region: string, seed = 1) => createInitialState(seed, 'T', 'village', { region: REGIONS.indexOf(region) });
let maros: GameState;
beforeAll(() => {
  maros = village('Maros-Küküllő');
});

const meshes = (group: THREE.Object3D) => {
  const out: THREE.InstancedMesh[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) out.push(o);
  });
  return out;
};
const named = (group: THREE.Object3D, name: string) => meshes(group).find((m) => m.name === name)!;
/** Where each drawn instance stands. */
const spots = (mesh: THREE.InstancedMesh) => {
  const m = new THREE.Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });
};

describe('where the vineyard slopes lie', () => {
  it('is the same for the same map', () => {
    expect(vineyardPatches(maros.map, 10)).toEqual(vineyardPatches(structuredClone(maros.map), 10));
  });

  it('keeps off the playable map and off each other, on slopes that face south', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { map } = village('Maros-Küküllő', seed);
      const patches = vineyardPatches(map, 10);
      expect(patches.length, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      for (const [i, p] of patches.entries()) {
        const off = p.x + PATCH.w / 2 < 0 || p.x - PATCH.w / 2 > map.width || p.z + PATCH.d / 2 < 0 || p.z - PATCH.d / 2 > map.height;
        expect(off, `seed ${seed} patch ${i} is on the map`).toBe(true);
        expect(naturalHeight(map, p.x, p.z + PATCH.d / 2)).toBeLessThan(naturalHeight(map, p.x, p.z - PATCH.d / 2));
        for (const q of patches.slice(i + 1)) expect(Math.abs(p.x - q.x) >= PATCH.w || Math.abs(p.z - q.z) >= PATCH.d).toBe(true);
      }
    }
  });

  it('is nowhere in another region, or in a village from before regions had rules', () => {
    expect(vineyardPatchesFor(village('Kalotaszeg'))).toEqual([]);
    const old = structuredClone(maros);
    old.folkRegion = undefined;
    expect(vineyardPatchesFor(old)).toEqual([]);
    expect(meshes(buildVineyardSlopes(old).group)).toEqual([]);
  });
});

describe('the vines on the slopes', () => {
  it('stand inside their patches, at the height of the land', () => {
    const patches = vineyardPatchesFor(maros);
    const stakes = spots(named(buildVineyardSlopes(maros).group, 'vine-stakes'));
    expect(stakes.length).toBeGreaterThan(100 * patches.length);
    for (const p of stakes) {
      expect(inVineyardPatch(patches, p.x, p.z)).toBe(true);
      expect(p.y).toBeCloseTo(naturalHeight(maros.map, p.x, p.z), 3);
    }
  });

  it('are bare in winter and leafy the rest of the year', () => {
    const vines = buildVineyardSlopes(maros);
    const leaves = named(vines.group, 'vine-leaves');
    vines.setSeason('winter');
    expect(leaves.visible).toBe(false);
    vines.setSeason('autumn');
    expect(leaves.visible).toBe(true);
  });

  it('are not drawn on land still under the fog', () => {
    const vines = buildVineyardSlopes(maros);
    const all = named(vines.group, 'vine-stakes').count;
    vines.applyFog(() => false);
    for (const mesh of meshes(vines.group)) expect(mesh.count, mesh.name).toBe(0);
    vines.applyFog(() => true);
    expect(named(vines.group, 'vine-stakes').count).toBe(all);
  });

  it('have no hill tree among them, and leave every other tree where it was', () => {
    const trunks = (s: GameState) => spots(meshes(buildTrees(s).group).find((m) => m.geometry.type === 'CylinderGeometry')!).map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`);
    const patches = vineyardPatchesFor(maros);
    const bare = structuredClone(maros);
    bare.folkRegion = undefined;
    const before = trunks(bare);
    const kept = before.filter((k) => {
      const [x, z] = k.split(',').map(Number);
      const onMap = x >= 0 && z >= 0 && x <= maros.map.width && z <= maros.map.height;
      return onMap || !inVineyardPatch(patches, x, z);
    });
    expect(kept.length).toBeLessThan(before.length);
    expect(trunks(maros)).toEqual(kept);
  });
});
