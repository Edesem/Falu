import * as THREE from 'three';
import { installShadeTint, SHADE_TINT } from './shadeTint';

describe('installShadeTint', () => {
  it('tints the light that reaches shaded surfaces in every lit material', () => {
    installShadeTint();
    expect(THREE.ShaderChunk.lights_fragment_end).toContain('reflectedLight.indirectDiffuse *= vec3(');
    expect(THREE.ShaderChunk.lights_fragment_end).toContain(SHADE_TINT.map((v) => v.toFixed(3)).join(', '));
  });

  it('patches the chunk only once however often it is installed', () => {
    installShadeTint();
    installShadeTint();
    expect(THREE.ShaderChunk.lights_fragment_end.split('indirectDiffuse *=').length).toBe(2);
  });

  it('leans the shade warm-violet: red and blue above green', () => {
    expect(SHADE_TINT[0]).toBeGreaterThan(SHADE_TINT[1]);
    expect(SHADE_TINT[2]).toBeGreaterThan(SHADE_TINT[1]);
  });
});
