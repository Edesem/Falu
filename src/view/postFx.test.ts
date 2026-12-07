import * as THREE from 'three';
import { daylight } from './daylight';
import { AoApplyPass, AoPass, AoShader, patchDepthReads, applyLook, GradeShader, sceneSamples, HazeShader, markOverlay, OVERLAY_LAYER, OverlayPass, ScenePass, seeAllLayers } from './postFx';
import { lookParams } from './postLook';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

/** Uniform names a GLSL source declares. */
const declared = (src: string) => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();

/** A depth texture standing in for one of the composer's targets', and a holder pointing at it. */
const depthTex = () => new THREE.DepthTexture(1, 1);
const newAo = (scene: THREE.Scene, camera: THREE.Camera, depth = { value: null as THREE.Texture | null }) => new AoPass(scene, camera, depth, depthTex());

describe('post-processing shaders', () => {
  for (const [name, shader] of [['ao', AoShader], ['haze', HazeShader], ['grade', GradeShader]] as const) {
    it(`${name}: declares exactly the uniforms it is given`, () => {
      expect(declared(shader.fragmentShader)).toEqual(Object.keys(shader.uniforms).sort());
    });
  }
});

describe('applyLook', () => {
  const make = (s: typeof AoShader | typeof HazeShader | typeof GradeShader) => new THREE.ShaderMaterial({ ...s, uniforms: THREE.UniformsUtils.clone(s.uniforms) });
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const bloom = { strength: 0, radius: 0, threshold: 0 };
  const ao = newAo(new THREE.Scene(), camera);
  const aoApply = make(AoShader);

  it('writes the grade, haze and bloom settings for the moment into the passes', () => {
    const haze = make(HazeShader);
    const grade = make(GradeShader);
    const p = lookParams('autumn', daylight(0.5, 'autumn'));
    applyLook({ haze, grade, bloom, ao, aoApply }, p, { camera, sunDir: [0, 1, 0], sunColor: '#ffd9a8', hazeColor: '#e3d6c2' });
    expect(grade.uniforms.saturation.value).toBe(p.grade.saturation);
    expect(grade.uniforms.highlight.value.toArray()).toEqual(p.grade.highlight);
    expect(haze.uniforms.density.value).toBe(p.haze.density);
    expect(bloom.strength).toBe(p.bloom.strength);
    expect(haze.uniforms.cameraNear.value).toBe(0.1);
  });

  it('expresses the sun direction in view space for the haze glow', () => {
    const haze = make(HazeShader);
    const grade = make(GradeShader);
    camera.position.set(0, 0, 0);
    camera.lookAt(0, 0, -1);
    camera.updateMatrixWorld();
    applyLook({ haze, grade, bloom, ao, aoApply }, lookParams('summer', daylight(0.5, 'summer')), { camera, sunDir: [0, 0, -1], sunColor: '#fff', hazeColor: '#fff' });
    const v = haze.uniforms.sunView.value as THREE.Vector3;
    expect(v.z).toBeCloseTo(-1);
    expect(haze.uniforms.sunWeight.value).toBeCloseTo(1);
  });

  it('uses where the camera is now, even before the renderer has refreshed its matrices', () => {
    const haze = make(HazeShader);
    const grade = make(GradeShader);
    const cam = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    cam.lookAt(0, 0, -1);
    cam.updateMatrixWorld();
    cam.lookAt(1, 0, 0); // turned to face +x, matrices not yet updated
    applyLook({ haze, grade, bloom, ao, aoApply }, lookParams('summer', daylight(0.5, 'summer')), { camera: cam, sunDir: [1, 0, 0], sunColor: '#fff', hazeColor: '#fff' });
    expect((haze.uniforms.sunView.value as THREE.Vector3).z).toBeCloseTo(-1);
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
    const haze = new THREE.ShaderMaterial({ ...HazeShader, uniforms: THREE.UniformsUtils.clone(HazeShader.uniforms) });
    const aoApply = new THREE.ShaderMaterial({ ...AoShader, uniforms: THREE.UniformsUtils.clone(AoShader.uniforms) });
    applyLook(
      { haze, grade: new THREE.ShaderMaterial({ ...GradeShader, uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms) }), bloom: { strength: 0, radius: 0, threshold: 0 }, ao, aoApply },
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
    expect(HazeShader.fragmentShader).not.toContain('tAo');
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

  it('falls back to the nearest texel on things thinner than a texel, so fence posts and legs keep their contact shade', () => {
    expect(AoShader.fragmentShader).toContain('total > 1e-3 ? sum / total : texture2D(tAo, vUv).r');
  });

  it('measures the depth mismatch relative to the distance, so far meadows and near grass are judged alike', () => {
    expect(AoShader.fragmentShader).toContain('abs(z - zFull) / zFull');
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
