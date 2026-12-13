import * as THREE from 'three';
import { createGroundWeights } from './groundWeights';
import { groundMaterial, GROUND_TEXTURES } from './groundMaterial';
import { LOOKS } from './looks';
import { compile, declaredUniforms } from './shaderTestUtil';
import { rgb } from './groundColor';

const make = () => {
  const textures = { grass: new THREE.Texture(), dirt: new THREE.Texture(), forest: new THREE.Texture() };
  return groundMaterial(createGroundWeights({ width: 10, height: 6 }), { width: 10, height: 6 }, textures);
};

describe('ground material', () => {
  it('names its three repeating textures', () => {
    expect(GROUND_TEXTURES).toEqual({ grass: 'textures/grass.jpg', dirt: 'textures/dirt.jpg', forest: 'textures/forest-floor.jpg' });
  });

  it('blends the grass, dirt and forest textures by the weight maps, sampled by world position', () => {
    const shader = compile(make().material);
    expect(shader.vertexShader).toContain('vFaluXZ = position.xz');
    for (const n of ['faluW1', 'faluW2', 'faluGrass', 'faluDirt', 'faluForest']) expect(shader.fragmentShader).toContain(`uniform sampler2D ${n}`);
    expect(shader.fragmentShader).toContain('texture2D(faluW1');
    expect(shader.fragmentShader).toContain('faluAlbedo(faluGrass');
    expect(shader.fragmentShader).toContain('faluAlbedo(faluDirt');
    expect(shader.fragmentShader).toContain('faluAlbedo(faluForest');
    // The old painted map is gone: the colour comes from the textures, not a baked `map`.
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>');
  });

  it('breaks up the tiling and the borders between materials with noise', () => {
    const shader = compile(make().material);
    expect(shader.fragmentShader).toContain('faluNoise(');
    expect(shader.fragmentShader).toContain('smoothstep(');
  });

  it('hands the shader every uniform it declares', () => {
    const shader = compile(make().material);
    const ours = declaredUniforms(shader.fragmentShader + shader.vertexShader).filter((n) => n.startsWith('falu'));
    expect(ours.length).toBeGreaterThan(8);
    for (const n of ours) expect(shader.uniforms[n], n).toBeDefined();
  });

  it('takes its tints from the season look, and shows less texture detail under snow', () => {
    const g = make();
    g.setSeason('autumn');
    const shader = compile(g.material);
    const forest = shader.uniforms.faluForestColor.value as THREE.Color;
    expect(forest.getHexString()).toBe(new THREE.Color(LOOKS.autumn.forestFloor).getHexString());
    const detailAutumn = shader.uniforms.faluDetail.value as number;
    g.setSeason('winter');
    expect((shader.uniforms.faluStreet.value as THREE.Color).getHexString()).toBe(new THREE.Color(LOOKS.winter.street).getHexString());
    expect(shader.uniforms.faluDetail.value as number).toBeLessThan(detailAutumn);
    expect(rgb('#ffffff')).toEqual([1, 1, 1]);
  });

  it('owns the weight maps so they are freed with the scene', () => {
    const g = make();
    expect(g.material.userData.ownedTextures).toEqual(expect.arrayContaining([g.weightTextures.w1, g.weightTextures.w2]));
    expect(g.weightTextures.w2.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(g.weightTextures.w1.colorSpace).toBe(THREE.NoColorSpace);
  });
});
