import * as THREE from 'three';
import { FestivalDecorations } from './festivalDecor';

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
