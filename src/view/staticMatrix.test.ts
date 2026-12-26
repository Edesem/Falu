import { buildWater } from './waterSurface';
import { WITH_LAKE } from '../sim/testing/lakeGame';
// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { addBuilding } from '../sim/building';
import { terrainHeight } from '../sim/terrain';
import { freeze, refreeze } from './staticMatrix';
import { seat, buildGroundMesh } from './terrain';
import { buildSurroundings } from './ground';
import { buildTrees, buildRocks, buildPond } from './nature';
import { buildingModel, plotFences, type BuildingLook } from './buildings';
import { stoneModel, outcropModel } from './stones';
import { bushModel } from './bushes';
import { plantedModel } from './plantedTrees';
import { Meadow } from './grass';
import { makePerson } from './people';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };

/** A small tree of nodes with a transform on every level. */
function twig(): THREE.Group {
  const root = new THREE.Group();
  root.position.set(1, 2, 3);
  root.rotation.y = 0.5;
  const mid = new THREE.Group();
  mid.position.set(0, 1, 0);
  mid.scale.setScalar(2);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  leaf.position.set(0.5, 0, 0);
  mid.add(leaf);
  root.add(mid);
  return root;
}

const all = (o: THREE.Object3D) => {
  const list: THREE.Object3D[] = [];
  o.traverse((c) => list.push(c));
  return list;
};
const expectFrozen = (o: THREE.Object3D) => {
  for (const c of all(o)) expect(c.matrixAutoUpdate).toBe(false);
};
/** The world matrices after the next scene update must match a copy that was never frozen. */
function expectWorldMatricesLikeUnfrozen(frozen: THREE.Object3D, twin: THREE.Object3D) {
  const parent = new THREE.Group();
  parent.position.set(5, 0, -4);
  parent.add(frozen);
  const parent2 = new THREE.Group();
  parent2.position.set(5, 0, -4);
  parent2.add(twin);
  parent.updateMatrixWorld();
  parent2.updateMatrixWorld();
  const a = all(frozen);
  const b = all(twin);
  expect(a.length).toBe(b.length);
  a.forEach((o, i) => expect(o.matrixWorld.elements).toEqual(b[i].matrixWorld.elements));
}

describe('freeze', () => {
  it('stops automatic matrix updates on the whole subtree', () => {
    expectFrozen(freeze(twig()));
  });

  it('leaves world matrices as an unfrozen twin has them, also under a parent added later', () => {
    expectWorldMatricesLikeUnfrozen(freeze(twig()), twig());
  });

  it('keeps a frozen object where it was until it is refrozen', () => {
    const scene = new THREE.Scene();
    const o = freeze(twig());
    scene.add(o);
    scene.updateMatrixWorld();
    o.position.y = 10;
    scene.updateMatrixWorld();
    expect(o.matrixWorld.elements[13]).toBe(2);
    refreeze(o);
    scene.updateMatrixWorld();
    expect(o.matrixWorld.elements[13]).toBe(10);
  });

  it('refreeze leaves a dynamic object alone', () => {
    const o = twig();
    o.position.y = 7;
    refreeze(o);
    expect(o.matrix.elements[13]).toBe(0);
    o.updateMatrixWorld(true);
    expect(o.matrixWorld.elements[13]).toBe(7);
  });
});

describe('refreeze before the object has a parent', () => {
  it('still picks up a parent added afterwards', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    const obj = freeze(new THREE.Group());
    obj.position.set(20, 0, 20);
    seat(s.map, obj);
    const parent = new THREE.Group();
    parent.position.set(5, 0, -4);
    freeze(parent);
    // The parent is frozen and settled (like the view's containers), so only the child's own flag can make the next update reach it.
    parent.updateMatrixWorld();
    parent.add(obj);
    parent.updateMatrixWorld();
    expect(obj.matrixWorld.elements[12]).toBeCloseTo(25, 6);
    expect(obj.matrixWorld.elements[14]).toBeCloseTo(16, 6);
  });
});

