// @vitest-environment jsdom
import * as THREE from 'three';
import { applyCommand } from '../sim/commands';
import { shapeDistance } from '../sim/fieldShape';
import type { Pt } from '../sim/geom';
import { finishSite } from '../sim/orders';
import { bareWorld } from '../sim/testing/testPose';
import { fieldTool } from './fieldDraft';
import { fieldPreview, fieldShaders } from './fieldPreview';

const slope = (x: number) => x / 10;
const fillOf = (g: THREE.Group) => g.getObjectByName('fill') as THREE.Mesh | undefined;

function sown() {
  const s = bareWorld();
  s.resources.wood = 1000;
  expect(applyCommand(s, { type: 'drawField', points: [[10, 10], [13, 10], [13, 13], [10, 13]] })).toBeNull();
  finishSite(s, s.buildings[0].id, () => [0, 0]);
  return s;
}

/** The points the fill is made of, on the map. */
function filled(g: THREE.Group): Pt[] {
  const p = fillOf(g)!.geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i): Pt => [p.getX(i), p.getZ(i)]);
}

describe('the drawing on the ground', () => {
  it('fills only the new ground of an addition, at the ground', () => {
    const g = fieldPreview(sown(), { ...fieldTool(), points: [[12, 10], [15, 10], [15, 13], [12, 13]] }, slope);
    for (const [x] of filled(g)) expect(x).toBeGreaterThanOrEqual(12.9);
    const p = fillOf(g)!.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBeGreaterThan(slope(p.getX(i)));
  });

  it('fills what a cut takes from the fields, and no more', () => {
    const g = fieldPreview(sown(), { ...fieldTool('cut'), points: [[12, 9], [15, 9], [15, 15], [12, 15]] }, slope);
    for (const p of filled(g)) expect(shapeDistance(p, [[[12, 10], [13, 10], [13, 13], [12, 13]]])).toBeLessThan(0.02);
  });

  it('shows corners and an edge before there is a shape', () => {
    const g = fieldPreview(sown(), { ...fieldTool(), points: [[16, 10], [18, 10]] }, slope);
    expect(fillOf(g)).toBeUndefined();
    expect(g.children.length).toBeGreaterThan(2);
  });
});

describe('the field shaders made ready ahead', () => {
  const materials = (o: THREE.Object3D) => {
    const out = new Set<THREE.Material>();
    o.traverse((c) => c instanceof THREE.Mesh && out.add(c.material as THREE.Material));
    return out;
  };

  it('hold every material a drawing is shown with, and the stooks of a harvested field', () => {
    const ready = fieldShaders();
    const s = sown();
    const L: Pt[] = [[13, 10], [16, 10], [16, 13], [13, 13]];
    const shown = [
      { ...fieldTool(), points: L },
      { ...fieldTool(), points: [[10, 10], [12, 10], [12, 12]] as Pt[] },
      { ...fieldTool('cut'), points: L.map(([x, y]): Pt => [x - 2, y]) },
    ];
    for (const tool of shown) for (const m of materials(fieldPreview(s, tool, slope))) expect(materials(ready)).toContain(m);
    expect(ready.getObjectByName('stooks')).toBeInstanceOf(THREE.InstancedMesh);
  });
});
