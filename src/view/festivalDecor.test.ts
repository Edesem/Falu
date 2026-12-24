// @vitest-environment jsdom
import * as THREE from 'three';
import { animateFestivalDecor, bonfireLevel, buildCarolLantern, buildFestivalDecor, carryCarolLantern, festivalLookFor } from './effects';
import { wearCarnivalMask } from './masks';
import { isShared } from './materials';
import { FestivalDecorations } from './festivalDecor';

describe('festival decorations on the green', () => {
  it('each festival has its own look', () => {
    expect(festivalLookFor('harvest')).toBe('sheaves');
    expect(festivalLookFor('midsummer')).toBe('bonfire');
    expect(festivalLookFor('stMartin')).toBe('table');
    expect(festivalLookFor('easter')).toBe('eggs');
    expect(festivalLookFor('unknown')).toBe('bunting');
    expect(festivalLookFor('constructor')).toBe('bunting');
  });

  it('builds a group with parts for every look', () => {
    for (const look of ['sheaves', 'bonfire', 'table', 'eggs', 'bunting'] as const) {
      const g = buildFestivalDecor(look);
      expect(g.children.length).toBeGreaterThan(0);
    }
  });

  it('the bonfire has flames and sparks that burn brighter after dark', () => {
    expect(bonfireLevel(0.4)).toBeLessThan(bonfireLevel(0.85));
    expect(bonfireLevel(0.85)).toBeGreaterThan(0.9);
    const g = buildFestivalDecor('bonfire');
    const flames = g.children.filter((c) => c.name === 'flame');
    expect(flames.length).toBeGreaterThanOrEqual(3);
    expect(g.getObjectByName('sparks')).toBeDefined();
    animateFestivalDecor(g, 1, 0.4);
    const dayHeight = flames[0].scale.y;
    animateFestivalDecor(g, 1, 0.85);
    expect(flames[0].scale.y).toBeGreaterThan(dayHeight);
  });

  it('sparks rise and start over, so they stay near the fire', () => {
    const g = buildFestivalDecor('bonfire');
    const sparks = g.getObjectByName('sparks') as THREE.Points;
    for (const t of [0, 1.3, 7.9, 40]) {
      animateFestivalDecor(g, t, 0.85);
      const pos = sparks.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        expect(pos.getY(i)).toBeGreaterThanOrEqual(0);
        expect(pos.getY(i)).toBeLessThan(3);
      }
    }
  });

  it('other looks animate as a harmless no-op', () => {
    const g = buildFestivalDecor('sheaves');
    expect(() => animateFestivalDecor(g, 3, 0.9)).not.toThrow();
  });
});

describe("St Martin's long table", () => {
  const length = (g: ReturnType<typeof buildFestivalDecor>) => {
    const box = new THREE.Box3().setFromObject(g);
    return box.max.x - box.min.x;
  };

  it('grows with the households that sit at it, up to a limit', () => {
    const small = length(buildFestivalDecor('table', { households: 2 }));
    const big = length(buildFestivalDecor('table', { households: 6 }));
    const huge = length(buildFestivalDecor('table', { households: 60 }));
    expect(big).toBeGreaterThan(small);
    expect(huge).toBeLessThan(10);
  });

  it('has benches on both sides and a goose on the table', () => {
    const g = buildFestivalDecor('table', { households: 4 });
    expect(g.children.length).toBeGreaterThan(12);
    expect(g.children.some((c) => c.name === 'goose')).toBe(true);
    expect(g.children.filter((c) => c.name === 'bench')).toHaveLength(2);
  });
});

describe('carol lantern', () => {
  it('is a small glowing lantern on a pole', () => {
    const lantern = buildCarolLantern();
    expect(lantern.children.length).toBeGreaterThanOrEqual(2);
    expect(lantern.userData.carolLantern).toBe(true);
  });
});

