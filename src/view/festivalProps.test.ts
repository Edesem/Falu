// @vitest-environment jsdom
import * as THREE from 'three';
import { FESTIVALS, festivalById } from '../sim/festival';
import { animateFestivalDecor, buildFestivalDecor, festivalLookFor } from './effects';
import { FestivalDecorations } from './festivalDecor';
import { FESTIVAL_PROPS } from './festivalProps';
import { isShared } from './materials';

const build = (id: string, choices: string[] = [], households = 4) => buildFestivalDecor(festivalLookFor(id)!, { festival: id, choices, households });
const props = (g: THREE.Object3D) => g.children.filter((c) => c.userData.prop);
const meshes = (o: THREE.Object3D) => {
  const found: THREE.Mesh[] = [];
  o.traverse((m) => (m as THREE.Mesh).isMesh && found.push(m as THREE.Mesh));
  return found;
};
const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());

const PAIRS: [string, string, string[]][] = [
  ['harvest', 'table', ['harvestTable']],
  ['easter', 'garlands', ['eggTree', 'garlands']],
  ['orthodoxEaster', 'garlands', ['eggTree', 'garlands']],
  ['easter', 'eggs', ['eggBasket']],
  ['orthodoxEaster', 'eggs', ['eggBasket']],
  ['greenGeorge', 'willow', ['willow']],
  ['midsummer', 'bonfire', ['bigFire']],
  ['farsang', 'doughnuts', ['doughnuts']],
  ['szuret', 'wine', ['wineBarrel']],
  ['szuret', 'parade', ['paradeCart']],
  ['stMartin', 'geese', ['geese']],
  ['stMartin', 'ownGeese', ['geese']],
  ['stMartin', 'cheese', ['cheese']],
  ['stMartin', 'wine', ['jugs']],
  ['stMartin', 'bread', ['loaves']],
];

describe('what was prepared shows on the green', () => {
  it('names only festivals and choices of the calendar', () => {
    for (const key of Object.keys(FESTIVAL_PROPS)) {
      const [festival, choice] = key.split(':');
      expect(festivalById(festival).choices!.map((c) => c.id), key).toContain(choice);
    }
  });

  it.each(PAIRS)('%s: %s', (festival, choice, names) => {
    const plain = build(festival);
    const made = build(festival, [choice]);
    for (const name of names) {
      expect(plain.getObjectByName(name), name).toBeUndefined();
      expect(made.getObjectByName(name), name).toBeDefined();
    }
  });

  it('ignores a choice with nothing to show', () => {
    expect(meshes(build('szuret', ['musicians']))).toHaveLength(meshes(build('szuret')).length);
  });

  it('keeps every prop out of the ring where people stand', () => {
    for (const def of FESTIVALS.filter((d) => festivalLookFor(d.id))) {
      const g = build(def.id, def.choices?.map((c) => c.id), 8);
      g.updateMatrixWorld(true);
      for (const p of props(g)) {
        const centre = new THREE.Box3().setFromObject(p).getCenter(new THREE.Vector3());
        const r = Math.hypot(centre.x, centre.z);
        expect(r <= 0.75 || r >= 1.6, `${def.id} ${p.name} at ${r}`).toBe(true);
      }
    }
  });

  it('costs at most 6 extra draw calls with every choice made', () => {
    for (const def of FESTIVALS.filter((d) => festivalLookFor(d.id))) {
      const g = build(def.id, def.choices?.map((c) => c.id), 8);
      const extra = props(g).filter((p) => p.name !== 'bigFire').flatMap(meshes); // the bigger fire is the fire itself
      expect(extra.length, def.id).toBeLessThanOrEqual(6);
    }
  });

  it('burns the bigger bonfire half as high again, flames and all', () => {
    const [small, big] = [build('midsummer'), build('midsummer', ['bonfire'])];
    animateFestivalDecor(small, 1, 0.85);
    animateFestivalDecor(big, 1, 0.85);
    const wood = (g: THREE.Object3D) => {
      g.updateMatrixWorld(true);
      return size(g.getObjectByProperty('type', 'Mesh')!);
    };
    expect(wood(big).y).toBeCloseTo(wood(small).y * 1.5, 2);
    expect(wood(big).x).toBeGreaterThan(wood(small).x);
    const flame = big.getObjectByName('flame')!;
    const before = flame.scale.y;
    animateFestivalDecor(big, 1, 0.4);
    expect(flame.scale.y).toBeLessThan(before);
  });
});

describe("St Martin's table is laid with what was bought", () => {
  const count = (households: number) => build('stMartin', ['geese'], households).getObjectByName('geese')!.userData.count;

  it('has the four geese of the village’s own pen, however small the village', () => {
    expect(build('stMartin', ['ownGeese'], 1).getObjectByName('geese')!.userData.count).toBe(4);
  });

  it('has two geese, or four for a big village', () => {
    expect(count(2)).toBe(2);
    expect(count(5)).toBe(2);
    expect(count(6)).toBe(4);
  });

  it('is longer when the longer table was built', () => {
    const length = (choices: string[], households: number) => size(build('stMartin', choices, households).getObjectByName('top')!).x;
    expect(length(['table'], 4)).toBeCloseTo(length([], 4) * 1.3, 2);
    expect(length(['table'], 60)).toBeLessThan(8);
  });
});

