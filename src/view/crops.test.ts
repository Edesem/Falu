import * as THREE from 'three';
import type { Building } from '../sim/map';
import { field } from './crops';

describe('wheat field', () => {
  it('casts shadows that sway with the wheat', () => {
    const g = new THREE.Group();
    const b = { id: 1, kind: 'field', x: 2, y: 2, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    field(g, b, 'summer', 1);
    const wheat = g.children.find((c) => c instanceof THREE.InstancedMesh && c.castShadow) as THREE.InstancedMesh;
    expect(wheat).toBeDefined();
    expect(wheat.customDepthMaterial).toBeDefined();
    expect(wheat.customDepthMaterial!.onBeforeCompile).not.toBe(THREE.Material.prototype.onBeforeCompile);
  });
});
