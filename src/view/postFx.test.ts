import * as THREE from 'three';
import { daylight } from './daylight';
import { PIXEL_LOOK_EXTRAS, DofPass, DofShader, AoApplyPass, AoPass, AoShader, BloomPass, FinalPass, FinalShader, patchDepthReads, applyLook, PostFx, sceneSamples, markOverlay, OVERLAY_LAYER, OverlayPass, ScenePass, seeAllLayers } from './postFx';
import { lookParams } from './postLook';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { PALETTE } from '../ui/mapPixels';
import { mirroredFrame } from './waterReflection';

/** Uniform names a GLSL source declares. */
const declared = (src: string) => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();

/** A depth texture standing in for one of the composer's targets', and a holder pointing at it. */
const depthTex = () => new THREE.DepthTexture(1, 1);
const newAo = (scene: THREE.Scene, camera: THREE.Camera, depth = { value: null as THREE.Texture | null }) => new AoPass(scene, camera, depth, depthTex());

describe('post-processing shaders', () => {
  it('ao: declares exactly the uniforms it is given', () => {
    expect(declared(AoShader.fragmentShader)).toEqual(Object.keys(AoShader.uniforms).sort());
  });

  it('final: declares exactly the uniforms it is given, bar the exposure that three\'s tone mapping chunk declares', () => {
    expect(declared(FinalShader.fragmentShader)).toEqual(Object.keys(FinalShader.uniforms).filter((k) => k !== 'toneMappingExposure').sort());
    expect(FinalShader.uniforms).toHaveProperty('toneMappingExposure');
  });
});

describe('the final shader', () => {
  const src = FinalShader.fragmentShader;
  const at = (s: string) => {
    const i = src.indexOf(s);
    expect(i, `${s} is in the shader`).toBeGreaterThanOrEqual(0);
    return i;
  };

  it('tone maps like three\'s OutputShader: its chunk, every mapping, then the sRGB transfer', () => {
    at('#include <tonemapping_pars_fragment>');
    for (const m of ['LINEAR', 'REINHARD', 'CINEON', 'ACES_FILMIC', 'AGX', 'NEUTRAL', 'CUSTOM']) at(`${m}_TONE_MAPPING`);
    at('ACESFilmicToneMapping(');
    expect(src).toContain('#ifdef SRGB_TRANSFER');
    at('sRGBTransferOETF(');
  });

  it('does not include three\'s colour space chunk, which three adds to every shader material itself', () => {
    expect(src).not.toContain('colorspace_pars_fragment');
  });

  it('adds the bloom before the haze, then tone maps, converts to sRGB, and only then grades the display colour', () => {
    const bloom = at('texture2D(tBloom, vUv).rgb');
    const haze = at('float haze = 1.0 - exp');
    const shafts = at('shafts /= float(RAY_SAMPLES)');
    const tone = at('ACESFilmicToneMapping(');
    const srgb = at('sRGBTransferOETF(');
    const grade = at('Split toning');
    const clamp = at('clamp(c, 0.0, 1.0)');
    expect(bloom).toBeLessThan(haze);
    expect(shafts).toBeLessThan(tone);
    expect(tone).toBeLessThan(srgb);
    expect(srgb).toBeLessThan(grade);
    expect(grade).toBeLessThan(clamp);
  });

  it('keeps the haze\'s 24 light shaft samples', () => {
    expect(src).toContain('const int RAY_SAMPLES = 24;');
  });
});

describe('applyLook', () => {
  const make = (s: typeof AoShader | typeof FinalShader) => new THREE.ShaderMaterial({ ...s, uniforms: THREE.UniformsUtils.clone(s.uniforms) });
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const bloom = { strength: 0, radius: 0, threshold: 0 };
  const ao = newAo(new THREE.Scene(), camera);
  const aoApply = make(AoShader);

  it('writes the grade, haze and bloom settings for the moment into the passes', () => {
    const final = make(FinalShader);
    const p = lookParams('autumn', daylight(0.5, 'autumn'));
    applyLook({ final, bloom, ao, aoApply }, p, { camera, sunDir: [0, 1, 0], sunColor: '#ffd9a8', hazeColor: '#e3d6c2' });
    expect(final.uniforms.saturation.value).toBe(p.grade.saturation);
    expect(final.uniforms.highlight.value.toArray()).toEqual(p.grade.highlight);
    expect(final.uniforms.density.value).toBe(p.haze.density);
    expect(bloom.strength).toBe(p.bloom.strength);
    expect(final.uniforms.cameraNear.value).toBe(0.1);
  });

  it('expresses the sun direction in view space for the haze glow', () => {
    const final = make(FinalShader);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    applyLook({ final, bloom, ao, aoApply }, lookParams('summer', daylight(0.5, 'summer')), { camera, sunDir: [0, 0, -1], sunColor: '#fff', hazeColor: '#fff' });
    const v = final.uniforms.sunView.value as THREE.Vector3;
    expect(v.z).toBeCloseTo(-1);
    expect(final.uniforms.sunWeight.value).toBeCloseTo(1);
  });

  it('uses where the camera is now, even before the renderer has refreshed its matrices', () => {
    const final = make(FinalShader);
    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    cam.lookAt(0, 0, -1);
    cam.updateMatrixWorld();
    cam.lookAt(1, 0, 0); // turned to face +x, matrices not yet updated
    applyLook({ final, bloom, ao, aoApply }, lookParams('summer', daylight(0.5, 'summer')), { camera: cam, sunDir: [1, 0, 0], sunColor: '#fff', hazeColor: '#fff' });
    expect((final.uniforms.sunView.value as THREE.Vector3).z).toBeCloseTo(-1);
  });
});