describe('FestivalDecorations with choices', () => {
  const green = { id: 1, x: 3, y: 4 };

  it('rebuilds when a choice changes, frees the old props and keeps the shared materials', () => {
    const scene = new THREE.Scene();
    const decor = new FestivalDecorations(scene, () => 0);
    decor.update('szuret', green, 3, ['wine']);
    const first = scene.children[0];
    const prop = meshes(first.getObjectByName('wineBarrel')!)[0];
    let freed = 0;
    let materialFreed = 0;
    prop.geometry.addEventListener('dispose', () => freed++);
    const material = prop.material as THREE.Material;
    expect(isShared(material)).toBe(true);
    material.addEventListener('dispose', () => materialFreed++);
    decor.update('szuret', green, 3, ['wine']);
    expect(scene.children).toEqual([first]);
    decor.update('szuret', green, 3, ['wine', 'parade']);
    expect(scene.children[0]).not.toBe(first);
    expect(freed).toBe(1);
    expect(materialFreed).toBe(0);
  });
});

describe('the table keeps clear of those who stand round it', () => {
  it.each([[2, []], [4, ['table']], [8, ['table']], [60, ['table']]] as [number, string[]][])('%i families, %j', (households, choices) => {
    const g = build('stMartin', choices, households);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(1.05); // people stand from 1.1 out
  });

  it('is visibly longer for any village that built the longer one', () => {
    for (const households of [1, 4, 30]) expect(size(build('stMartin', ['table'], households)).x).toBeGreaterThan(size(build('stMartin', [], households)).x * 1.25);
  });

  it('casts no shadows of its own, as before', () => {
    expect(meshes(build('stMartin')).some((m) => m.castShadow)).toBe(false);
  });

  it('sets every dish in a place of its own', () => {
    const g = build('stMartin', ['geese', 'cheese', 'wine', 'bread', 'table'], 12);
    const places = props(g).flatMap((p) => p.userData.places as number[]).sort((a, b) => a - b);
    expect(places).toHaveLength(10);
    for (let i = 1; i < places.length; i++) expect(places[i] - places[i - 1]).toBeGreaterThan(0.3);
  });
});

describe('the harvest table', () => {
  it('is hung with garlands, as its choice says', () => {
    const leaf = new THREE.Color('#4f8a35');
    const colored = meshes(build('harvest', ['table']).getObjectByName('harvestTable')!).some((m) => {
      const c = m.geometry.getAttribute('color');
      return Array.from({ length: c.count }, (_, i) => i).some((i) => Math.abs(c.getX(i) - leaf.r) < 1e-3 && Math.abs(c.getY(i) - leaf.g) < 1e-3);
    });
    expect(colored).toBe(true);
  });
});

describe('the bigger fire and the old linden', () => {
  it('grows mostly upwards, clear of the tree and the maypole', () => {
    const g = build('midsummer', ['bonfire']);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.getObjectByName('bigFire')!.children[0]); // the stacked wood
    expect(box.max.x).toBeLessThan(0.48);
  });
});

describe('props that stand outside the green', () => {
  const green = { id: 1, x: 10, y: 10, rot: 0 };
  const at = (blocked: (x: number, y: number) => boolean, height: (x: number, y: number) => number = () => 0) => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, height, blocked).update('szuret', green, 3, ['parade']);
    return scene.children[0].getObjectByName('paradeCart');
  };
  const centre = (o: THREE.Object3D) => {
    o.parent!.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  };

  it('stands beside the green when the way is clear', () => {
    const c = centre(at(() => false)!);
    expect(c.z).toBeGreaterThan(11.6);
  });

  it('goes to another side when a house or water is in the way', () => {
    const c = centre(at((_, y) => y > 11)!);
    expect(c.z).toBeLessThan(11);
    expect(Math.hypot(c.x - 10, c.z - 10)).toBeGreaterThan(1.6);
  });

  it('is left out when there is no room on any side', () => {
    expect(at(() => true)).toBeUndefined();
  });

  it('stands on the ground where it is', () => {
    expect(at(() => false, (_, y) => (y > 11 ? 0.5 : 0))!.position.y).toBeCloseTo(0.5);
  });
});

describe('a turned green', () => {
  it('turns what stands on it too, so nothing runs into the maypole or the linden', () => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, () => 0).update('easter', { id: 1, x: 10, y: 10, rot: Math.PI / 2 }, 3, ['garlands']);
    scene.updateMatrixWorld(true);
    const tree = new THREE.Box3().setFromObject(scene.getObjectByName('eggTree')!).getCenter(new THREE.Vector3());
    // (-0.4, 0.4) on the green, turned as the green's own mesh is (rotation.y = -rot).
    expect(tree.x - 10).toBeCloseTo(-0.4, 1);
    expect(tree.z - 10).toBeCloseTo(-0.4, 1);
  });

  it.each([Math.PI / 3, Math.PI])('still puts the cart where there is room, at %f', (rot) => {
    const scene = new THREE.Scene();
    new FestivalDecorations(scene, () => 0, (_, y) => y > 11).update('szuret', { id: 1, x: 10, y: 10, rot }, 3, ['parade']);
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene.getObjectByName('paradeCart')!);
    expect(box.getCenter(new THREE.Vector3()).z).toBeLessThan(11);
  });
});

describe('the Easter garlands', () => {
  it('are strung from posts that stand on the green, not beyond it', () => {
    const box = new THREE.Box3().setFromObject(build('easter', ['garlands']).getObjectByName('garlands')!);
    for (const edge of [box.min.x, box.min.z, box.max.x, box.max.z]) expect(Math.abs(edge)).toBeLessThanOrEqual(1);
  });
});
