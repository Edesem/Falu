// @vitest-environment jsdom
HTMLCanvasElement.prototype.getContext = (() => null) as never;
import * as THREE from 'three';
import { mergeStatic } from './mergeStatic';
import { mat } from './materials';

const boxGeo = () => new THREE.BoxGeometry(1, 1, 1);
const meshes = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh);
  });
  return out;
};
const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
};
const bounds = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true);

describe('mergeStatic', () => {
  it('merges meshes sharing a material and keeps world-space geometry', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    const sub = new THREE.Group();
    sub.position.set(2, 0, 0);
    sub.rotation.y = 0.7;
    root.add(sub);
    add(root, boxGeo(), mat, 0, 0, 0);
    add(sub, boxGeo(), mat, 1, 2, 3);
    add(sub, boxGeo(), mat, -1, 0.5, 0);
    root.position.set(5, 1, -4);
    root.rotation.y = 1.1;
    root.updateMatrixWorld(true);
    const before = bounds(root);
    const verts = 3 * 24;
    mergeStatic(root);
    const ms = meshes(root);
    expect(ms).toHaveLength(1);
    expect(ms[0].geometry.getAttribute('position').count).toBe(verts);
    root.updateMatrixWorld(true);
    const after = bounds(root);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-4);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-4);
  });

  it('keeps separate meshes for different materials and shadow flags', () => {
    const root = new THREE.Group();
    const a = new THREE.MeshStandardMaterial();
    const b = new THREE.MeshStandardMaterial();
    const flagged = (mat: THREE.Material, x: number, cast: boolean, receive: boolean) => {
      const m = add(root, boxGeo(), mat, x);
      m.castShadow = cast;
      m.receiveShadow = receive;
    };
    // Four groups of two: a cast+receive, a cast only, a receive only, b cast+receive.
    flagged(a, 0, true, true);
    flagged(a, 1, true, true);
    flagged(a, 2, true, false);
    flagged(a, 3, true, false);
    flagged(a, 4, false, true);
    flagged(a, 5, false, true);
    flagged(b, 6, true, true);
    flagged(b, 7, true, true);
    mergeStatic(root);
    const ms = meshes(root);
    expect(ms).toHaveLength(4);
    expect(new Set(ms.map((m) => `${(m.material as THREE.Material).uuid}|${m.castShadow}|${m.receiveShadow}`)).size).toBe(4);
  });

  it('leaves instanced meshes, sprites and custom depth materials in place', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    add(root, boxGeo(), mat);
    add(root, boxGeo(), mat, 1, 0, 0);
    const inst = new THREE.InstancedMesh(boxGeo(), mat, 2);
    root.add(inst);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
    root.add(sprite);
    const d1 = add(root, boxGeo(), mat, 2, 0, 0);
    d1.customDepthMaterial = new THREE.MeshDepthMaterial();
    const d2 = add(root, boxGeo(), mat, 3, 0, 0);
    d2.customDepthMaterial = new THREE.MeshDepthMaterial();
    mergeStatic(root);
    expect(root.children).toContain(inst);
    expect(root.children).toContain(sprite);
    expect(root.children).toContain(d1);
    expect(root.children).toContain(d2);
    expect(root.children).toHaveLength(5);
  });

  it('leaves a mirrored mesh unmerged', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    add(root, boxGeo(), mat);
    add(root, boxGeo(), mat, 1, 0, 0);
    const mirrored = add(root, boxGeo(), mat, 2, 0, 0);
    mirrored.scale.set(-1, 1, 1);
    add(root, boxGeo(), mat, 3, 0, 0).scale.set(-1, 1, 1);
    mergeStatic(root);
    expect(root.children).toContain(mirrored);
    expect(root.children).toHaveLength(3);
  });

  it('does not modify or dispose the shared source geometry', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    const shared = boxGeo();
    const copy = Array.from(shared.getAttribute('position').array);
    let disposed = false;
    shared.addEventListener('dispose', () => (disposed = true));
    add(root, shared, mat, 4, 5, 6);
    add(root, shared, mat, -4, 5, 6);
    mergeStatic(root);
    expect(Array.from(shared.getAttribute('position').array)).toEqual(copy);
    expect(disposed).toBe(false);
    expect(meshes(root)[0].geometry).not.toBe(shared);
  });

  it('keeps the root transform and userData, and tags merged meshes as owning their geometry', () => {
    const root = new THREE.Group();
    root.position.set(1, 2, 3);
    root.rotation.y = 0.5;
    root.userData = { buildingId: 7, smoke: [1, 2, 3] };
    const mat = new THREE.MeshStandardMaterial();
    add(root, boxGeo(), mat);
    add(root, boxGeo(), mat, 1, 0, 0);
    mergeStatic(root);
    expect(root.position.toArray()).toEqual([1, 2, 3]);
    expect(root.rotation.y).toBe(0.5);
    expect(root.userData).toEqual({ buildingId: 7, smoke: [1, 2, 3] });
    const m = meshes(root)[0];
    expect(m.userData.ownGeometry).toBe(true);
    expect(m.position.toArray()).toEqual([0, 0, 0]);
    expect(m.geometry.boundingSphere).not.toBeNull();
    expect(m.geometry.boundingBox).not.toBeNull();
  });

  it('removes groups emptied by merging but keeps those with unmergeable children', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    const empty = new THREE.Group();
    const nested = new THREE.Group();
    empty.add(nested);
    add(nested, boxGeo(), mat);
    add(nested, boxGeo(), mat, 1, 0, 0);
    const kept = new THREE.Group();
    const inst = new THREE.InstancedMesh(boxGeo(), mat, 1);
    kept.add(inst);
    add(kept, boxGeo(), mat);
    root.add(empty, kept);
    mergeStatic(root);
    expect(root.children).not.toContain(empty);
    expect(root.children).toContain(kept);
    expect(kept.children).toContain(inst);
    expect(root.children).toHaveLength(2); // kept + merged mesh
  });
});

