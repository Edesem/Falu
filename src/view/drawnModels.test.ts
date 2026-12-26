// @vitest-environment jsdom
import * as THREE from 'three';
import { boxRound, shapeDistance } from '../sim/fieldShape';
import type { Pt } from '../sim/geom';
import type { Building, DrawnKind } from '../sim/map';
import { bareWorld } from '../sim/testing/testPose';
import { buildingModelUnmerged } from './buildings';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** An L with arms a unit and a half wide, turned a little. */
const outline: Pt[] = [[10, 10], [18, 11], [17.8, 12.5], [11.4, 11.7], [10.8, 17], [9.3, 16.8]];

function drawn(kind: DrawnKind, ring = outline): Building {
  return { id: 7, kind, ...boxRound([ring], 0.12), shape: [ring], done: true, progress: 1, required: 1 };
}

/** Where each planted thing stands on the map. */
function plants(b: Building, name: string): Pt[] {
  const model = buildingModelUnmerged(bareWorld(), b, { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' });
  model.updateMatrixWorld(true);
  const group = model.getObjectByName(name)!;
  const out: Pt[] = [];
  const at = new THREE.Vector3();
  const m = new THREE.Matrix4();
  group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        at.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
        out.push([at.x, at.z]);
      }
    } else if (o instanceof THREE.Mesh) {
      o.getWorldPosition(at);
      out.push([at.x, at.z]);
    }
  });
  return out;
}

describe.each([
  ['vineyard', 'vines'],
  ['orchard', 'trees'],
  ['reedBed', 'reeds'],
] as const)('a drawn %s', (kind, name) => {
  it('is planted inside its outline, all along both arms', () => {
    const at = plants(drawn(kind), name);
    for (const p of at) expect(shapeDistance(p, [outline])).toBeLessThan(0.1);
    expect(at.some(([x]) => x > 15)).toBe(true);
    expect(at.some(([, y]) => y > 15)).toBe(true);
  });

  it('has something growing even when it is narrow', () => {
    const thin: Pt[] = [[10, 10], [18, 10], [18, 10.3], [10, 10.3]];
    expect(plants(drawn(kind, thin), name).length).toBeGreaterThan(0);
  });

  it('grows more the larger it is, without end', () => {
    const big = plants(drawn(kind, [[10, 10], [60, 10], [60, 60], [10, 60]]), name);
    expect(big.length).toBeGreaterThan(plants(drawn(kind), name).length);
    expect(big.length).toBeLessThan(40000);
  });
});
