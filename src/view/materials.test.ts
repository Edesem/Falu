import { mat } from './materials';
import { rimLight } from './rimLight';
import { compile } from './shaderTestUtil';

describe('mat', () => {
  it('gives every shared material the sunlit rim', () => {
    const m = mat('#a07050');
    expect(m.defines).toHaveProperty('FALU_RIM');
    expect(compile(m).uniforms.faluRimColor).toBe(rimLight.faluRimColor);
  });
});