describe('mergeStatic colour baking', () => {
  // Textures need a canvas; mat() with no map never asks for one.
  it('merges mat() materials of different colours into one vertex-coloured mesh', () => {
    const root = new THREE.Group();
    add(root, boxGeo(), mat('#ff0000'));
    add(root, boxGeo(), mat('#0000ff'), 1, 0, 0);
    mergeStatic(root);
    const ms = meshes(root);
    expect(ms).toHaveLength(1);
    expect((ms[0].material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    const color = ms[0].geometry.getAttribute('color');
    expect(color.itemSize).toBe(3);
    expect(color.count).toBe(48);
    const red = new THREE.Color('#ff0000');
    const blue = new THREE.Color('#0000ff');
    expect([color.getX(0), color.getY(0), color.getZ(0)]).toEqual([red.r, red.g, red.b].map(Math.fround));
    expect([color.getX(24), color.getY(24), color.getZ(24)]).toEqual([blue.r, blue.g, blue.b].map(Math.fround));
  });

  it('never bakes hand-made materials', () => {
    const root = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: '#2c3a4a' });
    add(root, boxGeo(), glass);
    add(root, boxGeo(), glass, 1, 0, 0);
    add(root, boxGeo(), mat('#ff0000'), 2, 0, 0);
    add(root, boxGeo(), new THREE.MeshStandardMaterial({ color: '#ff0000' }), 3, 0, 0);
    mergeStatic(root);
    const glassMesh = meshes(root).find((m) => m.material === glass)!;
    expect(glassMesh.geometry.getAttribute('color')).toBeUndefined();
    expect(meshes(root)).toHaveLength(3);
  });

  it('does not merge materials that differ in roughness or side', () => {
    const root = new THREE.Group();
    add(root, boxGeo(), mat('#ff0000'));
    add(root, boxGeo(), mat('#ff0000', { rough: 0.2 }), 1, 0, 0);
    add(root, boxGeo(), mat('#ff0000', { side: THREE.DoubleSide }), 2, 0, 0);
    mergeStatic(root);
    expect(meshes(root)).toHaveLength(3);
  });

  it('does not merge a textured mat() with an untextured one', () => {
    const root = new THREE.Group();
    add(root, boxGeo(), mat('#ffffff', { map: 'plaster' }));
    add(root, boxGeo(), mat('#ffffff'), 1, 0, 0);
    mergeStatic(root);
    expect(meshes(root)).toHaveLength(2);
  });
});

