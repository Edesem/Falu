import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildGrass, grassMaterial } from './grass';
import { LOOKS } from './looks';
import { rimLight } from './rimLight';
import { compile, declaredUniforms } from './shaderTestUtil';

describe('grass material', () => {
  it('shades each blade from a dark root to a bright tip, in the season colours', () => {
    const shader = compile(grassMaterial('autumn'));
    expect(shader.uniforms.faluGrassRoot.value.toArray()).toEqual(LOOKS.autumn.grass.root);
    expect(shader.uniforms.faluGrassTip.value.toArray()).toEqual(LOOKS.autumn.grass.tip);
    expect(shader.fragmentShader).toContain('mix(faluGrassRoot, faluGrassTip, vFaluH)');
    expect(shader.vertexShader).toContain('vFaluH = ');
  });

  it('glows through when looking towards the sun, with the shared sun uniforms', () => {
    const shader = compile(grassMaterial('summer'));
    expect(shader.uniforms.faluGrassGlow.value).toBe(LOOKS.summer.grass.glow);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
    expect(shader.fragmentShader).toContain('faluGrassGlow * faluRimColor');
  });

  it('still sways in the wind', () => {
    expect(compile(grassMaterial('spring')).vertexShader).toContain('uniform float uWind;');
  });

  it('hands the shader every uniform it declares', () => {
    const shader = compile(grassMaterial('spring'));
    const ours = declaredUniforms(shader.fragmentShader + shader.vertexShader).filter((n) => n.startsWith('faluGrass'));
    expect(ours.length).toBe(3);
    for (const n of ours) expect(shader.uniforms[n]).toBeDefined();
  });

  it('compiles its own program, apart from the other swaying plants', () => {
    const plain = grassMaterial('spring').customProgramCacheKey();
    expect(plain).toContain('grass');
  });

  it('is what the meadow grass is drawn with', () => {
    const g = buildGrass(createInitialState(1), 'summer');
    const tufts = g.children[0] as THREE.InstancedMesh;
    expect(tufts.material).toBe(grassMaterial('summer'));
  });
});
