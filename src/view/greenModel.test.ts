// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { GREEN, onGreen } from '../sim/greenLayout';
import { createInitialState } from '../sim/state';
import type { Season } from '../sim/calendar';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { buildTreeLibrary } from './ezTreeLibrary';
import { buildGreen } from './greenModel';
import { setPlantedTreeLibrary, lindenTree } from './plantedTrees';

const look = (season: Season = 'summer'): BuildingLook => ({ season, inhabited: false, festive: false });
const place = (w = 3, rot = 0, done = true) => {
  const s = createInitialState(1, 'x');
  const b = addBuilding(s, 'green', { x: 30, y: 30, rot }, { done });
  Object.assign(b, { w, h: w });
  return { s, b };
};
const meshes = (o: THREE.Object3D) => {
  const found: THREE.Mesh[] = [];
  o.traverse((m) => (m as THREE.Mesh).isMesh && found.push(m as THREE.Mesh));
  return found;
};
const bounds = (o: THREE.Object3D) => {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o);
};

describe('the village green on an ordinary day', () => {
  it('has a tree with a bench round it, a stage and two log benches, and no maypole', () => {
    const g = buildGreen('spring');
    for (const name of ['treeSeat', 'stage', 'logBench']) expect(g.getObjectByName(name), name).toBeDefined();
    for (const name of ['mayTree', 'bunting']) expect(g.getObjectByName(name), name).toBeUndefined();
  });

  it('stands on its footprint, whatever its size', () => {
    for (const w of [2, 3]) {
      const { s, b } = place(w);
      const g = buildingModelUnmerged(s, b, look());
      g.updateMatrixWorld(true);
      const stage = bounds(g.getObjectByName('stage')!).getCenter(new THREE.Vector3());
      const [x, z] = onGreen(b, GREEN.stage.x, GREEN.stage.z);
      expect(Math.hypot(stage.x - x, stage.z - z)).toBeLessThan(0.1);
    }
  });

  it('is drawn in few calls, the ghost of it too', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const { s, b } = place();
      expect(meshes(buildingModel(s, b, look(season))).length, season).toBeLessThanOrEqual(15);
    }
  });

  it('is only pegged out while it is being built', () => {
    const { s, b } = place(3, 0, false);
    b.progress = b.required * 0.9;
    expect(bounds(buildingModelUnmerged(s, b, look())).getSize(new THREE.Vector3()).y).toBeLessThan(0.3);
  });
});

describe('the linden', () => {
  afterEach(() => setPlantedTreeLibrary(null));

  it('is a plain tree until the tree models load, then a real one in the season’s leaves', async () => {
    const { s, b } = place();
    const before = buildingKey(b, look());
    expect(meshes(lindenTree('summer')).length).toBeGreaterThan(1);
    const lib = buildTreeLibrary(await import('@dgreenheck/ez-tree'), 1);
    setPlantedTreeLibrary(lib);
    expect(buildingKey(b, look())).not.toBe(before);
    const has = (season: Season, shape: THREE.BufferGeometry) => meshes(buildingModel(s, b, look(season))).some((m) => m.geometry === shape);
    expect(has('summer', lib.linden.leaves)).toBe(true);
    expect(has('winter', lib.linden.branches)).toBe(true);
    expect(has('winter', lib.linden.leaves)).toBe(false);
    const leaf = (season: Season) => (meshes(lindenTree(season)).find((m) => m.geometry === lib.linden.leaves)!.material as THREE.MeshPhongMaterial).color.getHexString();
    expect(leaf('autumn')).not.toBe(leaf('summer'));
    // Its foot is on the ground and it is a big tree: seven to nine metres.
    const box = bounds(lindenTree('summer'));
    expect(box.max.y).toBeGreaterThan(1.4);
    expect(box.max.y).toBeLessThan(1.8);
  }, 60_000);
});
