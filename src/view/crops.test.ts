import * as THREE from 'three';
import type { Building } from '../sim/map';
import { pointInObb } from '../sim/geom';
import { field, swayMaterial, wind } from './crops';
import { rimLight } from './rimLight';
import { compile } from './shaderTestUtil';
import { NO_AO_LAYER } from './postFx';

describe('wheat field', () => {
  it('casts shadows that sway with the wheat', () => {
    const g = new THREE.Group();
    const b = { id: 1, kind: 'field', x: 2, y: 2, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    field(g, b, 'summer', 1);
    const wheat = g.children.find((c) => c instanceof THREE.InstancedMesh && c.castShadow) as THREE.InstancedMesh;
    expect(wheat).toBeDefined();
    expect(wheat.customDepthMaterial).toBeDefined();
    expect(wheat.customDepthMaterial!.onBeforeCompile).not.toBe(THREE.Material.prototype.onBeforeCompile);
    // Kept out of the occlusion pass, which would draw it unbent.
    expect(wheat.layers.isEnabled(NO_AO_LAYER) && !wheat.layers.isEnabled(0)).toBe(true);
  });

  it('plants only inside the field box when the field is turned', () => {
    const rot = 0.7;
    const b = { id: 1, kind: 'field', x: 20.3, y: 21.1, rot, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    // Placed as the building model does: at the centre, turned about y the opposite way to the sim's rotation.
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.y);
    g.rotation.y = -b.rot;
    field(g, b, 'summer', 1);
    g.updateMatrixWorld(true);
    const wheat = g.children.find((c) => c instanceof THREE.InstancedMesh && c.castShadow) as THREE.InstancedMesh;
    expect(wheat.count).toBeGreaterThan(100);
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (let i = 0; i < wheat.count; i++) {
      wheat.getMatrixAt(i, m);
      at.setFromMatrixPosition(m).applyMatrix4(wheat.matrixWorld);
      expect(pointInObb([at.x, at.z], b)).toBe(true);
    }
    // Some plants stand beyond the unturned square's reach, so the box really is turned.
    const far = Array.from({ length: wheat.count }, (_, i) => {
      wheat.getMatrixAt(i, m);
      at.setFromMatrixPosition(m).applyMatrix4(wheat.matrixWorld);
      return Math.max(Math.abs(at.x - b.x), Math.abs(at.z - b.y));
    });
    expect(Math.max(...far)).toBeGreaterThan(b.w / 2);
  });
});

describe('field edge flowers', () => {
  it('receive shadows, so their sunlit rim stays out of shade', () => {
    const g = new THREE.Group();
    const b = { id: 1, kind: 'field', x: 2, y: 2, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    field(g, b, 'summer', 1);
    const flowers = g.children.filter((c) => c instanceof THREE.InstancedMesh && !c.castShadow);
    expect(flowers.length).toBeGreaterThan(0);
    for (const f of flowers) expect(f.receiveShadow).toBe(true);
  });
});

describe('sway materials', () => {
  it('sway in the wind and keep the sunlit rim', () => {
    const shader = compile(swayMaterial('test-sway', '#ffffff', 0.1));
    expect(shader.uniforms.uWind).toBe(wind);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
    expect(shader.vertexShader).toContain('uniform float uWind;');
  });
});
