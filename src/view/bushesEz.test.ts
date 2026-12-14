// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { buildBushLibrary, type BushLibrary } from './ezTreeLibrary';
import { bushKey, bushModel, bushVertices, setBushLibrary } from './bushes';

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
    for (const m of lib) expect(m.branches.attributes.position.count + m.leaves.attributes.position.count).toBeLessThan(3000);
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
