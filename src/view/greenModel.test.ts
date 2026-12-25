// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { GREEN, onGreen } from '../sim/greenLayout';
import { createInitialState } from '../sim/state';
import type { Season } from '../sim/calendar';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { buildTreeLibrary } from './ezTreeLibrary';
import { FestivalDecorations } from './festivalDecor';
import { dressGreen } from './greenDress';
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

describe('the May tree', () => {
  afterEach(() => setPlantedTreeLibrary(null));

  it('is a birch from the tree models: tall, bare below, leafy at the top, and hung with ribbons', async () => {
    const lib = buildTreeLibrary(await import('@dgreenheck/ez-tree'), 1);
    setPlantedTreeLibrary(lib);
    const tree = dressGreen('may', {}).getObjectByName('mayTree')!;
    tree.updateMatrixWorld(true);
    const of = (shape: THREE.BufferGeometry) => bounds(meshes(tree).find((m) => m.geometry === shape)!);
    const [wood, leaves] = [of(lib.mayBirch.branches), of(lib.mayBirch.leaves)];
    // Well over the linden, and bare for more than half its height.
    expect(leaves.max.y).toBeGreaterThan(2.2);
    expect(wood.min.y).toBeLessThan(0.02);
    expect(leaves.min.y).toBeGreaterThan(leaves.max.y * 0.55);
    expect(leaves.max.x - leaves.min.x).toBeLessThan(1.3);
    // White bark, which no other tree in the game has.
    expect((lib.mayBirch.bark as THREE.MeshPhongMaterial).map).not.toBe((lib.linden.bark as THREE.MeshPhongMaterial).map);
    const ribbons = tree.getObjectByName('ribbons') as THREE.Mesh;
    const colours = new Set(Array.from({ length: ribbons.geometry.attributes.color.count }, (_, i) => ribbons.geometry.attributes.color.getX(i).toFixed(3) + ribbons.geometry.attributes.color.getZ(i).toFixed(3)));
    expect(colours.size).toBeGreaterThanOrEqual(6);
    expect(bounds(ribbons).min.y).toBeGreaterThan(1);
  }, 60_000);

  it('is a plain birch until the tree models load, and is raised again when they have', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, () => 0);
    const green = { id: 1, x: 0, y: 0, rot: 0, w: 3, h: 3 };
    decor.update('may', green, 3);
    const before = decor.group!;
    expect(bounds(before.getObjectByName('mayTree')!).max.y).toBeGreaterThan(2.2);
    const shape = () => new THREE.BoxGeometry();
    const model = { branches: shape(), leaves: shape(), bark: new THREE.MeshPhongMaterial(), leaf: new THREE.MeshPhongMaterial() };
    setPlantedTreeLibrary({ linden: model, mayBirch: model } as never);
    decor.update('may', green, 3);
    expect(decor.group).not.toBe(before);
  });
});
