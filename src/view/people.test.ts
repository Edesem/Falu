import balance from '../sim/balance.json';
import * as THREE from 'three';
import { JOB_COLORS } from '../ui/labels';
import { JOBS, type Culture, type Job, type Villager } from '../sim/state';
import { animatePerson, disposePerson, figureScale, makePerson, makePersonUnmerged, needsRebuild, skinTone } from './people';
import { pick } from './picking';

describe('villager figures', () => {
  it('still show their job colour, on a neckerchief', () => {
    for (const job of ['farmer', 'woodcutter', 'idle'] as const) {
      const p = makePerson({ id: 1, familyId: 1, name: 'János', age: 30, job, skills: {} }, 'hungarian');
      const colours: string[] = [];
      p.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        colours.push('#' + (o.material as THREE.MeshStandardMaterial).color.getHexString());
        // Merged parts keep their colour in the vertex colours.
        const c = o.geometry.getAttribute('color');
        if (c) for (let i = 0; i < c.count; i++) colours.push('#' + new THREE.Color().setRGB(c.getX(i), c.getY(i), c.getZ(i), THREE.LinearSRGBColorSpace).getHexString());
      });
      expect(colours).toContain(new THREE.Color(JOB_COLORS[job]).getHexString().replace(/^/, '#'));
    }
  });
});

describe('rebuilding figures', () => {
  const v = { id: 1, familyId: 2, name: 'Maria', age: 30, job: 'farmer' as const, skills: {} };
  it('a figure is rebuilt when the villager changes job or family', () => {
    const p = makePerson(v, 'romanian');
    expect(needsRebuild(p, v)).toBe(false);
    expect(needsRebuild(p, { ...v, job: 'fisher' })).toBe(true);
    expect(needsRebuild(p, { ...v, familyId: 3 })).toBe(true);
  });
});

describe('skin', () => {
  it('a bride keeps her skin tone when she marries into another family', () => {
    const v = { id: 1, familyId: 2, name: 'Maria', age: 20, job: 'farmer' as const, skills: {} };
    const married = { ...v, familyId: 7, bornInto: 2 };
    expect(skinTone(married)).toBe(skinTone(v));
  });
});

describe('figure size', () => {
  it('babies are smaller than older children, and children smaller than grown-ups', () => {
    expect(figureScale(0)).toBeLessThan(figureScale(8));
    expect(figureScale(8)).toBeLessThan(figureScale(14));
    expect(figureScale(14)).toBeLessThan(figureScale(30));
    expect(figureScale(30)).toBe(1.15);
  });

  it('figures reach grown-up size at the coming-of-age age from balance.json', () => {
    expect(figureScale(balance.comingOfAgeYears - 1)).toBeLessThan(1.15);
    expect(figureScale(balance.comingOfAgeYears)).toBe(1.15);
  });
});

const CULTURES: Culture[] = ['hungarian', 'romanian', 'roma', 'saxon'];
const vil = (id: number, name: string, job: Job): Villager => ({ id, familyId: 1 + (id % 5), name, age: 30, job, skills: {} });
const NAMES = ['János', 'Maria'];
const meshCount = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) n++;
  });
  return n;
};

describe('merged figures', () => {
  // One case per culture, so no single test comes near the 5 s timeout under load.
  it.each(CULTURES)('have at most 10 meshes for every sex, job and outfit (%s)', (culture) => {
    let max = 0;
    let unmergedMax = 0;
    for (const name of NAMES)
      for (const job of JOBS)
        for (let id = 1; id <= 25; id++) {
          const v = vil(id, name, job);
          max = Math.max(max, meshCount(makePerson(v, culture)));
          unmergedMax = Math.max(unmergedMax, meshCount(makePersonUnmerged(v, culture)));
        }
    expect(unmergedMax).toBeGreaterThan(20);
    expect(max).toBeLessThanOrEqual(10);
  });

  it('cover the same space as the unmerged figure', () => {
    for (const culture of CULTURES)
      for (const name of NAMES)
        for (const job of ['farmer', 'woodcutter', 'builder', 'fisher', 'idle'] as const)
          for (const id of [1, 7, 23]) {
            const v = vil(id, name, job);
            const a = new THREE.Box3().setFromObject(makePersonUnmerged(v, culture), true);
            const b = new THREE.Box3().setFromObject(makePerson(v, culture), true);
            for (const k of ['x', 'y', 'z'] as const) {
              expect(b.min[k]).toBeCloseTo(a.min[k], 4);
              expect(b.max[k]).toBeCloseTo(a.max[k], 4);
            }
          }
  });

  it('keep limbs as live groups under the figure that still swing', () => {
    const p = makePerson(vil(3, 'János', 'farmer'), 'hungarian');
    for (const limb of [...p.userData.legs, ...p.userData.arms]) {
      let up: THREE.Object3D | null = limb;
      while (up && up !== p) up = up.parent;
      expect(up).toBe(p);
      expect(meshCount(limb)).toBeGreaterThan(0);
    }
    const centre = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true).getCenter(new THREE.Vector3());
    p.updateMatrixWorld(true);
    const rest = [...p.userData.legs, ...p.userData.arms].map(centre);
    animatePerson(p, 0, 0, 0.1, false);
    animatePerson(p, 1, 0, 0.1, false);
    p.updateMatrixWorld(true);
    [...p.userData.legs, ...p.userData.arms].forEach((limb, i) => expect(centre(limb).distanceTo(rest[i])).toBeGreaterThan(1e-3));
  });

  it('can be picked, resolving to the villager', () => {
    const p = makePerson(vil(42, 'János', 'farmer'), 'hungarian');
    p.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.19, 2), new THREE.Vector3(0, 0, -1));
    const hit = pick(() => ray.intersectObject(p, true), () => [], () => undefined);
    expect(hit?.villagerId).toBe(42);
  });

  it('dispose only the geometry they own', () => {
    const p = makePerson(vil(5, 'Maria', 'builder'), 'saxon');
    const owned: THREE.BufferGeometry[] = [];
    const shared: THREE.BufferGeometry[] = [];
    p.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const m = o as THREE.Mesh;
      (m.userData.ownGeometry ? owned : shared).push(m.geometry);
    });
    expect(owned.length).toBeGreaterThan(0);
    const disposed = new Set<THREE.BufferGeometry>();
    for (const g of [...owned, ...shared]) g.addEventListener('dispose', () => disposed.add(g));
    disposePerson(p);
    for (const g of owned) expect(disposed.has(g)).toBe(true);
    for (const g of shared) expect(disposed.has(g)).toBe(false);
  });
});
