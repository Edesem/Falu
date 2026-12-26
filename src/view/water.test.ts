import * as THREE from 'three';
import { wind } from './crops';
import { LOOKS } from './looks';
import { compile, declaredUniforms } from './shaderTestUtil';
import { RIVER_BED, waterMaterial } from './water';
import { mirroredFrame } from './waterReflection';

const source = () => compile(waterMaterial().material);

describe('water material', () => {
  it('is carried along by the flow each vertex brings, on the shared wind clock', () => {
    const shader = source();
    expect(shader.uniforms.faluTime).toBe(wind);
    expect(shader.vertexShader).toContain('attribute vec2 flow;');
    expect(shader.fragmentShader).toContain('vFaluFlow');
    expect(shader.fragmentShader).toMatch(/normal = normalize\(\(viewMatrix \* vec4\(faluN, 0\.0\)\)\.xyz\)/);
  });

  it('has Voronoi cells, distortion, refraction, absorption and caustics, each fed by the depth', () => {
    const { fragmentShader } = source();
    expect(fragmentShader).toContain('faluVoronoi(');
    expect(fragmentShader).toContain('faluDistort');
    expect(fragmentShader).toContain('refract(');
    expect(fragmentShader).toMatch(/exp\(-faluAbsorb \* /);
    expect(fragmentShader).toContain('faluCaustics');
    expect(fragmentShader).toContain('vFaluDepth');
  });

  it('tiles and offsets its bed texture by uniforms', () => {
    const w = waterMaterial();
    const shader = compile(w.material);
    expect(shader.fragmentShader).toContain('* faluTiling + faluOffset');
    expect(w.uniforms.faluTiling.value).toBeInstanceOf(THREE.Vector2);
    expect(w.uniforms.faluOffset.value).toBeInstanceOf(THREE.Vector2);
  });

  it('owns its bed texture, so that it is freed with the scene', () => {
    const bed = new THREE.Texture();
    expect(waterMaterial(bed).material.userData.ownedTextures).toEqual([bed]);
  });

  it('ships the bed texture it names', () => {
    expect(Object.keys(import.meta.glob('/public/textures/*.jpg'))).toContain(`/public/${RIVER_BED}`);
  });

  it('blends towards the sky colour by Fresnel at grazing angles', () => {
    expect(source().fragmentShader).toMatch(/pow\(1\.0 - saturate\(dot\(normal, geometryViewDir\)\), 5\.0\)/);
    expect(source().fragmentShader).toContain('faluWaterSky');
  });

  it('mirrors the scenery of the last frame, and the sky where the look finds none', () => {
    const shader = source();
    expect(shader.fragmentShader).toContain('vec4 scenery = faluScenery(');
    expect(shader.fragmentShader).toContain('faluFrameReady > 0.5');
    for (const [name, uniform] of Object.entries(mirroredFrame)) expect(shader.uniforms[name], name).toBe(uniform);
  });

  it('hands the shader every uniform it declares', () => {
    const shader = source();
    const ours = declaredUniforms(shader.fragmentShader + shader.vertexShader).filter((n) => n.startsWith('falu'));
    expect(ours.length).toBeGreaterThan(8);
    for (const n of ours) expect(shader.uniforms[n], n).toBeDefined();
  });

  it('shows a plain bed until the texture has loaded', () => {
    const texture = new THREE.Texture();
    const w = waterMaterial(texture);
    expect(w.uniforms.faluBedLoaded.value).toBe(0);
    texture.image = { width: 4, height: 4 } as never;
    expect(w.uniforms.faluBedLoaded.value).toBe(1);
  });

  it('takes its colours and ripples from the season look', () => {
    const w = waterMaterial();
    w.setSeason('autumn');
    const look = LOOKS.autumn.water;
    expect(w.material.color.getHex()).toBe(new THREE.Color(look.color).getHex());
    expect(w.uniforms.faluFoamColor.value.getHex()).toBe(new THREE.Color(look.foam).getHex());
    expect(w.uniforms.faluRipple.value).toBe(look.ripple);
    expect(w.uniforms.faluSkyMix.value).toBe(look.skyMix);
    expect(w.uniforms.faluIce.value).toBe(0);
  });

  it('lies still and foamless under winter ice', () => {
    const w = waterMaterial();
    w.setSeason('winter');
    expect(w.uniforms.faluFoamAmount.value).toBe(0);
    expect(w.uniforms.faluRipple.value).toBe(0);
    expect(w.uniforms.faluIce.value).toBe(1);
  });

  it('caps the brightness of single ripple crests so bloom does not turn them into blobs', () => {
    expect(source().fragmentShader).toContain('outgoingLight = min(outgoingLight, vec3(FALU_GLINT_MAX));');
  });

  it('hashes without sin(), which goes to speckle on some GPUs once the clock has run for hours', () => {
    const src = source().fragmentShader;
    expect(src.slice(src.indexOf('float faluHash'), src.indexOf('float faluNoise'))).not.toContain('sin(');
  });
});