describe('ambient occlusion pass', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  it('works at half resolution to keep its cost down', () => {
    const ao = newAo(scene, camera);
    ao.setSize(800, 601);
    expect([ao.width, ao.height]).toEqual([400, 301]);
    ao.dispose();
  });

  it('only computes the occlusion: it draws nothing into the frame and swaps no buffers', () => {
    const ao = newAo(scene, camera);
    expect(ao.needsSwap).toBe(false);
    expect(ao.output).toBe(GTAOPass.OUTPUT.Off);
    ao.dispose();
  });

  it('hands over its map texel by texel, matching the depth texel the upsample checks it against', () => {
    const ao = newAo(scene, camera);
    expect(ao.gtaoMap.magFilter).toBe(THREE.NearestFilter);
    expect(ao.gtaoMap.minFilter).toBe(THREE.NearestFilter);
    ao.dispose();
  });

  it('draws no normal pass of its own: normals come from the scene depth', () => {
    const ao = newAo(scene, camera);
    expect((ao as unknown as { normalRenderTarget?: unknown }).normalRenderTarget).toBeUndefined();
    expect(ao.gtaoMaterial.defines.NORMAL_VECTOR_TYPE).toBe(0);
    expect(ao.pdMaterial.defines.NORMAL_VECTOR_TYPE).toBe(0);
    ao.dispose();
  });

  it('never draws the scene, and reads the scene pass\'s depth for the occlusion and the denoise', () => {
    const sc = new THREE.Scene();
    const holder = { value: depthTex() as THREE.Texture | null };
    const ao = newAo(sc, camera, holder);
    const { renderer, drawn } = recordingRenderer(camera, sc);
    const target = new THREE.WebGLRenderTarget(1, 1);
    ao.render(renderer, target, target, 0, false);
    expect(drawn).not.toContain(sc);
    expect(drawn.length).toBeGreaterThan(0); // the full-screen passes did draw
    expect(ao.gtaoMaterial.uniforms.tDepth.value).toBe(holder.value);
    expect(ao.pdMaterial.uniforms.tDepth.value).toBe(holder.value);
    expect(ao.depthRenderMaterial.uniforms.tDepth.value).toBe(holder.value);
    expect(ao.depthTexture).toBe(holder.value);
    ao.dispose();
  });

  it('follows the composer\'s alternating targets by swapping uniforms, never recompiling its materials', () => {
    const a = depthTex();
    const b = depthTex();
    const holder = { value: a as THREE.Texture | null };
    const ao = new AoPass(new THREE.Scene(), camera, holder, a);
    const { renderer } = recordingRenderer(camera, new THREE.Scene());
    const target = new THREE.WebGLRenderTarget(1, 1);
    const versions = () => [ao.gtaoMaterial.version, ao.pdMaterial.version, ao.depthRenderMaterial.version];
    ao.render(renderer, target, target, 0, false);
    const before = versions();
    for (const next of [b, a, b, a]) {
      holder.value = next;
      ao.render(renderer, target, target, 0, false);
      expect(ao.gtaoMaterial.uniforms.tDepth.value).toBe(next);
      expect(ao.pdMaterial.uniforms.tDepth.value).toBe(next);
    }
    expect(versions()).toEqual(before);
    expect(ao.gtaoMaterial.defines.NORMAL_VECTOR_TYPE).toBe(0);
    ao.dispose();
  });

  it('reads every depth by the same full-size pixel, nudged off the boundary a half-size texel centre sits on', () => {
    const ao = newAo(scene, camera);
    for (const m of [ao.gtaoMaterial, ao.pdMaterial]) {
      const src = m.fragmentShader;
      expect(src).toContain('ivec2 depthTexel(vec2 uv)');
      expect(src).toContain('- 0.25');
      expect(src).toContain('texelFetch(tDepth, depthTexel(uv), 0).r');
      expect(src).toContain('ivec2 p = depthTexel(uv);');
      expect(src).not.toContain('textureLod(tDepth, uv.xy, 0.0).r');
      expect(src).not.toContain('ivec2 p = ivec2(uv * size);');
    }
    ao.dispose();
  });

  it('reads the depth for the upsample by that same biased pixel', () => {
    expect(AoShader.fragmentShader).toContain('- 0.25');
    expect(AoShader.fragmentShader).toContain('clamp(ivec2(uv * vec2(aoDepthSize) - 0.25), ivec2(0), aoDepthSize - 1)');
    expect(AoShader.fragmentShader).toContain('texelFetch(tAoDepth, t, 0)');
  });

  it('refuses to patch a depth shader whose source it does not recognise, so a three upgrade fails loudly', () => {
    expect(() => patchDepthReads('void main() {}')).toThrow(/getDepth/);
    expect(() => patchDepthReads('float getDepth(const vec2 uv) {\n return textureLod(tDepth, uv.xy, 0.0).r;\n}')).toThrow(/ivec2 p/);
  });

  it('frees its occlusion material when disposed', () => {
    const ao = newAo(scene, camera);
    const spy = vi.spyOn(ao.gtaoMaterial, 'dispose');
    ao.dispose();
    expect(spy).toHaveBeenCalled();
  });

  it('takes its strength, reach and thickness from the moment look', () => {
    const ao = newAo(scene, camera);
    const p = lookParams('spring', daylight(0.5, 'spring'));
    const final = new THREE.ShaderMaterial({ ...FinalShader, uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms) });
    const aoApply = new THREE.ShaderMaterial({ ...AoShader, uniforms: THREE.UniformsUtils.clone(AoShader.uniforms) });
    applyLook(
      { final, bloom: { strength: 0, radius: 0, threshold: 0 }, ao, aoApply },
      p,
      { camera, sunDir: [0, 1, 0], sunColor: '#fff', hazeColor: '#fff' },
    );
    expect(aoApply.uniforms.aoIntensity.value).toBe(p.ao.intensity);
    expect(aoApply.uniforms.cameraFar.value).toBe(camera.far);
    expect(ao.gtaoMaterial.uniforms.radius.value).toBe(p.ao.radius);
    expect(ao.gtaoMaterial.uniforms.thickness.value).toBe(p.ao.thickness);
    ao.dispose();
  });
});

