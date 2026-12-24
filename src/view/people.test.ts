import balance from '../sim/balance.json';
import * as THREE from 'three';
import { JOB_COLORS } from '../ui/labels';
import { JOBS, type Culture, type Job, type Villager } from '../sim/state';
import { animatePerson, disposePerson, figureScale, inheritMotion, makePerson, makePersonUnmerged, needsRebuild, skinTone } from './people';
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

describe('tools', () => {
  it('a pond keeper holds a rod, like a fisher', () => {
    const v = { id: 1, familyId: 2, name: 'Maria', age: 30, job: 'pondKeeper' as const, skills: {} };
    expect(makePerson(v, 'romanian').userData.tool).toBe('rod');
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
    expect(skinTone(married, 'romanian')).toBe(skinTone(v, 'romanian'));
  });

  const tones = (culture: Culture) => Array.from({ length: 40 }, (_, i) => skinTone({ familyId: i + 1 }, culture));
  const light = (hex: string) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;

  it('is the same for Saxons as for Hungarians, and fairer for Romanians', () => {
    expect(tones('saxon')).toEqual(tones('hungarian'));
    expect(Math.min(...tones('romanian').map(light))).toBeGreaterThan(Math.max(...tones('hungarian').map(light)) - 0.01);
  });

  it('is darker for Roma than for the others', () => {
    for (const c of ['saxon', 'hungarian', 'romanian'] as const) expect(Math.min(...tones(c).map(light))).toBeGreaterThan(light(tones('roma')[0]));
  });

  it('is the same for all Roma, women and men', () => {
    expect(new Set(tones('roma')).size).toBe(1);
  });

  it('follows the family someone was born into when they marry into another people', () => {
    const bride = { id: 1, familyId: 7, bornInto: 2, name: 'Sara', age: 20, job: 'farmer' as const, skills: {} };
    const face = (makePersonUnmerged(bride, 'roma', 'saxon').getObjectByName('face') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect('#' + face.color.getHexString()).toBe(skinTone(bride, 'saxon'));
  });
});

/** The colour a figure shows to someone standing in front of it, at a height and a step to the side. */
function colourSeen(p: THREE.Object3D, x: number, y: number): string | undefined {
  p.updateMatrixWorld(true);
  const hit = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1)).intersectObject(p, true)[0];
  return hit && '#' + ((hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();
}

describe('faces', () => {
  it.each(['hungarian', 'romanian', 'roma', 'saxon'] as const)('show skin on both cheeks, with no hair across one side (%s)', (culture) => {
    for (const name of ['János', 'Maria'])
      for (const id of [1, 2, 3, 4]) {
        const v = { id, familyId: id, name, age: 30, job: 'farmer' as const, skills: {} };
        const p = makePersonUnmerged(v, culture);
        p.updateMatrixWorld(true);
        const head = new THREE.Box3().setFromObject(p.getObjectByName('face')!);
        const mid = head.min.y + (head.max.y - head.min.y) * 0.46;
        const side = (head.max.x - head.min.x) * 0.27;
        for (const x of [-side, side]) expect(colourSeen(p, x, mid), `${name} ${id} at ${x}`).toBe(skinTone(v, culture));
      }
  });
});

describe('grown-up proportions', () => {
  it('have a head about a sixth of their height, not a doll’s big one', () => {
    for (const name of ['János', 'Maria']) {
      const p = makePersonUnmerged({ id: 1, familyId: 1, name, age: 30, job: 'idle', skills: {} }, 'saxon');
      p.updateMatrixWorld(true);
      const face = new THREE.Box3().setFromObject(p.getObjectByName('face')!, true);
      expect(face.max.y).toBeCloseTo(0.345, 2);
      expect((face.max.y - face.min.y) / 0.345).toBeLessThan(0.19);
    }
  });
});

describe('age', () => {
  const v = { id: 1, familyId: 2, name: 'János', age: 8, job: 'idle' as const, skills: {} };
  it('children have no moustache or beard', () => {
    const has = (age: number) => !!makePersonUnmerged({ ...v, age }, 'hungarian').getObjectByName('facialHair');
    expect(has(8)).toBe(false);
    expect(has(30)).toBe(true);
  });
  it('a figure is redrawn when a child grows up and when a grown-up turns old', () => {
    const child = makePerson(v, 'hungarian');
    expect(needsRebuild(child, { ...v, age: balance.comingOfAgeYears - 1 })).toBe(false);
    expect(needsRebuild(child, { ...v, age: balance.comingOfAgeYears })).toBe(true);
    const adult = makePerson({ ...v, age: 30 }, 'hungarian');
    expect(needsRebuild(adult, { ...v, age: balance.elderFromYears })).toBe(true);
  });
});

describe('movement', () => {
  it('turns a standing worker to face what they are working on', () => {
    const p = makePerson(vil(1, 'János', 'woodcutter'), 'hungarian');
    animatePerson(p, 0, 0, 0, 'chop', [0, -1]); // from the first frame
    expect(Math.abs(p.rotation.y)).toBeCloseTo(Math.PI);
    for (let t = 1; t <= 30; t++) animatePerson(p, 0, 0, t * 0.1, 'chop', [1, 0]);
    expect(Math.sin(p.rotation.y)).toBeCloseTo(1); // turned to +x
  });

  it('faces the way they are walking, not their work, while on the move', () => {
    const p = makePerson(vil(1, 'János', 'woodcutter'), 'hungarian');
    for (let t = 0; t <= 30; t++) animatePerson(p, t * 0.05, 0, t * 0.1, 'chop', [-10, 0]);
    expect(Math.sin(p.rotation.y)).toBeCloseTo(1);
  });

  const v = { id: 1, familyId: 2, name: 'János', age: 30, job: 'woodcutter' as const, skills: {} };
  /** The lowest point of either leg. */
  const lowest = (p: THREE.Object3D & { userData: { legs: THREE.Object3D[] } }) => {
    p.updateMatrixWorld(true);
    return Math.min(...p.userData.legs.map((l) => new THREE.Box3().setFromObject(l, true).min.y));
  };

  it('walks with bending knees and elbows, feet on the ground', () => {
    const p = makePerson(v, 'hungarian');
    let knee = 0;
    for (let i = 0; i < 120; i++) {
      animatePerson(p, 0, i * 0.02, i / 60, 'rest');
      knee = Math.max(knee, p.userData.knees[0].rotation.x);
      if (i > 30) expect(Math.abs(lowest(p))).toBeLessThan(0.02);
    }
    expect(knee).toBeGreaterThan(0.4);
    expect(p.userData.elbows.every((e) => e.rotation.x < 0)).toBe(true);
  });

  it('takes the same steps at any frame rate', () => {
    const run = (fps: number) => {
      const p = makePerson(v, 'hungarian');
      for (let i = 0; i <= fps * 3; i++) animatePerson(p, 0, (i / fps) * 1.5, i / fps, 'rest');
      return p.userData.legs[0].rotation.x;
    };
    expect(run(30)).toBeCloseTo(run(120), 0);
  });

  it('eases from standing into work instead of snapping', () => {
    const p = makePerson(v, 'hungarian');
    for (let i = 0; i < 60; i++) animatePerson(p, 0, 0, i / 60, 'rest');
    const before = p.userData.torso.rotation.x;
    animatePerson(p, 0, 0, 1 + 1 / 60, 'pick');
    expect(Math.abs(p.userData.torso.rotation.x - before)).toBeLessThan(0.1);
    for (let i = 2; i < 60; i++) animatePerson(p, 0, 0, 1 + i / 60, 'pick');
    expect(p.userData.torso.rotation.x - before).toBeGreaterThan(0.2);
  });

  it('keeps facing the same way, mid-step, when a new job or order means a new figure', () => {
    const old = makePerson(v, 'hungarian');
    for (let i = 0; i < 60; i++) animatePerson(old, 0, -i * 0.02, i / 60, 'rest');
    const fresh = makePerson({ ...v, job: 'farmer' }, 'hungarian');
    inheritMotion(fresh, old);
    animatePerson(fresh, 0, -1.2, 1, 'rest');
    expect(Math.abs(fresh.rotation.y - old.rotation.y)).toBeLessThan(0.05);
    expect(Math.abs(fresh.userData.legs[0].rotation.x - old.userData.legs[0].rotation.x)).toBeLessThan(0.25);
  });

  it('puts both hands on the axe while chopping', () => {
    const p = makePerson(v, 'hungarian');
    for (let i = 0; i < 180; i++) {
      animatePerson(p, 0, 0, i / 60, 'chop');
      if (i < 60) continue;
      p.updateMatrixWorld(true);
      const left = p.userData.hands[1].getWorldPosition(new THREE.Vector3());
      const right = p.userData.hands[0].getWorldPosition(new THREE.Vector3());
      expect(left.distanceTo(right)).toBeLessThan(0.06);
    }
  });

  /** Which way the working side of the tool in the right hand faces: an axe's edge, a hammer's flat, a hoe's blade. */
  const workingSide = (p: ReturnType<typeof makePerson>) => new THREE.Vector3(0, 0, 1).transformDirection(p.userData.hands[0].matrixWorld);

  it.each([['woodcutter', 'chop'], ['builder', 'hammer'], ['farmer', 'hoe']] as const)('a %s strikes with the working side of the tool leading', (job, activity) => {
    const p = makePerson({ ...v, job }, 'hungarian');
    let before: THREE.Vector3 | undefined;
    let fastest = 0;
    let leading = 0;
    for (let i = 0; i < 240; i++) {
      animatePerson(p, 0, 0, i / 60, activity);
      p.updateMatrixWorld(true);
      const head = p.userData.hands[0].localToWorld(new THREE.Vector3(0, -0.1, 0));
      const move = before ? head.clone().sub(before) : new THREE.Vector3();
      before = head;
      // The blow is the quickest part of the movement.
      if (move.length() <= fastest) continue;
      fastest = move.length();
      leading = move.normalize().dot(workingSide(p));
    }
    expect(leading).toBeGreaterThan(0.7);
  });

  it('carries the axe over the shoulder with its edge facing away behind', () => {
    const p = makePerson(v, 'hungarian');
    for (let i = 0; i < 90; i++) animatePerson(p, 0, i * 0.02, i / 60, 'rest');
    p.updateMatrixWorld(true);
    expect(workingSide(p).dot(new THREE.Vector3(0, 0, 1).transformDirection(p.matrixWorld))).toBeLessThan(-0.3);
  });
});

describe('figure size', () => {
  it('babies are smaller than older children, and children smaller than grown-ups', () => {
    expect(figureScale(0)).toBeLessThan(figureScale(8));
    expect(figureScale(8)).toBeLessThan(figureScale(14));
    expect(figureScale(14)).toBeLessThan(figureScale(30));
    expect(figureScale(30)).toBe(1);
  });

  it('figures reach grown-up size at the coming-of-age age from balance.json', () => {
    expect(figureScale(balance.comingOfAgeYears - 1)).toBeLessThan(1);
    expect(figureScale(balance.comingOfAgeYears)).toBe(1);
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
  // One case per culture and sex, so no single test comes near the time limit under load.
  it.each(CULTURES.flatMap((c) => NAMES.map((n) => [c, n] as const)))('have at most 11 meshes for every job and outfit (%s, %s)', (culture, name) => {
    let max = 0;
    let unmergedMax = 0;
    for (const job of JOBS)
      for (let id = 1; id <= 25; id++) {
        const v = vil(id, name, job);
        max = Math.max(max, meshCount(makePerson(v, culture)));
        unmergedMax = Math.max(unmergedMax, meshCount(makePersonUnmerged(v, culture)));
      }
    expect(unmergedMax).toBeGreaterThan(20);
    expect(max).toBeLessThanOrEqual(11);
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
    for (let i = 0; i < 20; i++) animatePerson(p, i * 0.02, 0, i / 60, 'rest');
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
