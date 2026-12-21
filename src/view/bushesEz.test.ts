// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { buildBushLibrary, type BushLibrary } from './ezTreeLibrary';
import { BERRY_RADIUS, bushKey, bushModel, setBushLibrary } from './bushes';
import { disposeScene } from './disposeScene';

/** Vertices drawn by a bush model's own meshes (not the pick volume), for budgets. */
function bushVertices(g: THREE.Object3D): number {
  let v = 0;
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible && o.name.startsWith('bush-') && o.name !== 'bush-pick') v += o.geometry.attributes.position.count;
  });
  return v;
}
const meshNamed = (g: THREE.Object3D, name: string) => g.getObjectByName(name) as THREE.Mesh;
const onDispose = (r: THREE.EventDispatcher<{ dispose: object }>) => {
  const seen = { disposed: false };
  r.addEventListener('dispose', () => (seen.disposed = true));
  return seen;
};

const D = balance.daysPerSeason;
const FULL = balance.nodes.bush.amount;
const bush = (id: number, amount = FULL) => ({ id, kind: 'bush' as const, x: 3, y: 4, amount });

let lib: BushLibrary;
beforeAll(async () => {
  lib = buildBushLibrary(await import('@dgreenheck/ez-tree'), 1);
}, 60000);
afterEach(() => setBushLibrary(null, 1));

const berries = (g: THREE.Object3D) => g.getObjectByName('berries')?.children ?? [];

describe('EZ-Tree berry bushes', () => {
  it('has one modest model per Bush preset', () => {
    expect(lib).toHaveLength(3);
    for (const m of lib) expect(m.branches.attributes.position.count + m.leaves.attributes.position.count).toBeLessThan(6000);
  });

  it('is thickly leaved: every variant has at least 400 leaf cards (4 corners each)', () => {
    for (const m of lib) expect(m.leaves.attributes.position.count).toBeGreaterThanOrEqual(400 * 4);
  });

  it('draws an EZ-Tree bush instead of the toy mound once loaded, tagged with its node', () => {
    setBushLibrary(lib, 1);
    const g = bushModel(bush(5), true, D);
    expect(g.getObjectByName('bush-ez')).toBeDefined();
    expect(g.userData.nodeId).toBe(5);
    expect(bushVertices(g)).toBeGreaterThan(0);
  });

  it('shows berries only while laden, outside the crown, fewer as it is picked', () => {
    setBushLibrary(lib, 1);
    const full = berries(bushModel(bush(5), true, D)).length;
    const low = berries(bushModel(bush(5, 1), true, D)).length;
    expect(full).toBeGreaterThan(low);
    expect(low).toBeGreaterThan(0);
    expect(berries(bushModel(bush(5), false, D))).toHaveLength(0);
    expect(berries(bushModel(bush(5, 0), false, D))).toHaveLength(0);
  });

  it('is bare in winter, leafy in summer', () => {
    setBushLibrary(lib, 1);
    const leaves = (day: number) => { const g = bushModel(bush(5), false, day); let n = 0; g.traverse((o) => { if (o.name === 'bush-leaves') n++; }); return n; };
    expect(leaves(D)).toBe(1);
    expect(leaves(3 * D)).toBe(0);
  });

  it('redraws when the season changes (colour), once the library is in', () => {
    setBushLibrary(lib, 1);
    expect(bushKey(D, bush(5))).not.toBe(bushKey(2 * D, bush(5)));
  });

  it('can still be hit by a ray through a gap in the leaves', () => {
    setBushLibrary(lib, 1);
    const g = bushModel(bush(5), false, D);
    g.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(3, 5, 4), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(g, true).length).toBeGreaterThan(0);
  });
});

describe('berry placement', () => {
  it('puts every berry in its own spot', () => {
    setBushLibrary(lib, 1);
    for (const id of [1, 2, 3, 4, 5, 6]) {
      const spots = berries(bushModel(bush(id), true, D)).map((b) => b.position.toArray().map((x) => x.toFixed(4)).join());
      expect(new Set(spots).size).toBe(spots.length);
    }
  });
});

describe('berry patches on an EZ-Tree bush', () => {
  it('uses the small berry size and keeps neighbours in the same colour more than chance', () => {
    setBushLibrary(lib, 1);
    let same = 0;
    let pairs = 0;
    let total = 0;
    const colours = new Set<string>();
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const bs = berries(bushModel({ ...bush(id), x: id * 5, y: id * 3 }, true, D)) as THREE.Mesh[];
      for (const b of bs) {
        expect((b.geometry as THREE.SphereGeometry).parameters.radius).toBe(BERRY_RADIUS);
        colours.add((b.material as THREE.MeshStandardMaterial).color.getHexString());
      }
      for (const a of bs) {
        let nearest: THREE.Mesh | null = null;
        for (const b of bs) if (a !== b && (!nearest || a.position.distanceTo(b.position) < a.position.distanceTo(nearest.position))) nearest = b;
        if (nearest) {
          pairs++;
          if ((a.material as THREE.MeshStandardMaterial).color.equals((nearest.material as THREE.MeshStandardMaterial).color)) same++;
        }
        total++;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(colours.size).toBeGreaterThan(1);
    expect(same / pairs).toBeGreaterThan(0.7);
  });
});

describe('EZ-Tree bush resources', () => {
  it('shares one invisible pick material between bushes, so rebuilding them leaks none', () => {
    setBushLibrary(lib, 1);
    const a = meshNamed(bushModel(bush(5), true, D), 'bush-pick');
    const b = meshNamed(bushModel(bush(6), false, 2 * D), 'bush-pick');
    expect(a.material).toBe(b.material);
  });

  it('puts no more berries than the model has leaf corners, and none at NaN', () => {
    const leaves = new THREE.BufferGeometry();
    leaves.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 8 * 3 }, (_, i) => (i % 3) * 0.1 + i * 0.01)), 3));
    setBushLibrary([{ ...lib[0], leaves }], 1);
    const got = berries(bushModel(bush(5), true, D));
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThanOrEqual(8);
    for (const b of got) expect(Number.isFinite(b.position.x + b.position.y + b.position.z)).toBe(true);
  });

  it('keeps its tinted leaf materials when the same library is set again', () => {
    setBushLibrary(lib, 1);
    const leaf = meshNamed(bushModel(bush(5), true, D), 'bush-leaves').material as THREE.Material;
    const seen = onDispose(leaf);
    setBushLibrary(lib, 1);
    expect(seen.disposed).toBe(false);
    expect(meshNamed(bushModel(bush(5), true, D), 'bush-leaves').material).toBe(leaf);
  });

  it("leaves the cached library's geometry, materials and textures alone when a view's scene is disposed", () => {
    setBushLibrary(lib, 1);
    const scene = new THREE.Scene();
    scene.add(bushModel(bush(5), true, D));
    const watched = [lib[0].branches, lib[0].leaves, lib[0].bark, lib[0].leaf, lib[0].leaf.map!].map(onDispose);
    disposeScene(scene);
    expect(watched.map((w) => w.disposed)).toEqual([false, false, false, false, false]);
  });
});