describe('applying the occlusion', () => {
  it('copies the result back without clearing the scene target, whose depth the haze still reads', () => {
    const pass = new AoApplyPass({ value: null });
    const read = new THREE.WebGLRenderTarget(1, 1);
    const write = new THREE.WebGLRenderTarget(1, 1);
    const draws: { target: unknown; autoClear: boolean }[] = [];
    const renderer = {
      autoClear: true,
      target: null as unknown,
      setRenderTarget(t: unknown) {
        this.target = t;
      },
      clear() {},
      render() {
        draws.push({ target: this.target, autoClear: this.autoClear });
      },
    };
    pass.render(renderer as unknown as THREE.WebGLRenderer, write, read, 0, false);
    const copy = draws.find((d) => d.target === read)!;
    expect(copy).toBeDefined();
    expect(copy.autoClear).toBe(false);
    expect(renderer.autoClear).toBe(true);
    pass.dispose();
  });


  it('reads the full-size scene depth as the depth the occlusion saw, wherever the composer has put it', () => {
    const holder = { value: null as THREE.Texture | null };
    const pass = new AoApplyPass(holder);
    const target = new THREE.WebGLRenderTarget(1, 1);
    const { renderer } = recordingRenderer(new THREE.PerspectiveCamera(), new THREE.Scene());
    for (const tex of [depthTex(), depthTex()]) {
      holder.value = tex;
      pass.render(renderer, target, target, 0, false);
      expect(pass.uniforms.tAoDepth.value).toBe(tex);
      expect(pass.uniforms.tDepth.value).toBe(tex);
    }
    pass.dispose();
  });

  it('leaves the frame in the scene target, so the haze never draws into the target whose depth it reads', () => {
    const pass = new AoApplyPass({ value: null });
    expect(pass.needsSwap).toBe(false);
    pass.dispose();
  });


  it('multiplies it into the scene colour before bloom and haze, so glows and the air are not darkened', () => {
    expect(AoShader.fragmentShader).toContain('mix(1.0, ao, aoIntensity * weight)');
    expect(FinalShader.fragmentShader).not.toContain('tAo');
  });

  it('upsamples by depth from the four nearest half-size texels, trusting those that saw this pixel\'s surface', () => {
    const src = AoShader.fragmentShader;
    expect(src).toContain('step(0.9999, depth)');
    expect(src).toContain('aoTexel');
    expect(src.match(/texelFetch\(tAoDepth, /g)!.length).toBe(1);
    expect(src).not.toContain('texture2D(tAoDepth');
    expect(src).toContain('for (int i = 0; i < 4; i++)');
  });

  it('weights the four texels by distance as well as by depth, so the occlusion is smooth, not in 2x2 blocks', () => {
    const src = AoShader.fragmentShader;
    expect(src).toContain('vec2 f = fract(vUv / aoTexel - 0.5);');
    expect(src).toMatch(/float w = bilinear \* \(1\.0 - smoothstep/);
  });

  // Ground seen at a grazing angle changes depth by several percent from one texel to the next, which a depth
  // match alone rejects: 2x2 blocks of occlusion on the far meadow (#129).
  it('expects each texel where this pixel\'s surface would be there, so grazing ground is not upsampled in blocks', () => {
    const src = AoShader.fragmentShader;
    expect(src).toContain('vec2 slope = vec2(depthSlope(pixel, ivec2(1, 0), depth, last), depthSlope(pixel, ivec2(0, 1), depth, last));');
    expect(src).toContain('depth + dot(slope, vec2(t - pixel))');
    expect(src).toContain('abs(z - zExpected) / zFull');
  });

  it('takes that slope from the side on this pixel\'s own surface, and none where the two sides disagree, so silhouettes stay sharp', () => {
    expect(AoShader.fragmentShader).toContain('return a * b > 0.0 ? (abs(a) < abs(b) ? a : b) : 0.0;');
  });

  it('falls back to the nearest texel on things thinner than a texel, so fence posts and legs keep their contact shade', () => {
    expect(AoShader.fragmentShader).toContain('total > 1e-3 ? sum / total : texture2D(tAo, vUv).r');
  });

  it('measures the depth mismatch relative to the distance, so far meadows and near grass are judged alike', () => {
    expect(AoShader.fragmentShader).toContain('abs(z - zExpected) / zFull');
  });

  it('is told the half-size texel by the pass, from the frame size', () => {
    const pass = new AoApplyPass({ value: null });
    pass.setSize(801, 600);
    expect(pass.uniforms.aoTexel.value.toArray()).toEqual([1 / 401, 1 / 300]);
    pass.dispose();
  });

  it('reads plain white until it is handed an occlusion map, so a missing map never blackens the frame', () => {
    const t = AoShader.uniforms.tAo.value as THREE.DataTexture;
    expect(Array.from(t.image.data as Uint8Array)).toEqual([255, 255, 255, 255]);
  });
});

describe('layers', () => {
  it('lets the view camera, the pointer and the lights see every layer', () => {
    const cam = new THREE.PerspectiveCamera();
    const ray = new THREE.Raycaster();
    const sun = new THREE.DirectionalLight();
    seeAllLayers(cam, ray, [sun]);
    for (const l of [0, OVERLAY_LAYER]) {
      expect(cam.layers.isEnabled(l)).toBe(true);
      expect(ray.layers.isEnabled(l)).toBe(true);
    }
  });

  it('keeps the lights in every pass, so three\'s light setup is the same for the world and the overlays', () => {
    const cam = new THREE.PerspectiveCamera();
    const sun = new THREE.DirectionalLight();
    seeAllLayers(cam, new THREE.Raycaster(), [sun]);
    const overlaysOnly = new THREE.Layers();
    overlaysOnly.set(OVERLAY_LAYER);
    const world = new THREE.Layers();
    world.set(0);
    expect(sun.layers.test(overlaysOnly) && sun.layers.test(world)).toBe(true);
  });

  it('puts game overlays on their own layer', () => {
    const ring = markOverlay(new THREE.Mesh());
    expect(ring.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
    expect(ring.layers.isEnabled(0)).toBe(false);
  });
});

/** A renderer that records, at each draw, which layers the camera saw, the background and whether it cleared. */
function recordingRenderer(camera: THREE.Camera, scene: THREE.Scene) {
  const drawn: unknown[] = [];
  const needsDuringDraw: boolean[] = [];
  const draws: { overlays: boolean; world: boolean; background: unknown; autoClear: boolean; matrices: boolean }[] = [];
  const renderer = {
    autoClear: true,
    shadowMap: { autoUpdate: true, needsUpdate: false },
    setRenderTarget() {},
    clear() {},
    getClearColor(c: THREE.Color) {
      return c;
    },
    getClearAlpha() {
      return 1;
    },
    setClearColor() {},
    setClearAlpha() {},
    render(obj: unknown) {
      drawn.push(obj);
      needsDuringDraw.push(this.shadowMap.needsUpdate);
      draws.push({ overlays: camera.layers.isEnabled(OVERLAY_LAYER), world: camera.layers.isEnabled(0), background: scene.background, autoClear: this.autoClear, matrices: scene.matrixWorldAutoUpdate });
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, draws, drawn, raw: renderer, needsDuringDraw };
}

describe('sceneSamples', () => {
  it('multisamples the scene, except in the one browser where three discards a resolved target\'s colour', () => {
    expect(sceneSamples('Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0')).toBe(4);
    expect(sceneSamples('Mozilla/5.0 (X11; Linux x86_64; Quest 3) OculusBrowser/35.0 Chrome/130.0')).toBe(0);
  });
});

describe('game overlays and the screen effects', () => {
  const setup = () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#88aaff');
    const camera = new THREE.PerspectiveCamera();
    seeAllLayers(camera, new THREE.Raycaster(), []);
    return { scene, camera, target: new THREE.WebGLRenderTarget(1, 1) };
  };

  it('draws the world without the overlays, so the occlusion is not multiplied into them', () => {
    const { scene, camera, target } = setup();
    const { renderer, draws } = recordingRenderer(camera, scene);
    new ScenePass(scene, camera).render(renderer, target, target, 0, false);
    expect(draws).toEqual([expect.objectContaining({ overlays: false, world: true })]);
    expect(camera.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
  });

  it('then draws only the overlays onto the frame, depth-tested, without clearing it or repainting the sky', () => {
    const { scene, camera, target } = setup();
    const { renderer, draws, raw } = recordingRenderer(camera, scene);
    const pass = new OverlayPass(scene, camera);
    expect(pass.needsSwap).toBe(false);
    pass.render(renderer, target, target, 0, false);
    expect(draws).toEqual([{ overlays: true, world: false, background: null, autoClear: false, matrices: false }]);
    expect(scene.matrixWorldAutoUpdate).toBe(true);
    expect(camera.layers.isEnabled(0) && camera.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
    expect(scene.background).not.toBeNull();
    expect(raw.autoClear).toBe(true);
    expect(raw.shadowMap.autoUpdate).toBe(true);
  });

  it('never lets a pending shadow redraw be consumed by its overlay-layer draw, and hands it back untouched', () => {
    const { scene, camera, target } = setup();
    const { renderer, raw, needsDuringDraw } = recordingRenderer(camera, scene);
    raw.shadowMap.needsUpdate = true;
    new OverlayPass(scene, camera).render(renderer, target, target, 0, false);
    expect(needsDuringDraw).toEqual([false]);
    expect(raw.shadowMap.needsUpdate).toBe(true);
    raw.shadowMap.needsUpdate = false;
    new OverlayPass(scene, camera).render(renderer, target, target, 0, false);
    expect(raw.shadowMap.needsUpdate).toBe(false);
  });
});

describe('applyLook, every setting', () => {
  it('writes each of the look\'s settings into the final material, the bloom and the occlusion passes', () => {
    const final = new THREE.ShaderMaterial({ ...FinalShader, uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms) });
    const aoApply = new THREE.ShaderMaterial({ ...AoShader, uniforms: THREE.UniformsUtils.clone(AoShader.uniforms) });
    const bloom = { strength: -1, radius: -1, threshold: -1 };
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    const ao = newAo(new THREE.Scene(), camera);
    const p = {
      grade: { highlight: [1.1, 1.2, 1.3], shadow: [0.7, 0.8, 0.9], saturation: 0.61, contrast: 1.07, vignette: 0.33 },
      haze: { density: 0.0123, sunGlow: 0.45, rays: 0.28 },
      bloom: { strength: 0.52, radius: 0.37, threshold: 0.81 },
      ao: { radius: 2.5, thickness: 1.5, intensity: 0.4 },
    } satisfies ReturnType<typeof lookParams>;
    applyLook({ final, bloom, ao, aoApply }, p, { camera, sunDir: [0, 1, 0], sunColor: '#fff', hazeColor: '#fff' });
    const u = final.uniforms;
    expect((u.highlight.value as THREE.Vector3).toArray()).toEqual(p.grade.highlight);
    expect((u.shadow.value as THREE.Vector3).toArray()).toEqual(p.grade.shadow);
    expect([u.saturation.value, u.contrast.value, u.vignette.value]).toEqual([0.61, 1.07, 0.33]);
    expect([u.density.value, u.sunGlow.value, u.rays.value]).toEqual([0.0123, 0.45, 0.28]);
    expect(bloom).toEqual({ strength: 0.52, radius: 0.37, threshold: 0.81 });
    expect([ao.gtaoMaterial.uniforms.radius.value, ao.gtaoMaterial.uniforms.thickness.value]).toEqual([2.5, 1.5]);
    expect(aoApply.uniforms.aoIntensity.value).toBe(0.4);
    ao.dispose();
  });
});

/** A renderer that tracks the current target and, per draw, which textures the drawn material reads. */
function traceRenderer() {
  let current: THREE.WebGLRenderTarget | null = null;
  const draws: { target: THREE.WebGLRenderTarget | null; scene: boolean; reads: THREE.Texture[] }[] = [];
  /** What the water was given to mirror each time the scene itself was drawn. */
  const duringScene: { target: THREE.WebGLRenderTarget | null; ready: number; mirrored: THREE.Texture | null }[] = [];
  const renderer = {
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    toneMapping: THREE.ACESFilmicToneMapping as THREE.ToneMapping,
    toneMappingExposure: 1.05,
    outputColorSpace: THREE.SRGBColorSpace as string,
    shadowMap: { autoUpdate: true, needsUpdate: false },
    getPixelRatio: () => 1,
    getSize: (v: THREE.Vector2) => v.set(1, 1),
    getRenderTarget: () => current,
    setRenderTarget(t: THREE.WebGLRenderTarget | null) {
      current = t;
    },
    clear() {},
    getClearColor: (c: THREE.Color) => c,
    getClearAlpha: () => 1,
    setClearColor() {},
    setClearAlpha() {},
    render(obj: THREE.Object3D) {
      const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if ((obj as THREE.Scene).isScene) duringScene.push({ target: current, ready: mirroredFrame.faluFrameReady.value, mirrored: mirroredFrame.faluFrame.value });
      const reads: THREE.Texture[] = [];
      if (mat?.uniforms) for (const u of Object.values(mat.uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) reads.push(u.value as THREE.Texture);
      draws.push({ target: current, scene: (obj as THREE.Scene).isScene === true, reads });
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, raw: renderer, draws, duringScene };
}

describe('the final pass', () => {
  const make = () => {
    const bloom = { texture: new THREE.Texture() };
    const pass = new FinalPass({ value: null }, bloom);
    return { pass, bloom, ...traceRenderer() };
  };
  const target = () => new THREE.WebGLRenderTarget(1, 1);

  it('leaves tone mapping to its own shader, so three does not add a second one', () => {
    const { pass } = make();
    expect(pass.material.toneMapped).toBe(false);
    pass.dispose();
  });

  it('reads the bloom pass\'s texture, the scene depth and the renderer\'s exposure', () => {
    const holder = { value: depthTex() as THREE.Texture | null };
    const bloom = { texture: new THREE.Texture() };
    const pass = new FinalPass(holder, bloom);
    const { renderer, raw } = traceRenderer();
    raw.toneMappingExposure = 0.77;
    pass.render(renderer, target(), target(), 0, false);
    expect(pass.uniforms.tBloom.value).toBe(bloom.texture);
    expect(pass.uniforms.tDepth.value).toBe(holder.value);
    expect(pass.uniforms.toneMappingExposure.value).toBe(0.77);
    pass.dispose();
  });

  it('takes the renderer\'s tone mapping and sRGB output as defines, as three\'s OutputPass does', () => {
    const { pass, renderer } = make();
    pass.render(renderer, target(), target(), 0, false);
    expect(pass.material.defines).toEqual({ SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' });
    pass.dispose();
  });

  it('switches the define when the renderer\'s tone mapping changes, and recompiles only then', () => {
    const { pass, renderer, raw } = make();
    pass.render(renderer, target(), target(), 0, false);
    const v = pass.material.version;
    pass.render(renderer, target(), target(), 0, false);
    expect(pass.material.version).toBe(v);
    raw.toneMapping = THREE.NeutralToneMapping;
    pass.render(renderer, target(), target(), 0, false);
    expect(pass.material.defines).toEqual({ SRGB_TRANSFER: '', NEUTRAL_TONE_MAPPING: '' });
    expect(pass.material.version).toBe(v + 1);
    raw.outputColorSpace = THREE.LinearSRGBColorSpace;
    raw.toneMapping = THREE.NoToneMapping;
    pass.render(renderer, target(), target(), 0, false);
    expect(pass.material.defines).toEqual({});
    pass.dispose();
  });
});

describe('the bloom pass', () => {
  const setup = () => {
    const pass = new BloomPass(new THREE.Vector2(64, 48), 0.3, 0.6, 0.9);
    pass.setSize(64, 48);
    const trace = traceRenderer();
    const read = new THREE.WebGLRenderTarget(64, 48);
    const write = new THREE.WebGLRenderTarget(64, 48);
    return { pass, read, write, ...trace };
  };

  it('leaves its composite in its own texture and never draws into the frame it reads', () => {
    const { pass, read, write, renderer, draws } = setup();
    pass.render(renderer, write, read, 0, false);
    expect(pass.texture).toBe(pass.renderTargetsHorizontal[0].texture);
    expect(draws.length).toBeGreaterThan(0);
    for (const d of draws) {
      expect(d.target).not.toBeNull();
      expect(d.target).not.toBe(read);
      expect(d.target).not.toBe(write);
    }
    expect(draws[draws.length - 1].target).toBe(pass.renderTargetsHorizontal[0]);
    pass.dispose();
  });

  it('runs three\'s high pass, blurs and composite, but not the additive blend onto the frame', () => {
    const { pass, read, write, renderer, draws } = setup();
    pass.render(renderer, write, read, 0, false);
    expect(draws.length).toBe(1 + 2 * pass.nMips + 1);
    expect(draws[0].reads).toContain(read.texture);
    pass.dispose();
  });

  it('reads its settings each frame, and gives the renderer\'s clear settings back', () => {
    const { pass, read, write, renderer, raw } = setup();
    pass.strength = 0.9;
    pass.radius = 0.2;
    pass.threshold = 0.5;
    raw.autoClear = true;
    pass.render(renderer, write, read, 0, false);
    expect(pass.compositeMaterial.uniforms.bloomStrength.value).toBe(0.9);
    expect(pass.compositeMaterial.uniforms.bloomRadius.value).toBe(0.2);
    expect((pass.highPassUniforms as Record<string, THREE.IUniform>).luminosityThreshold.value).toBe(0.5);
    expect(raw.autoClear).toBe(true);
    pass.dispose();
  });
});

describe('the whole post-processing chain', () => {
  const build = () => {
    const trace = traceRenderer();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    seeAllLayers(camera, new THREE.Raycaster(), []);
    const fx = new PostFx(trace.renderer, scene, camera);
    fx.setSize(64, 48, 1);
    return { fx, scene, camera, ...trace };
  };

  it('draws the scene, occlusion, overlays, an optional soft focus, bloom and one final pass: seven passes, no separate output or grade', () => {
    const { fx } = build();
    expect(fx.composer.passes.map((p) => p.constructor)).toEqual([ScenePass, AoPass, AoApplyPass, OverlayPass, DofPass, BloomPass, FinalPass]);
    fx.dispose();
  });

  it('puts only the final pass on the screen', () => {
    const { fx, draws } = build();
    fx.render();
    const onScreen = draws.filter((d) => d.target === null);
    expect(onScreen.length).toBe(1);
    expect(draws[draws.length - 1].target).toBeNull();
    fx.dispose();
  });

  it('hands the water the last frame while the scene is drawn, except in the first frame and after a resize', () => {
    const { fx, duringScene } = build();
    const seen = () => {
      duringScene.length = 0;
      fx.render();
      expect(mirroredFrame.faluFrameReady.value).toBe(0);
      return duringScene[0];
    };
    expect(seen().ready).toBe(0);
    for (let frame = 0; frame < 3; frame++) {
      const { ready, mirrored, target } = seen();
      expect(ready).toBe(1);
      const other = target === fx.composer.renderTarget1 ? fx.composer.renderTarget2 : fx.composer.renderTarget1;
      expect(mirrored).toBe(other.texture);
    }
    fx.setSize(20, 10, 1);
    expect(seen().ready).toBe(0);
    expect(seen().ready).toBe(1);
    fx.dispose();
  });

  it('never reads a texture of the target it draws into, depth included, in any frame', () => {
    const { fx, draws } = build();
    for (let frame = 0; frame < 3; frame++) {
      draws.length = 0;
      fx.render();
      expect(draws.length).toBeGreaterThan(0);
      for (const d of draws) {
        if (!d.target) continue;
        expect(d.reads).not.toContain(d.target.texture);
        if (d.target.depthTexture) expect(d.reads).not.toContain(d.target.depthTexture);
      }
    }
    fx.dispose();
  });

  it('never draws into the multisampled scene target once the bloom has begun, so nothing is blended onto its resolved colour', () => {
    const { fx, draws } = build();
    fx.render();
    const first = draws.findIndex((d) => d.target?.texture.name === 'UnrealBloomPass.bright');
    expect(first).toBeGreaterThan(0);
    expect(draws[first - 1].target?.samples).toBeGreaterThan(0); // the overlays, still in the scene target
    for (const d of draws.slice(first)) expect(d.target?.samples ?? 0).toBe(0);
    fx.dispose();
  });
});

describe('depth of field', () => {
  it('declares exactly the uniforms it is given', () => {
    expect(declared(DofShader.fragmentShader)).toEqual(Object.keys(DofShader.uniforms).sort());
  });

  it('leaves the frame in the scene target like the occlusion, so the haze still reads the scene depth', () => {
    const pass = new DofPass({ value: null });
    expect(pass.needsSwap).toBe(false);
    pass.dispose();
  });

  it('is told the camera, the focus distance and the frame size, and starts off', () => {
    const pass = new DofPass({ value: null });
    expect(pass.enabled).toBe(false);
    pass.setSize(800, 400);
    expect(pass.uniforms.texel.value.toArray()).toEqual([1 / 800, 1 / 400]);
    const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 400);
    pass.focus(camera, 12);
    expect(pass.uniforms.focusDistance.value).toBe(12);
    expect(pass.uniforms.cameraFar.value).toBe(400);
    pass.dispose();
  });

  it('blurs as far across the picture at any render scale, so a 2x save matches the preview', () => {
    const pass = new DofPass({ value: null });
    pass.setPixelRatio(1);
    const one = pass.uniforms.blurRadius.value;
    pass.setPixelRatio(2);
    expect(pass.uniforms.blurRadius.value).toBe(one * 2);
    pass.dispose();
  });

  it('is switched on and off by the post stack', () => {
    const fx = new PostFx({ getPixelRatio: () => 1, getSize: (v: THREE.Vector2) => v.set(1, 1), setPixelRatio() {}, setSize() {}, getRenderTarget: () => null, getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 0 } as unknown as THREE.WebGLRenderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    fx.setDof(true);
    expect(fx.composer.passes.some((p) => p instanceof DofPass && p.enabled)).toBe(true);
    fx.setDof(false);
    expect(fx.composer.passes.some((p) => p instanceof DofPass && p.enabled)).toBe(false);
    fx.dispose();
  });
});

describe('the pixel look in the final shader', () => {
  const src = FinalShader.fragmentShader;
  const fakeRenderer = () =>
    ({ getPixelRatio: () => 1, getSize: (v: THREE.Vector2) => v.set(1, 1), setPixelRatio() {}, setSize() {}, getRenderTarget: () => null, getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 0 }) as unknown as THREE.WebGLRenderer;
  const finalOf = (fx: PostFx) => fx.composer.passes.find((p): p is FinalPass => p instanceof FinalPass)!;

  it('is off unless asked for, and switched by the post stack', () => {
    const fx = new PostFx(fakeRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(finalOf(fx).uniforms.pixelLook.value).toBe(0);
    fx.setPixelLook(true);
    expect(finalOf(fx).uniforms.pixelLook.value).toBe(1);
    fx.setPixelLook(false);
    expect(finalOf(fx).uniforms.pixelLook.value).toBe(0);
    fx.dispose();
  });

  it('knows the size of one buffer pixel, to find the outlines next to it', () => {
    const fx = new PostFx(fakeRenderer(), new THREE.Scene(), new THREE.PerspectiveCamera());
    fx.setSize(300, 150, 1 / 3);
    const texel = finalOf(fx).uniforms.texel.value as THREE.Vector2;
    expect(texel.x).toBeCloseTo(1 / 100);
    expect(texel.y).toBeCloseTo(1 / 50);
    fx.dispose();
  });

  const glslOf = (hex: string) => {
    // Display (sRGB) values, as the grade's colours are: THREE.Color would convert them to linear.
    const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4));
    return `vec3(${r}, ${g}, ${b})`;
  };
  const paletteBlock = () => src.slice(src.indexOf('const vec3 PALETTE['), src.indexOf(');', src.indexOf('const vec3 PALETTE[')));

  it('matches against the menu map\'s landscape colours, and keeps its ink and signal reds out, so dark leaves do not turn maroon', () => {
    const kept = Object.entries(PALETTE).filter(([name]) => !['ink', 'mountainShadow', 'red', 'redHighlight'].includes(name));
    for (const [, hex] of kept) expect(paletteBlock()).toContain(glslOf(hex));
    for (const name of ['ink', 'mountainShadow', 'red', 'redHighlight'] as const) expect(paletteBlock()).not.toContain(glslOf(PALETTE[name]));
    expect(src).toContain(`const vec3 INK = ${glslOf(PALETTE.ink)};`);
  });

  it('adds the village colours the map lacks, so a dirt path stays brown and not pink', () => {
    expect(Object.keys(PIXEL_LOOK_EXTRAS).sort()).toEqual(['bark', 'dust', 'earth', 'stone']);
    for (const hex of Object.values(PIXEL_LOOK_EXTRAS)) expect(paletteBlock()).toContain(glslOf(hex));
  });

  it('dithers gently: the threshold is scaled down around the middle, not the full step', () => {
    expect(src).toMatch(/\(bayer4\(gl_FragCoord\.xy\) - 0\.5\) \* DITHER/);
    expect(src).toMatch(/const float DITHER = 0\.\d+;/);
  });

  it('works on the graded display colour: dithers, pulls towards the palette, then inks the outlines, before the final clamp', () => {
    const at = (s: string) => {
      const i = src.indexOf(s);
      expect(i, `${s} is in the shader`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const grade = at('Split toning');
    const gate = at('if (pixelLook > 0.5)');
    const dither = at('bayer4(gl_FragCoord');
    const palette = at('nearestPaletteColour(c), PALETTE_PULL');
    const ink = at('mix(c, INK,');
    const clamp = at('clamp(c, 0.0, 1.0)');
    expect(grade).toBeLessThan(gate);
    expect(gate).toBeLessThan(dither);
    expect(dither).toBeLessThan(palette);
    expect(palette).toBeLessThan(ink);
    expect(ink).toBeLessThan(clamp);
  });
});
