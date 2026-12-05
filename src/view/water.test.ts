import * as THREE from 'three';
import { wind } from './crops';
import { LOOKS } from './looks';
import { compile, declaredUniforms } from './shaderTestUtil';
import { waterMaterial } from './water';

describe('water material', () => {
  it('ripples with a scrolling noise normal, driven by the shared wind clock', () => {
    const { material } = waterMaterial();
    const shader = compile(material);
    expect(shader.uniforms.faluTime).toBe(wind);
    expect(shader.fragmentShader).toContain('faluWaves(');
    expect(shader.fragmentShader).toMatch(/normal = normalize\(\(viewMatrix \* vec4\(waveN, 0\.0\)\)\.xyz\)/);
  });

  it('blends towards the sky colour by Fresnel at grazing angles', () => {
    const shader = compile(waterMaterial().material);
    expect(shader.fragmentShader).toMatch(/pow\(1\.0 - saturate\(dot\(normal, geometryViewDir\)\), 5\.0\)/);
    expect(shader.fragmentShader).toContain('faluWaterSky');
  });

  it('draws a soft foam band along the shore from the shore mask', () => {
    const shader = compile(waterMaterial().material);
    expect(shader.fragmentShader).toContain('texture2D(alphaMap, vAlphaMapUv)');
    expect(shader.fragmentShader).toContain('faluFoamColor');
  });

  it('hands the shader every uniform it declares', () => {
    const shader = compile(waterMaterial().material);
    const ours = declaredUniforms(shader.fragmentShader + shader.vertexShader).filter((n) => n.startsWith('falu'));
    expect(ours.length).toBeGreaterThan(4);
    for (const n of ours) expect(shader.uniforms[n], n).toBeDefined();
  });

  it('takes its colours and ripples from the season look', () => {
    const w = waterMaterial();
    w.setSeason('autumn');
    const look = LOOKS.autumn.water;
    expect(w.material.color.getHex()).toBe(new THREE.Color(look.color).getHex());
    expect(w.uniforms.faluFoamColor.value.getHex()).toBe(new THREE.Color(look.foam).getHex());
    expect(w.uniforms.faluRipple.value).toBe(look.ripple);
    expect(w.uniforms.faluSkyMix.value).toBe(look.skyMix);
    expect(w.material.opacity).toBe(look.opacity);
  });

  it('lies still and foamless under winter ice', () => {
    const w = waterMaterial();
    w.setSeason('winter');
    expect(w.uniforms.faluFoamAmount.value).toBe(0);
    expect(w.uniforms.faluRipple.value).toBe(0);
  });

  it('reflects the sky of the moment', () => {
    const w = waterMaterial();
    w.setSky('#ff8000');
    expect(w.uniforms.faluWaterSky.value.getHex()).toBe(0xff8000);
  });
});

describe('water glints', () => {
  it('caps the brightness of single ripple crests so bloom does not turn them into blobs', () => {
    expect(compile(waterMaterial().material).fragmentShader).toContain('outgoingLight = min(outgoingLight, vec3(FALU_GLINT_MAX));');
  });
});

describe('water noise', () => {
  it('hashes without sin(), which goes to speckle on some GPUs once the clock has run for hours', () => {
    const src = compile(waterMaterial().material).fragmentShader;
    const hash = src.slice(src.indexOf('float faluHash'), src.indexOf('float faluNoise'));
    expect(hash).not.toContain('sin(');
  });
});
