import * as THREE from 'three';
import { mat } from './materials';
import { rimLight } from './rimLight';
import { compile } from './shaderTestUtil';

describe('mat', () => {
  it('gives every shared material the sunlit rim', () => {
    const m = mat('#a07050');
    expect(m.defines).toHaveProperty('FALU_RIM');
    expect(compile(m).uniforms.faluRimColor).toBe(rimLight.faluRimColor);
  });

  it('installs the rim chunk itself, so the shader never meets an undeclared rim uniform', () => {
    mat('#405060');
    expect(THREE.ShaderChunk.lights_pars_begin).toContain('uniform vec3 faluRimDir;');
  });
});