describe('mergeStatic leaves special meshes alone', () => {
  const twoPlus = (tweak: (m: THREE.Mesh) => void) => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    const a = add(root, boxGeo(), material);
    const b = add(root, boxGeo(), material, 1, 0, 0);
    add(root, boxGeo(), material, 2, 0, 0);
    add(root, boxGeo(), material, 3, 0, 0);
    tweak(a);
    tweak(b);
    mergeStatic(root);
    return { root, a, b };
  };

  it('keeps meshes that own their geometry, which would otherwise leak', () => {
    const { root, a, b } = twoPlus((m) => (m.userData.ownGeometry = true));
    expect(root.children).toContain(a);
    expect(root.children).toContain(b);
  });

  it('keeps hidden meshes', () => {
    const { root, a, b } = twoPlus((m) => (m.visible = false));
    expect(root.children).toContain(a);
    expect(root.children).toContain(b);
  });

  it('keeps meshes on another layer', () => {
    const { root, a, b } = twoPlus((m) => m.layers.set(2));
    expect(root.children).toContain(a);
    expect(root.children).toContain(b);
  });

  it('keeps meshes with a render order or without frustum culling', () => {
    const order = twoPlus((m) => (m.renderOrder = 3));
    expect(order.root.children).toContain(order.a);
    const cull = twoPlus((m) => (m.frustumCulled = false));
    expect(cull.root.children).toContain(cull.a);
  });
});

describe('mergeStatic skips special subtrees', () => {
  const underGroup = (tweak: (g: THREE.Group) => void) => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    const sub = new THREE.Group();
    const inner = new THREE.Group();
    sub.add(inner);
    root.add(sub);
    const a = add(inner, boxGeo(), material);
    const b = add(inner, boxGeo(), material, 1, 0, 0);
    add(root, boxGeo(), material, 2, 0, 0);
    add(root, boxGeo(), material, 3, 0, 0);
    tweak(sub);
    mergeStatic(root);
    return { root, sub, inner, a, b };
  };

  it.each([
    ['hidden', (g: THREE.Group) => (g.visible = false)],
    ['on another layer', (g: THREE.Group) => g.layers.set(2)],
    ['with a render order', (g: THREE.Group) => (g.renderOrder = 2)],
  ])('keeps meshes under a group that is %s', (_name, tweak) => {
    const { root, sub, inner, a, b } = underGroup(tweak);
    expect(root.children).toContain(sub);
    expect(inner.children).toEqual([a, b]);
  });
});

describe('mergeStatic merge units', () => {
  it('keeps a marked subtree in place with its own meshes and position', () => {
    const root = new THREE.Group();
    const m = mat('#aa3322');
    add(root, boxGeo(), m, 0, 0, 0);
    add(root, boxGeo(), m, 1, 0, 0);
    const unit = new THREE.Group();
    unit.userData.mergeUnit = true;
    unit.position.set(3, 1, 0);
    root.add(unit);
    add(unit, boxGeo(), m, 0, 1, 0);
    add(unit, boxGeo(), m, 0, 2, 0);
    mergeStatic(root);
    expect(unit.parent).toBe(root);
    expect(unit.position.toArray()).toEqual([3, 1, 0]);
    expect(meshes(unit)).toHaveLength(2);
    expect(root.children.filter((c) => (c as THREE.Mesh).isMesh)).toHaveLength(1);
  });

  it('merges the meshes of a marked group when it is the root', () => {
    const unit = new THREE.Group();
    unit.userData.mergeUnit = true;
    unit.position.set(3, 1, 0);
    const m = mat('#aa3322');
    add(unit, boxGeo(), m, 0, 1, 0);
    add(unit, boxGeo(), m, 0, 2, 0);
    mergeStatic(unit);
    expect(meshes(unit)).toHaveLength(1);
    expect(unit.position.toArray()).toEqual([3, 1, 0]);
  });
});
