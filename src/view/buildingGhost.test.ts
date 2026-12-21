// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { OVERLAY_LAYER } from './aoLayer';
import { buildingModelUnmerged } from './buildings';
import { buildGhost, ghostKey, ghostPose, GHOST_OPACITY } from './buildingGhost';

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
}

describe('buildGhost', () => {
  const s = createInitialState(1, 'Test');

  it('draws the real building model, with something to see', () => {
    expect(meshes(buildGhost(s, 'storehouse')).length).toBeGreaterThan(0);
  });

  it('makes every surface see-through, so the ground and neighbours show behind it', () => {
    for (const m of meshes(buildGhost(s, 'house'))) {
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        expect(mat.transparent).toBe(true);
        expect(mat.opacity).toBeLessThanOrEqual(GHOST_OPACITY);
        expect(mat.depthWrite).toBe(false);
      }
    }
  });

  it('is drawn on the overlay layer and cannot be picked or cast shadows', () => {
    for (const m of meshes(buildGhost(s, 'house'))) {
      expect(m.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
      expect(m.layers.isEnabled(0)).toBe(false);
      expect(m.castShadow).toBe(false);
    }
  });

  it('does not change the materials the real buildings share', () => {
    const real = buildingModelUnmerged(s, { id: -1, kind: 'house', x: 0, y: 0, rot: 0, w: 1, h: 1, required: 1, progress: 1, done: true }, { season: 'summer', inhabited: false, festive: false });
    const sharedBefore = meshes(real).map((m) => m.material);
    buildGhost(s, 'house');
    const again = buildingModelUnmerged(s, { id: -1, kind: 'house', x: 0, y: 0, rot: 0, w: 1, h: 1, required: 1, progress: 1, done: true }, { season: 'summer', inhabited: false, festive: false });
    for (const m of [...sharedBefore, ...meshes(again).map((x) => x.material)]) {
      for (const mat of Array.isArray(m) ? m : [m]) expect(mat.transparent && mat.opacity < 1).toBe(false);
    }
  });
});

describe('ghostKey', () => {
  it('differs for another kind, or for a house with other options', () => {
    expect(ghostKey('storehouse')).not.toBe(ghostKey('field'));
    expect(ghostKey('house', { size: 'small', roof: 'thatch', porch: false, shutters: '#fff' })).not.toBe(ghostKey('house', { size: 'large', roof: 'thatch', porch: false, shutters: '#fff' }));
  });
});

describe('ghostPose', () => {
  it('stands on the box, turned the way three.js turns', () => {
    const s = createInitialState(1, 'Test');
    const p = ghostPose(s, 'storehouse', { x: 20, y: 22, rot: 0.5, w: 1, h: 1 });
    expect(p.x).toBe(20);
    expect(p.z).toBe(22);
    expect(p.rotY).toBeCloseTo(-0.5);
    expect(Number.isFinite(p.y)).toBe(true);
  });
});
