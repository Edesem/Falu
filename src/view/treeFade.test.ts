import * as THREE from 'three';
import { lightFromOutside } from './ezTreeLibrary';
import { FADE_ATTRIBUTE, FADE_MS, createFadeAttribute, ditherKeeps, fadeAlpha, fadeValue, fadeMaterial, fadeProgress, patchFadeShader, withFade } from './treeFade';

describe('fade timing', () => {
  it('runs from 0 to 1 over FADE_MS and stays inside that range', () => {
    expect(fadeProgress(1000, 1000)).toBe(0);
    expect(fadeProgress(1000 + FADE_MS / 2, 1000)).toBeCloseTo(0.5);
    expect(fadeProgress(1000 + FADE_MS * 3, 1000)).toBe(1);
    expect(fadeProgress(900, 1000)).toBe(0);
  });

  it('fades the old model out as the new one fades in, always adding up to one', () => {
    for (const p of [0, 0.25, 0.6, 1]) expect(fadeAlpha(true, p) + fadeAlpha(false, p)).toBeCloseTo(1);
    expect(fadeAlpha(false, 0)).toBe(0);
    expect(fadeAlpha(true, 0)).toBe(1);
  });
});

describe('fade geometry and material', () => {
  it('starts every instance fully opaque', () => {
    const a = createFadeAttribute(4);
    expect([...a.array]).toEqual([1, 1, 1, 1]);
  });

  it('shares the model buffers but carries its own fade attribute', () => {
    const src = new THREE.BoxGeometry(1, 1, 1);
    src.computeBoundingSphere();
    const g = withFade(src, createFadeAttribute(2));
    expect(g.attributes.position).toBe(src.attributes.position);
    expect(g.index).toBe(src.index);
    expect(g.getAttribute(FADE_ATTRIBUTE)).toBeDefined();
    expect(src.getAttribute(FADE_ATTRIBUTE)).toBeUndefined();
    expect(g.boundingSphere).not.toBeNull();
  });

  it('adds a dithered discard to both shaders', () => {
    const shader = {
      vertexShader: '#include <common>\nvoid main(){\n#include <begin_vertex>\n}',
      fragmentShader: '#include <common>\nvoid main(){\n#include <clipping_planes_fragment>\n}',
    };
    patchFadeShader(shader);
    expect(shader.vertexShader).toContain(`attribute float ${FADE_ATTRIBUTE}`);
    expect(shader.vertexShader).toContain('vFade =');
    expect(shader.fragmentShader).toContain('discard');
  });

  it('leaves the shared material alone and patches only the copy', () => {
    const base = new THREE.MeshPhongMaterial();
    const copy = fadeMaterial(base);
    expect(copy).not.toBe(base);
    expect(base.onBeforeCompile).not.toBe(copy.onBeforeCompile);
    const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>' };
    copy.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain('discard');
  });

  it("keeps the base material's own shader patch, so the crown lighting survives the fade wrapper", () => {
    const base = new THREE.MeshPhongMaterial();
    lightFromOutside(base);
    const copy = fadeMaterial(base);
    const shader = {
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <clipping_planes_fragment>\n#include <normal_fragment_begin>',
    };
    copy.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain('discard');
    expect(shader.fragmentShader).not.toContain('normal *= faceDirection');
    expect(copy.customProgramCacheKey()).toContain('faluTreeFade');
    expect(copy.customProgramCacheKey()).toContain(base.customProgramCacheKey());
  });

  it('gives a faded copy of a plain material a different program key from the original', () => {
    const base = new THREE.MeshPhongMaterial();
    expect(fadeMaterial(base).customProgramCacheKey()).not.toBe(base.customProgramCacheKey());
  });
});

describe('cross-fade dither', () => {
  it('draws every pixel from exactly one of the two models, so a tree never thins out mid-fade', () => {
    for (const p of [0.1, 0.25, 0.5, 0.75, 0.9])
      for (let n = 0; n < 1; n += 0.01) {
        const incoming = ditherKeeps(fadeValue(false, p), n);
        const outgoing = ditherKeeps(fadeValue(true, p), n);
        expect(incoming !== outgoing).toBe(true);
      }
  });

  it('draws a finished fade in full and a finished fade-out not at all', () => {
    for (let n = 0; n < 1; n += 0.05) {
      expect(ditherKeeps(fadeValue(false, 1), n)).toBe(true);
      expect(ditherKeeps(fadeValue(true, 1), n)).toBe(false);
      expect(ditherKeeps(fadeValue(false, 0), n)).toBe(false);
      expect(ditherKeeps(fadeValue(true, 0), n)).toBe(true);
    }
  });

  it('is what the shader does too', () => {
    const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>' };
    patchFadeShader(shader);
    expect(shader.fragmentShader).toContain('vFade > 1.5');
  });
});