describe('seat on a frozen object', () => {
  it('stands it on the new ground height after the land moved', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    const obj = freeze(new THREE.Group());
    obj.position.set(20, 0, 20);
    const scene = new THREE.Scene();
    scene.add(obj);
    seat(s.map, obj);
    scene.updateMatrixWorld();
    expect(obj.matrixWorld.elements[13]).toBeCloseTo(terrainHeight(s.map, 20, 20), 6);
    s.map.heights = s.map.heights!.map((h) => h + 1);
    seat(s.map, obj, 0.5);
    scene.updateMatrixWorld();
    expect(obj.matrixWorld.elements[13]).toBeCloseTo(terrainHeight(s.map, 20, 20) + 0.5, 6);
  });
});

describe('builders freeze what never moves', () => {
  const s = createInitialState(1, 'x', 'bare', WITH_LAKE);
  const node = (kind: 'stone' | 'outcrop' | 'bush' | 'tree') => ({ id: 3, kind, x: 5, y: 6, amount: 5, plantedOn: 0 });

  it('stones, outcrops, bushes and planted trees', () => {
    expectFrozen(stoneModel(node('stone')));
    expectFrozen(outcropModel(node('outcrop')));
    expectFrozen(bushModel(node('bush'), true));
    expectFrozen(plantedModel(5, node('tree'), s.map));
  });

  it('building models keep correct world matrices and plot fences are frozen', () => {
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
    const g = buildingModel(s, b, look);
    expectFrozen(g);
    expect(g.matrixWorld.elements[13]).toBeCloseTo(terrainHeight(s.map, 30, 30), 6);
    const scene = new THREE.Scene();
    scene.add(g);
    scene.updateMatrixWorld();
    expect(g.matrixWorld.elements[12]).toBeCloseTo(30, 6);
    expectFrozen(plotFences(s));
  });

  it('grass, trees, rocks, ground and surroundings', () => {
    expectFrozen(new Meadow(s).group);
    expectFrozen(buildTrees(s).group);
    expectFrozen(buildRocks(s));
    expectFrozen(buildGroundMesh(s.map, new THREE.MeshStandardMaterial()));
    const { hills, mountains } = buildSurroundings(s.map);
    expectFrozen(hills);
    expectFrozen(mountains);
  });

  it('the pond is frozen except the parts animate() moves', () => {
    const { group } = buildPond(s.map);
    const pads = group.getObjectByName('pads');
    const boat = group.getObjectByName('jetty')!.children.find((c) => (c as THREE.Mesh).isMesh && c.scale.x === 0.4)!;
    expect(pads).toBeDefined();
    expect(pads!.matrixAutoUpdate).toBe(true);
    expect(boat.matrixAutoUpdate).toBe(true);
    expect(group.matrixAutoUpdate).toBe(false);
    expect(buildWater(s.map).group.getObjectByName('water')!.matrixAutoUpdate).toBe(false);
    expect(group.getObjectByName('jetty')!.matrixAutoUpdate).toBe(false);
  });
});

describe('dynamic parts stay dynamic', () => {
  it('villagers and their limbs', () => {
    const p = makePerson({ id: 1, familyId: 1, name: 'A', age: 30, job: 'farmer', skills: {} }, 'romanian');
    for (const c of all(p)) expect(c.matrixAutoUpdate).toBe(true);
  });

  it('a badge under a frozen building still bobs', () => {
    const b = addBuilding(createInitialState(1, 'x', 'bare', WITH_LAKE), 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    const s = createInitialState(1, 'x', 'bare', WITH_LAKE);
    const g = buildingModel(s, { ...b, x: 30, y: 30 }, look);
    const holder = new THREE.Group();
    holder.position.y = 1.25;
    const icon = new THREE.Sprite();
    holder.add(icon);
    g.add(holder);
    const scene = new THREE.Scene();
    scene.add(g);
    scene.updateMatrixWorld();
    const y0 = icon.matrixWorld.elements[13];
    icon.position.y = 0.05;
    scene.updateMatrixWorld();
    expect(icon.matrixWorld.elements[13]).toBeCloseTo(y0 + 0.05, 6);
  });
});
