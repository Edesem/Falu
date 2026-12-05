// @vitest-environment jsdom
import * as THREE from 'three';
import { Smoke } from './effects';
import { NO_AO_LAYER } from './postFx';

// jsdom has no 2D canvas: the textures fall back to plain ones.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

describe('chimney smoke', () => {
  it('keeps every puff out of the occlusion pass, which would draw it as a solid square', () => {
    const smoke = new Smoke();
    smoke.setSources([new THREE.Vector3(1, 1, 1)], 'winter');
    expect(smoke.group.children.length).toBeGreaterThan(0);
    for (const s of smoke.group.children) expect(s.layers.isEnabled(NO_AO_LAYER) && !s.layers.isEnabled(0)).toBe(true);
  });
});
