import * as THREE from 'three';
import { buildOutline, OUTLINE_GROW } from './selectionOutline';

function rock() {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial());
  mesh.position.set(0.5, 0.2, 0);
  g.add(mesh);
  g.position.set(3, 1, 4);
  g.scale.setScalar(2);
  return g;
}

describe('buildOutline', () => {
  it('makes one back-face shell per mesh of the source, a little larger than it', () => {
    const outline = buildOutline(rock());
    const shells: THREE.Mesh[] = [];
    outline.traverse((o) => o instanceof THREE.Mesh && shells.push(o));
    expect(shells).toHaveLength(1);
    expect((shells[0].material as THREE.Material).side).toBe(THREE.BackSide);
    expect(shells[0].scale.x).toBeCloseTo(1 + OUTLINE_GROW);
  });

  it('shares the source geometry instead of copying it', () => {
    const src = rock();
    const shell = buildOutline(src).children[0] as THREE.Mesh;
    expect(shell.geometry).toBe((src.children[0] as THREE.Mesh).geometry);
  });

  it('keeps the source transform so the halo sits on the object', () => {
    const outline = buildOutline(rock());
    expect(outline.position.toArray()).toEqual([3, 1, 4]);
    expect(outline.scale.x).toBe(2);
  });

  it('is drawn as an overlay, and never picked by the pointer', () => {
    const outline = buildOutline(rock());
    let hit: THREE.Object3D | null = null;
    outline.traverse((o) => o instanceof THREE.Mesh && (hit = o));
    expect(hit!.layers.isEnabled(2)).toBe(true);
    expect(hit!.raycast).not.toBe(THREE.Mesh.prototype.raycast);
  });
});
