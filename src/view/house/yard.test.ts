// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../../sim/building';
import { createInitialState } from '../../sim/state';
import { buildingModelUnmerged } from '../buildings';
import { ADULT_HEIGHT } from '../scale';
import { HouseMesh } from './houseMesh';
import { partBox, partsOf } from './parts';
import { firewood, well, type WellKind } from './yard';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

function drawn(make: (m: HouseMesh) => void): THREE.Group {
  const m = new HouseMesh(7);
  const g = new THREE.Group();
  make(m);
  m.finish(g, 1, false);
  g.userData.parts = m.parts;
  return g;
}
const surfaces = (g: THREE.Object3D) => {
  const names = new Set<string>();
  g.traverse((o) => void ((o as THREE.Mesh).isMesh && names.add(((o as THREE.Mesh).material as THREE.Material).name)));
  return names;
};

describe.each(['sweep', 'windlass'] as WellKind[])('a %s well', (kind) => {
  const g = drawn((m) => well(m, kind, false));

  it('has a stone ring to about the hip of a grown-up, wide enough for a bucket', () => {
    const ring = partBox(g, 'wellRing');
    const size = ring.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(ADULT_HEIGHT * 0.35);
    expect(size.y).toBeLessThan(ADULT_HEIGHT * 0.65);
    const bucket = partBox(g, 'bucket').getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(bucket.x * 2);
  });

  it('is of the same stone and wood as the houses', () => {
    expect(surfaces(g)).toContain('stone');
    expect(surfaces(g)).toContain('wood');
  });

  it('hangs its bucket over the water', () => {
    const at = partBox(g, 'bucket').getCenter(new THREE.Vector3());
    expect(Math.hypot(at.x, at.z)).toBeLessThan(0.06);
  });
});

it('the well a player builds is one of the two, and stands within its ground', () => {
  const s = createInitialState(1, 'x');
  const kinds = new Set<boolean>();
  for (let i = 0; i < 12; i++) {
    const b = addBuilding(s, 'well', { x: 20 + i * 2.3, y: 30, rot: 0 }, { done: true });
    const g = buildingModelUnmerged(s, b, { season: 'summer', inhabited: true, festive: false });
    expect(partsOf(g).wellRing).toHaveLength(1);
    kinds.add('wellRoof' in partsOf(g));
    const box = new THREE.Box3().setFromObject(g);
    const at = g.position;
    for (const v of [box.min, box.max]) {
      expect(Math.abs(v.x - at.x)).toBeLessThan(b.w / 2 + 0.02);
      expect(Math.abs(v.z - at.z)).toBeLessThan(b.h / 2 + 0.02);
    }
  }
  expect(kinds.size).toBe(2);
});

it('firewood is split logs of different shapes, stacked between stakes', () => {
  const g = drawn((m) => firewood(m, { long: 0.6, high: 0.2, tone: [1, 1, 1, 1] }));
  const size = partBox(g, 'firewood').getSize(new THREE.Vector3());
  expect(size.x).toBeCloseTo(0.6, 1);
  expect(size.y).toBeGreaterThan(0.15);
  expect(size.y).toBeLessThan(0.3);
  expect(surfaces(g)).toEqual(new Set(['wood']));
});
