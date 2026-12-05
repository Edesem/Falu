import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildGrass, grassMaterial, GRASS_SWAY } from './grass';
import { LOOKS } from './looks';
import { NO_AO_LAYER } from './postFx';
import { swayMaterial } from './crops';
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

  it('does not glow where the blade stands in shadow', () => {
    expect(compile(grassMaterial('summer')).fragmentShader).toContain('faluRimColor * faluSunLit');
  });

  it('runs the gradient over each blade\'s own height, so short and leaning blades still reach the tip colour', () => {
    const shader = compile(grassMaterial('spring'));
    expect(shader.vertexShader).toContain('attribute float faluH;');
    expect(shader.vertexShader).toContain('vFaluH = faluH;');
    const tufts = buildGrass(createInitialState(1), 'spring').children[0] as THREE.InstancedMesh;
    const h = tufts.geometry.getAttribute('faluH');
    const values = Array.from(h.array as Float32Array);
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBe(1);
    // Every blade has its tip at 1: three tip vertices per blade, five blades.
    expect(values.filter((v) => v === 1).length).toBe(15);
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
    expect(plain).toContain('grass|');
    expect(plain).toContain(`sway${GRASS_SWAY}`);
    expect(plain).toContain('rim|');
  });

  it('leaves the shared sway materials alone', () => {
    const grass = grassMaterial('winter');
    const sway = swayMaterial('grass-winter', '#ffffff', GRASS_SWAY);
    expect(sway).not.toBe(grass);
    expect(sway.vertexColors).toBe(true);
    expect(compile(sway).fragmentShader).not.toContain('faluGrassRoot');
  });

  it('is what the meadow grass is drawn with', () => {
    const g = buildGrass(createInitialState(1), 'summer');
    const tufts = g.children[0] as THREE.InstancedMesh;
    expect(tufts.material).toBe(grassMaterial('summer'));
    // The occlusion pass would draw it unbent.
    expect(tufts.layers.isEnabled(NO_AO_LAYER)).toBe(true);
    expect(tufts.layers.isEnabled(0)).toBe(false);
  });
});
