// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { addBuilding } from '../sim/building';
import { disposeScene } from './disposeScene';
import { box, geo, mat, texture, vertexColoured, markShared, isShared } from './materials';
import { buildSurroundings } from './ground';
import { buildingModel, litGlass, fonoGlass, type BuildingLook } from './buildings';
import { stoneModel } from './stones';
import { grassMaterial } from './grass';
import { swayMaterial, swayDepthMaterial } from './crops';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** Counts 'dispose' events on resources. */
function watch(...resources: THREE.EventDispatcher<{ dispose: object }>[]) {
  const counts = new Map<object, number>();
  for (const r of resources) {
    counts.set(r, 0);
    r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
  }
  return (r: object) => counts.get(r);
}

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };

describe('markShared', () => {
  it('registers a resource and hands it back', () => {
    const g = new THREE.BufferGeometry();
    expect(isShared(g)).toBe(false);
    expect(markShared(g)).toBe(g);
    expect(isShared(g)).toBe(true);
  });

  it('knows what mat(), geo(), box(), texture() and vertexColoured() hand out', () => {
    const m = mat('#123456');
    expect(isShared(m)).toBe(true);
    expect(isShared(vertexColoured(m))).toBe(true);
    expect(isShared(geo('k', () => new THREE.BufferGeometry()))).toBe(true);
    expect(isShared(box(1, 2, 3))).toBe(true);
    expect(isShared(texture('plaster'))).toBe(true);
    expect(isShared(litGlass)).toBe(true);
    expect(isShared(fonoGlass)).toBe(true);
    expect(isShared(grassMaterial('summer'))).toBe(true);
    expect(isShared(swayMaterial('t', '#fff', 0.2))).toBe(true);
    expect(isShared(swayDepthMaterial(0.2))).toBe(true);
  });
});

describe('disposeScene', () => {
  it('disposes owned geometry, material, map, depth material and owned textures', () => {
    const geometry = new THREE.BoxGeometry();
    const map = new THREE.Texture();
    const extra = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const depth = new THREE.MeshDepthMaterial();
    const material = new THREE.MeshStandardMaterial({ map });
    material.userData.ownedTextures = [extra];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.customDepthMaterial = depth;
    const root = new THREE.Group();
    root.add(mesh);
    const count = watch(geometry, material, map, extra, depth);
    disposeScene(root);
    for (const r of [geometry, material, map, extra, depth]) expect(count(r)).toBe(1);
  });

  it('disposes each resource once even when many meshes share it, and handles material arrays', () => {
    const geometry = new THREE.BoxGeometry();
    const a = new THREE.MeshBasicMaterial();
    const b = new THREE.MeshBasicMaterial();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry, [a, b]), new THREE.Mesh(geometry, a));
    const count = watch(geometry, a, b);
    disposeScene(root);
    expect([count(geometry), count(a), count(b)]).toEqual([1, 1, 1]);
  });

  it('frees an instanced mesh', () => {
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    const count = watch(inst);
    disposeScene(inst);
    expect(count(inst)).toBe(1);
  });

  it('leaves shared geometry, materials and textures alone, textures included', () => {
    const m = mat('#abcdef', { map: 'plaster' });
    const g = box(4, 5, 6);
    const tex = texture('plaster');
    const root = new THREE.Group();
    root.add(new THREE.Mesh(g, m), new THREE.Mesh(g, vertexColoured(m)), new THREE.Mesh(g, litGlass));
    root.add(new THREE.Mesh(g, grassMaterial('summer')), new THREE.Mesh(g, swayMaterial('t', '#fff', 0.2)));
    const sway = new THREE.Mesh(g, m);
    sway.customDepthMaterial = swayDepthMaterial(0.2);
    root.add(sway);
    const count = watch(m, g, tex, vertexColoured(m), litGlass, grassMaterial('summer'), swayMaterial('t', '#fff', 0.2), swayDepthMaterial(0.2));
    disposeScene(root);
    for (const r of [m, g, tex, vertexColoured(m), litGlass, grassMaterial('summer'), swayMaterial('t', '#fff', 0.2), swayDepthMaterial(0.2)]) expect(count(r)).toBe(0);
  });

  it('frees an owned material but not the shared texture it holds', () => {
    const plaster = texture('plaster');
    const soft = texture('soft');
    const lit = new THREE.MeshStandardMaterial({ map: plaster });
    const puff = new THREE.SpriteMaterial({ map: soft });
    const root = new THREE.Group();
    root.add(new THREE.Mesh(box(1, 1, 1), lit), new THREE.Sprite(puff));
    const count = watch(lit, puff, plaster, soft);
    disposeScene(root);
    expect([count(lit), count(puff)]).toEqual([1, 1]);
    expect([count(plaster), count(soft)]).toEqual([0, 0]);
  });

  it('frees the shadow map of a shadow-casting light', () => {
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const spy = vi.spyOn(sun.shadow, 'dispose');
    const scene = new THREE.Scene();
    scene.add(sun, new THREE.HemisphereLight());
    disposeScene(scene);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('leaves the shared geometry of a sprite alone but frees its own material', () => {
    const material = new THREE.SpriteMaterial();
    const sprite = new THREE.Sprite(material);
    const count = watch(sprite.geometry, material);
    disposeScene(sprite);
    expect(count(sprite.geometry)).toBe(0);
    expect(count(material)).toBe(1);
  });

  it('frees the hills: geometry, material, grain texture and the baked colour texture', () => {
    const s = createInitialState(1, 'x');
    const { hills, mountains, hillColors } = buildSurroundings(s.map);
    const material = hills.material as THREE.MeshStandardMaterial;
    const root = new THREE.Group();
    root.add(hills, mountains);
    const count = watch(hills.geometry, material, material.map!, hillColors!.texture, mountains.geometry, mountains.material as THREE.Material);
    disposeScene(root);
    for (const r of [hills.geometry, material, material.map!, hillColors!.texture, mountains.geometry, mountains.material]) expect(count(r)).toBe(1);
  });

  it('frees the ground material the hills share with the ground just once', () => {
    const s = createInitialState(1, 'x');
    const shared = new THREE.MeshStandardMaterial();
    const { hills, mountains, hillColors } = buildSurroundings(s.map, shared);
    // The ground's own material tints itself, so the hills bake no colours of their own.
    expect(hillColors).toBeUndefined();
    const ground = new THREE.Mesh(box(1, 1, 1), shared);
    const root = new THREE.Group();
    root.add(ground, hills, mountains);
    const count = watch(shared);
    disposeScene(root);
    expect(count(shared)).toBe(1);
  });

  it('leaves materials that models share live, so a model built afterwards still works', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    const first = new THREE.Group();
    first.add(buildingModel(s, b, look), stoneModel({ id: 1, kind: 'stone', x: 3, y: 3, amount: 5 }));
    const mats: THREE.Material[] = [];
    first.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) mats.push(m);
    });
    const count = watch(...new Set(mats));
    disposeScene(first);
    const second = buildingModel(s, b, look);
    second.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) expect(count(m) ?? 0).toBe(0);
    });
  });
});
