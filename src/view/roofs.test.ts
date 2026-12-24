import * as THREE from 'three';
import { mat } from './materials';
import { gableRoof, hippedRoof } from './roofs';

const [hw, len, wallTop, rise] = [0.26, 0.74, 0.38, 0.4];
const roofed = (hip: number) => {
  const g = new THREE.Group();
  hippedRoof(g, hw, len, wallTop, rise, mat('#7a5236'), mat('#8a6040'), 0.07, 1, 0.07, hip);
  g.updateMatrixWorld(true);
  return g;
};
const meshNamed = (g: THREE.Object3D, name: string) => g.getObjectByName(name) as THREE.Mesh;

describe('a hipped roof', () => {
  it('with no hip covers what a gable roof covers', () => {
    const gable = new THREE.Group();
    gableRoof(gable, hw, len, wallTop, rise, mat('#7a5236'), mat('#8a6040'), 0.07);
    const [a, b] = [new THREE.Box3().setFromObject(gable, true), new THREE.Box3().setFromObject(roofed(0), true)];
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(b.min[axis]).toBeCloseTo(a.min[axis], 1);
      expect(b.max[axis]).toBeCloseTo(a.max[axis], 1);
    }
  });

  it('shortens the ridge as the ends slope further down', () => {
    const ridge = (hip: number) => new THREE.Box3().setFromObject(meshNamed(roofed(hip), 'ridge'), true).getSize(new THREE.Vector3()).z;
    expect(ridge(0.5)).toBeLessThan(ridge(0) - 0.2);
    expect(ridge(1)).toBeLessThan(ridge(0.5) - 0.2);
  });

  it.each([0, 0.45, 1])('is a closed skin facing outwards (hip %s)', (hip) => {
    const geometry = meshNamed(roofed(hip), 'roofSlope').geometry;
    const at = geometry.getAttribute('position');
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(at, i);
    const key = (v: THREE.Vector3) => v.toArray().map((n) => n.toFixed(4)).join();
    const edges = new Map<string, number>();
    let volume = 0;
    for (let i = 0; i < at.count; i += 3) {
      const tri = [corner(i), corner(i + 1), corner(i + 2)];
      volume += tri[0].dot(tri[1].clone().cross(tri[2])) / 6;
      for (let e = 0; e < 3; e++) {
        const [a, b] = [key(tri[e]), key(tri[(e + 1) % 3])];
        edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
      }
    }
    for (const [edge, n] of edges) expect(edges.get(edge.split('>').reverse().join('>')), edge).toBe(n);
    expect(volume).toBeGreaterThan(0);
  });

  it('covers the end wall where the street eave stops at it', () => {
    const g = new THREE.Group();
    hippedRoof(g, hw, len, wallTop, rise, mat('#7a5236'), mat('#8a6040'), 0.07, 1, 0, 1);
    g.updateMatrixWorld(true);
    for (const x of [0, hw * 0.5, hw * 0.95]) {
      const from = new THREE.Vector3(x, 5, -len / 2 + 0.002);
      const [hit] = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObject(meshNamed(g, 'roofSlope'));
      expect(hit.point.y, `at ${x}`).toBeGreaterThanOrEqual(wallTop);
    }
  });

  it('shares its geometry between houses alike', () => {
    expect(meshNamed(roofed(0.45), 'roofSlope').geometry).toBe(meshNamed(roofed(0.45), 'roofSlope').geometry);
  });
});
