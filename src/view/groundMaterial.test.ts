import * as THREE from 'three';
import { createGroundWeights } from './groundWeights';
import { groundMaterial, GROUND_TEXTURES, FLOWER_AMOUNT, FURROW_AMOUNT } from './groundMaterial';
import { LOOKS } from './looks';
import balance from '../sim/balance.json';
import { bladeMeanColor } from './grass';
import { compile, declaredUniforms } from './shaderTestUtil';

const fakeTextures = () => ({ grass: new THREE.Texture(), dirt: new THREE.Texture(), forest: new THREE.Texture(), flowers: new THREE.Texture(), grassDry: new THREE.Texture(), grassLush: new THREE.Texture(), flowers2: new THREE.Texture() });

const make = () => {
  const textures = fakeTextures();
  return groundMaterial(createGroundWeights({ width: 10, height: 6 }), { width: 10, height: 6 }, textures);
};

describe('ground material', () => {
  it('names its repeating textures, with extra meadow variants', () => {
    expect(GROUND_TEXTURES).toEqual({
      grass: 'textures/grass.jpg',
      dirt: 'textures/dirt.jpg',
      forest: 'textures/forest-floor.jpg',
      flowers: 'textures/flower-meadow.jpg',
      grassDry: 'textures/grass-dry.jpg',
      grassLush: 'textures/grass-lush.jpg',
      flowers2: 'textures/flower-meadow-2.jpg',
    });
  });

  it('ships every texture it names', () => {
    const shipped = Object.keys(import.meta.glob('/public/textures/*.jpg'));
    for (const path of Object.values(GROUND_TEXTURES)) expect(shipped).toContain(`/public/${path}`);
  });

  it('drifts between several meadow textures in broad patches, so one pattern never covers the whole field', () => {
    const { fragmentShader } = compile(make().material);
    for (const u of ['faluGrassDry', 'faluGrassLush', 'faluFlowers2']) expect(fragmentShader).toContain(`uniform sampler2D ${u}`);
    expect(fragmentShader).toContain('faluMeadowVariant');
  });

  it('fades paths, plots and shores out beyond the map and keeps the meadow tint there, so the hills match the ground', () => {
    const { fragmentShader } = compile(make().material);
    expect(fragmentShader).toContain('faluOutside');
    expect(fragmentShader).toContain('faluKeep');
    // The weight maps are mirrored past the edge, so their edge texels do not streak outwards.
    expect(fragmentShader).toContain('texture2D(faluW2, mir)');
  });

  it('blends the flower meadow into the grass in drifts, by season (#286)', () => {
    const shader = compile(make().material);
    expect(shader.fragmentShader).toContain('uniform sampler2D faluFlowers');
    expect(shader.fragmentShader).toContain('faluAlbedo(faluFlowers');
    expect(FLOWER_AMOUNT.spring).toBeGreaterThan(0);
    expect(FLOWER_AMOUNT.summer).toBeGreaterThan(0);
    expect(FLOWER_AMOUNT.winter).toBe(0);
    const g = make();
    const s = compile(g.material);
    g.setSeason('summer');
    expect(s.uniforms.faluFlowerAmount.value).toBe(FLOWER_AMOUNT.summer);
    g.setSeason('winter');
    expect(s.uniforms.faluFlowerAmount.value).toBe(0);
  });

  it('blends the grass, dirt and forest textures by the weight maps, sampled by world position', () => {
    const shader = compile(make().material);
    // World position, so the weight map stays aligned however the ground mesh is placed (#285).
    expect(shader.vertexShader).toContain('vFaluXZ = (modelMatrix * vec4(transformed, 1.0)).xz');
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
  });

  it('uses no reserved GLSL words as names, which strict compilers reject', () => {
    const { fragmentShader } = compile(make().material);
    for (const word of ['packed', 'common', 'partition', 'active', 'filter', 'input', 'output', 'sample']) {
      expect(fragmentShader, word).not.toMatch(new RegExp(`\\b(vec3|vec4|float|vec2)\\s+${word}\\b`));
    }
  });

  it('shows no texture detail until a texture has loaded, judged by the image arriving, not its colour (#282)', () => {
    const textures = fakeTextures();
    const g = groundMaterial(createGroundWeights({ width: 10, height: 6 }), { width: 10, height: 6 }, textures);
    const shader = compile(g.material);
    expect(shader.fragmentShader).toContain('uniform vec4 faluLoaded');
    expect(shader.fragmentShader).not.toContain('step(0.02');
    expect((shader.uniforms.faluLoaded.value as THREE.Vector4).toArray()).toEqual([0, 0, 0, 0]);
    // A very dark image still counts as loaded.
    textures.dirt.image = { width: 64, height: 64 };
    expect((shader.uniforms.faluLoaded.value as THREE.Vector4).toArray()).toEqual([0, 1, 0, 0]);
  });

  it('reads the mean of each texture from its own top mip level, whatever its size (#282)', () => {
    const { fragmentShader } = compile(make().material);
    expect(fragmentShader).toContain('textureSize(t, 0)');
    expect(fragmentShader).not.toContain('11.0');
  });

  it('does not touch the colour uniforms when the season has not changed', () => {
    const g = make();
    const shader = compile(g.material);
    const street = shader.uniforms.faluStreet.value as THREE.Color;
    g.setSeason('summer');
    street.set('#123456');
    g.setSeason('summer');
    expect(street.getHexString()).toBe('123456');
    g.setSeason('autumn');
    expect(street.getHexString()).not.toBe('123456');
  });

  it('owns the weight maps so they are freed with the scene', () => {
    const g = make();
    expect(g.material.userData.ownedTextures).toEqual(expect.arrayContaining([g.weightTextures.w1, g.weightTextures.w2]));
    expect(g.weightTextures.w2.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(g.weightTextures.w1.colorSpace).toBe(THREE.NoColorSpace);
  });

  it('tints the meadow toward the blades\' average colour as the camera draws away, from the balance and look numbers', () => {
    const g = make();
    const shader = compile(g.material);
    const T = balance.grass.ground;
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      g.setSeason(season);
      expect((shader.uniforms.faluBladeMean.value as THREE.Color).toArray()).toEqual(bladeMeanColor(season).toArray());
      const tint = shader.uniforms.faluTint.value as THREE.Vector3;
      expect(tint.x).toBe(T.tintFrom);
      expect(tint.y).toBe(T.tintTo);
      expect(tint.z).toBe(season === 'winter' ? 0 : T.tint);
    }
    expect(shader.fragmentShader).toContain('length(vViewPosition)');
    expect(shader.fragmentShader).toContain('faluBladeMean');
    expect(shader.fragmentShader).toContain('faluTint');
  });

  it('darkens meadow ground a little under the grass, so gaps between blades read as depth', () => {
    const g = make();
    const shader = compile(g.material);
    g.setSeason('summer');
    expect(shader.uniforms.faluMeadowAo.value).toBe(balance.grass.ground.ao);
    g.setSeason('winter');
    expect(shader.uniforms.faluMeadowAo.value).toBe(0);
    expect(shader.fragmentShader).toContain('faluMeadowAo');
  });

  it('cuts furrows into garden soil along the plot rows, by season (#286)', () => {
    const shader = compile(make().material);
    expect(shader.fragmentShader).toContain('uniform sampler2D faluW3');
    expect(shader.fragmentShader).toContain('texture2D(faluW3');
    expect(FURROW_AMOUNT.summer).toBeGreaterThan(0);
    expect(FURROW_AMOUNT.winter).toBe(0);
    const g = make();
    const s = compile(g.material);
    g.setSeason('summer');
    expect(s.uniforms.faluFurrowAmount.value).toBe(FURROW_AMOUNT.summer);
    g.setSeason('winter');
    expect(s.uniforms.faluFurrowAmount.value).toBe(0);
    expect(g.weightTextures.w3.magFilter).toBe(THREE.NearestFilter);
  });
});

describe('flower textures', () => {
  it('blend smoothly between the two wildflower meadows and are not sampled where nothing blooms', () => {
    const { fragmentShader } = compile(make().material);
    expect(fragmentShader).toContain('if (bloom > 0.01)');
    expect(fragmentShader).not.toMatch(/faluNoise\(gp \* 0\.05 \+ 3\.0\) > 0\.5/);
  });
});

describe('ground texture repeat', () => {
  it('breaks up the tiling with a slow brightness and hue drift that does not repeat', async () => {
    const { GROUND_GLSL } = await import('./groundMaterial');
    expect(GROUND_GLSL).toContain('faluMacro');
  });
});
