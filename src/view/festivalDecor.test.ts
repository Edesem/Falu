// @vitest-environment jsdom
import * as THREE from 'three';
import { animateFestivalDecor, bonfireLevel, buildCarolLantern, buildFestivalDecor, carryCarolLantern, festivalLookFor } from './effects';
import { wearCarnivalMask } from './masks';
import { makePerson } from './people';
import type { Culture, Villager } from '../sim/state';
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

  it('has benches on both sides, and goose on the table only when it was bought', () => {
    const g = buildFestivalDecor('table', { households: 4 });
    expect(g.children.length).toBeGreaterThan(12);
    expect(g.getObjectByName('geese')).toBeUndefined();
    expect(buildFestivalDecor('table', { festival: 'stMartin', choices: ['geese'] }).getObjectByName('geese')).toBeDefined();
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

  const mask = (variant: number) => {
    const g = figure();
    wearCarnivalMask(g, true, variant);
    return masksOn(g)[0] as THREE.Mesh;
  };

  it('is drawn in one call', () => {
    for (let variant = 0; variant < 4; variant++) {
      const meshes: THREE.Object3D[] = [];
      mask(variant).traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
      expect(meshes).toHaveLength(1);
    }
  });

  it('keeps its parts when a scene is torn down', () => {
    expect(isShared(mask(0).geometry)).toBe(true);
    expect(isShared(mask(0).material as THREE.Material)).toBe(true);
  });

  it('differs from one villager to the next, from shared parts', () => {
    const colors = (m: THREE.Mesh) => Array.from(m.geometry.getAttribute('color').array.slice(0, 3));
    expect(colors(mask(1))).not.toEqual(colors(mask(2)));
    expect(mask(5).geometry).toBe(mask(1).geometry);
    expect(mask(2).material).toBe(mask(1).material);
  });
});

describe('carnival mask horns', () => {
  const horn = new THREE.Color('#e3d8bc');
  /** How much of the horns a viewer in front and a little above sees, past the head and whatever is worn on it. */
  const hornsSeen = (v: Villager, culture: Culture) => {
    const person = makePerson(v, culture);
    wearCarnivalMask(person, true, v.id);
    const head = person.userData.head as THREE.Object3D;
    person.updateMatrixWorld(true);
    const mask = head.children.find((c) => c.userData.carnivalMask) as THREE.Mesh;
    const position = mask.geometry.getAttribute('position');
    const color = mask.geometry.getAttribute('color');
    const toViewer = new THREE.Vector3(0, Math.sin(0.5), Math.cos(0.5));
    const ray = new THREE.Raycaster();
    const index = mask.geometry.getIndex()!;
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mask.matrixWorld);
    let seen = 0;
    let total = 0;
    // Points spread over every triangle of the horns: their corners alone are only the base and the tip.
    for (let t = 0; t < index.count; t += 3) {
      const i = index.getX(t);
      if (Math.abs(color.getX(i) - horn.r) > 0.01 || Math.abs(color.getY(i) - horn.g) > 0.01) continue;
      const [p0, p1, p2] = [corner(i), corner(index.getX(t + 1)), corner(index.getX(t + 2))];
      const side = new THREE.Triangle(p0, p1, p2);
      const normal = side.getNormal(new THREE.Vector3());
      if (side.getArea() === 0 || normal.dot(toViewer) <= 0) continue; // turned away: not seen with or without a hat
      for (let a = 1; a < 6; a++) {
        for (let b = 1; a + b < 7; b++) {
          const point = p0.clone().multiplyScalar(a / 7).addScaledVector(p1, b / 7).addScaledVector(p2, 1 - (a + b) / 7);
          // Looked at from the viewer's side: a ray leaving a hat from inside it would not count the hat's back faces.
          ray.set(point.addScaledVector(toViewer, 1), toViewer.clone().negate());
          total++;
          if (!ray.intersectObject(head, true).some((hit) => hit.object !== mask && hit.distance < 1 - 1e-5)) seen++;
        }
      }
    }
    expect(total).toBeGreaterThan(0);
    return seen / total;
  };

  it.each(['hungarian', 'romanian', 'saxon', 'roma'] as const)('show past what a %s villager wears on the head', (culture) => {
    for (const sex of ['m', 'f'] as const) {
      for (const id of [2, 4, 6, 8]) {
        const v: Villager = { id, familyId: 1, name: 'A', age: 30, sex, job: 'idle', skills: {} };
        expect(hornsSeen(v, culture), `${sex} ${id}`).toBeGreaterThan(0.6);
      }
    }
  });
});