describe('carollers and their lanterns (#531)', () => {
  it('dresses no green for a festival that walks from house to house', () => {
    expect(festivalLookFor('carolling')).toBeUndefined();
  });

  const lanterns = (g: THREE.Object3D) => g.children.filter((c) => c.userData.carolLantern);

  it('hands a singer one lantern while they are out, and takes it back after', () => {
    const g = new THREE.Group();
    carryCarolLantern(g, true, false);
    carryCarolLantern(g, true, false);
    expect(lanterns(g)).toHaveLength(1);
    carryCarolLantern(g, false, false);
    expect(lanterns(g)).toHaveLength(0);
  });

  it('the lanterns bought for the evening burn bigger', () => {
    const g = new THREE.Group();
    carryCarolLantern(g, true, false);
    const plain = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
    carryCarolLantern(g, true, true);
    expect(lanterns(g)).toHaveLength(1);
    expect(new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).y).toBeGreaterThan(plain.y);
  });

  it('every lantern shares its geometry and material, so a villager who leaves takes nothing to dispose', () => {
    const parts = (g: THREE.Group) => g.children.map((c) => [(c as THREE.Mesh).geometry, (c as THREE.Mesh).material]);
    const [a, b] = [buildCarolLantern(), buildCarolLantern()];
    parts(a).forEach(([geometry, material], i) => {
      expect(geometry).toBe(parts(b)[i][0]);
      expect(material).toBe(parts(b)[i][1]);
    });
  });
});

const green = { id: 1, x: 3, y: 4 };
const flat = () => 0;

function watch(root: THREE.Object3D): { disposed: number; total: number } {
  const seen = { disposed: 0, total: 0 };
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    for (const r of [m.geometry, m.material as THREE.Material | undefined]) {
      if (!r) continue;
      seen.total++;
      r.addEventListener('dispose', () => seen.disposed++);
    }
  });
  return seen;
}

describe('FestivalDecorations', () => {
  it('frees the old decorations when the festival ends', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, flat);
    decor.update('harvest', green, 3);
    expect(scene.children).toHaveLength(1);
    const seen = watch(scene.children[0]);
    decor.update(undefined, undefined, 3);
    expect(scene.children).toHaveLength(0);
    expect(seen.total).toBeGreaterThan(0);
    expect(seen.disposed).toBe(seen.total);
  });

  it('puts nothing on the green for carolling', () => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, flat).update('carolling', green, 3);
    expect(scene.children).toHaveLength(0);
  });

  it('keeps the same decorations while nothing changes', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, flat);
    decor.update('harvest', green, 3);
    const first = scene.children[0];
    decor.update('harvest', { ...green }, 3);
    expect(scene.children).toEqual([first]);
  });

  it('moves them when the green stands elsewhere, as after loading another save', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, flat);
    decor.update('harvest', green, 3);
    decor.update('harvest', { ...green, x: 20 }, 3);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0].position.x).toBe(20);
  });
});

describe('carnival masks', () => {
  const figure = () => {
    const g = new THREE.Group();
    g.userData.head = new THREE.Group();
    g.add(g.userData.head as THREE.Object3D);
    return g;
  };
  const masksOn = (g: THREE.Group) => (g.userData.head as THREE.Object3D).children.filter((c) => c.userData.carnivalMask);

  it('goes on the head, once, and comes off again', () => {
    const g = figure();
    wearCarnivalMask(g, true, 1);
    wearCarnivalMask(g, true, 1);
    expect(masksOn(g)).toHaveLength(1);
    wearCarnivalMask(g, false, 1);
    expect(masksOn(g)).toHaveLength(0);
  });

  it('keeps its parts when a scene is torn down', () => {
    const g = figure();
    wearCarnivalMask(g, true, 0);
    masksOn(g)[0].traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      expect(isShared(m.geometry)).toBe(true);
      expect(isShared(m.material as THREE.Material)).toBe(true);
    });
  });

  it('differs from one villager to the next, from shared parts', () => {
    const [a, b] = [figure(), figure()];
    wearCarnivalMask(a, true, 1);
    wearCarnivalMask(b, true, 2);
    const face = (g: THREE.Group) => masksOn(g)[0].children[0] as THREE.Mesh;
    expect(face(a).material).not.toBe(face(b).material);
    const c = figure();
    wearCarnivalMask(c, true, 1);
    expect(face(c).material).toBe(face(a).material);
    expect(face(c).geometry).toBe(face(a).geometry);
  });
});
