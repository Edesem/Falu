// @vitest-environment jsdom
import * as THREE from 'three';
import { Birds, Smoke, Weather } from './effects';
import { NO_AO_LAYER, OVERLAY_LAYER } from './postFx';

// jsdom has no 2D canvas: the textures fall back to plain ones.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

describe('chimney smoke', () => {
  it('draws its puffs with the overlays, after the occlusion, so they sort with the other see-through things there', () => {
    const smoke = new Smoke();
    smoke.setSources([new THREE.Vector3(1, 1, 1)], 'winter');
    expect(smoke.group.children.length).toBeGreaterThan(0);
    for (const s of smoke.group.children) expect(s.layers.isEnabled(OVERLAY_LAYER) && !s.layers.isEnabled(0)).toBe(true);
  });
});

describe('birds', () => {
  it('flap without casting contact shade: their wings stay out of the occlusion pass', () => {
    const birds = new Birds(10, 10);
    const meshes: THREE.Object3D[] = [];
    birds.group.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o));
    expect(meshes.length).toBeGreaterThan(0);
    for (const m of meshes) expect(m.layers.isEnabled(NO_AO_LAYER) && !m.layers.isEnabled(0)).toBe(true);
  });
});

describe('snow and rain', () => {
  it('are drawn with the overlays, after the occlusion', () => {
    expect(new Weather(10, 10).points.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
  });
});
