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

  it('burns the bigger bonfire half as big again, flames and all', () => {
    const [small, big] = [build('midsummer'), build('midsummer', ['bonfire'])];
    animateFestivalDecor(small, 1, 0.85);
    animateFestivalDecor(big, 1, 0.85);
    expect(size(big).x).toBeCloseTo(size(small).x * 1.5, 1);
    const flame = big.getObjectByName('flame')!;
    const before = flame.scale.y;
    animateFestivalDecor(big, 1, 0.4);
    expect(flame.scale.y).toBeLessThan(before);
  });
});

describe("St Martin's table is laid with what was bought", () => {
  const count = (households: number) => build('stMartin', ['geese'], households).getObjectByName('geese')!.userData.count;

  it('has two geese, or four for a big village', () => {
    expect(count(2)).toBe(2);
    expect(count(5)).toBe(2);
    expect(count(6)).toBe(4);
  });

  it('is longer when the longer table was built, but never past 8', () => {
    const length = (choices: string[], households: number) => size(build('stMartin', choices, households).getObjectByName('top')!).x;
    expect(length(['table'], 4)).toBeCloseTo(length([], 4) * 1.3, 2);
    expect(length(['table'], 60)).toBeCloseTo(length([], 60), 2);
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
