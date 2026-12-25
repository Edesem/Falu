// @vitest-environment jsdom
import * as THREE from 'three';
import { buildCarolLantern, carryCarolLantern } from './effects';
import { wearCarnivalMask } from './masks';
import { makePerson } from './people';
import type { Culture, Villager } from '../sim/state';
import { GREEN, onGreen } from '../sim/greenLayout';
import { isShared } from './materials';
import { FestivalDecorations } from './festivalDecor';

describe('carol lantern', () => {
  it('is a small glowing lantern on a pole', () => {
    const lantern = buildCarolLantern();
    expect(lantern.children.length).toBeGreaterThanOrEqual(2);
    expect(lantern.userData.carolLantern).toBe(true);
  });
});

describe('carollers and their lanterns (#531)', () => {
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

const green = { id: 1, x: 3, y: 4, rot: 0, w: 3, h: 3 };
const flat = () => 0;

describe('FestivalDecorations', () => {
  it('frees the old decorations when the festival ends', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, flat);
    decor.update('harvest', green, 3);
    expect(scene.children).toHaveLength(1);
    const own: THREE.BufferGeometry[] = [];
    scene.traverse((o) => (o as THREE.Mesh).isMesh && !isShared((o as THREE.Mesh).geometry) && own.push((o as THREE.Mesh).geometry));
    let freed = 0;
    for (const g of own) g.addEventListener('dispose', () => freed++);
    decor.update(undefined, undefined, 3);
    expect(scene.children).toHaveLength(0);
    expect(own.length).toBeGreaterThan(0);
    expect(freed).toBe(own.length);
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

describe('FestivalDecorations with choices', () => {
  it('rebuilds when a choice changes', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, flat);
    decor.update('szuret', green, 3, ['wine']);
    const first = scene.children[0];
    decor.update('szuret', green, 3, ['wine']);
    expect(scene.children).toEqual([first]);
    decor.update('szuret', green, 3, ['wine', 'parade']);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0]).not.toBe(first);
  });

  it('fits what it brings to an older, smaller green, but not the cart beside it', () => {
    const [big, small] = [3, 2].map((w) => {
      const scene = new THREE.Scene();
      new FestivalDecorations(scene, flat).update('szuret', { ...green, w, h: w }, 3, ['parade']);
      scene.updateMatrixWorld(true);
      return scene;
    });
    const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    const [cart, less] = [big, small].map((s) => s.getObjectByName('paradeCart')!);
    expect(size(less).x).toBeCloseTo(size(cart).x);
    const reach = (s: THREE.Scene) => {
      const parked = s.getObjectByName('paradeCart')!;
      parked.removeFromParent();
      return size(s).x;
    };
    expect(reach(small)).toBeCloseTo((reach(big) * 2) / 3, 1);
  });
});

describe('the parade’s cart, parked outside the green', () => {
  const at = (blocked: (x: number, y: number) => boolean, height: (x: number, y: number) => number = () => 0, rot = 0, w = 3) => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, height, blocked).update('szuret', { id: 1, x: 10, y: 10, rot, w, h: w }, 3, ['parade']);
    scene.updateMatrixWorld(true);
    return scene.getObjectByName('paradeCart');
  };
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const centre = (o: THREE.Object3D) => box(o).getCenter(new THREE.Vector3());

  it.each([2, 3])('stands beside a green %i across when the way is clear', (w) => {
    expect(box(at(() => false, undefined, 0, w)!).min.z).toBeGreaterThan(10 + w / 2);
  });

  it('goes to another side when a house or water is in the way', () => {
    const c = centre(at((_, y) => y > 11.5)!);
    expect(c.z).toBeLessThan(11.5);
    expect(Math.hypot(c.x - 10, c.z - 10)).toBeGreaterThan(1.8);
  });

  it('is left out when there is no room on any side', () => {
    expect(at(() => true)).toBeUndefined();
  });

  it('stands on the ground where it is', () => {
    expect(at(() => false, (_, y) => (y > 11.5 ? 0.5 : 0))!.position.y).toBeCloseTo(0.5);
  });

  it.each([Math.PI / 3, Math.PI])('finds room by a green turned by %f', (rot) => {
    expect(centre(at((_, y) => y > 11.5, undefined, rot)!).z).toBeLessThan(11.5);
  });
});

describe('firelight on the ground', () => {
  it('lies on the slope round the green, not under it', () => {
    const scene = new THREE.Scene();
    const height = (x: number, y: number) => 2 + Math.max(0, x - 11) * 0.5 + Math.max(0, 8 - y) * 0.3;
    new FestivalDecorations(scene, height).update('farsang', { ...green, x: 10, y: 10, rot: 0.5 }, 3);
    scene.updateMatrixWorld(true);
    let seen = 0;
    scene.traverse((o) => {
      if (!o.userData.glow || !(o as THREE.Mesh).isMesh) return;
      const at = (o as THREE.Mesh).geometry.getAttribute('position');
      const p = new THREE.Vector3();
      for (let i = 0; i < at.count; i++, seen++) {
        p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        expect(p.y - height(p.x, p.z)).toBeCloseTo(0.05, 3);
      }
    });
    expect(seen).toBeGreaterThan(100);
  });
});

describe('a turned green', () => {
  it('turns what stands on it too, so nothing runs into the linden', () => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, flat).update('midsummer', { ...green, x: 10, y: 10, rot: Math.PI / 2 }, 3);
    scene.updateMatrixWorld(true);
    const fire = scene.getObjectByName('sparks')!.parent!.getWorldPosition(new THREE.Vector3());
    const [x, y] = onGreen({ x: 10, y: 10, rot: Math.PI / 2, w: 3, h: 3 }, GREEN.ring.x, GREEN.ring.z);
    expect(fire.x).toBeCloseTo(x);
    expect(fire.z).toBeCloseTo(y);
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
