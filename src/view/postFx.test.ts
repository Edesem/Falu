import * as THREE from 'three';
import { daylight } from './daylight';
import { AoApplyPass, AoPass, AoShader, applyLook, GradeShader, hideFromAo, HazeShader } from './postFx';
import { lookParams } from './postLook';
import { swayMaterial } from './crops';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

/** Uniform names a GLSL source declares. */
const declared = (src: string) => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();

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
  const ao = new AoPass(new THREE.Scene(), camera);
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
    const ao = new AoPass(scene, camera);
    ao.setSize(800, 601);
    expect([ao.width, ao.height]).toEqual([400, 301]);
    ao.dispose();
  });

  it('only computes the occlusion: it draws nothing into the frame and swaps no buffers', () => {
    const ao = new AoPass(scene, camera);
    expect(ao.needsSwap).toBe(false);
    expect(ao.output).toBe(GTAOPass.OUTPUT.Off);
    ao.dispose();
  });

  it('hands over its map texel by texel, matching the depth texel the upsample checks it against', () => {
    const ao = new AoPass(scene, camera);
    expect(ao.gtaoMap.magFilter).toBe(THREE.NearestFilter);
    expect(ao.gtaoMap.minFilter).toBe(THREE.NearestFilter);
    ao.dispose();
  });

  it('sees double-sided surfaces from behind as well', () => {
    const ao = new AoPass(scene, camera);
    expect(ao.normalMaterial.side).toBe(THREE.DoubleSide);
    ao.dispose();
  });

  it('shows hidden objects and turns shadow updates back on even if drawing fails', () => {
    const sc = new THREE.Scene();
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    sc.add(smoke);
    const ao = new AoPass(sc, camera);
    // A renderer that can do nothing: the pass throws as soon as it draws.
    const broken = { shadowMap: { autoUpdate: true } } as unknown as THREE.WebGLRenderer;
    const target = new THREE.WebGLRenderTarget(1, 1);
    expect(() => ao.render(broken, target, target, 0, false)).toThrow();
    expect(smoke.visible).toBe(true);
    expect(broken.shadowMap.autoUpdate).toBe(true);
    ao.dispose();
  });

  it('frees its occlusion material when disposed', () => {
    const ao = new AoPass(scene, camera);
    const spy = vi.spyOn(ao.gtaoMaterial, 'dispose');
    ao.dispose();
    expect(spy).toHaveBeenCalled();
  });

  it('takes its strength, reach and thickness from the moment look', () => {
    const ao = new AoPass(scene, camera);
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


  it('leaves the frame in the scene target, so the haze never draws into the target whose depth it reads', () => {
    const pass = new AoApplyPass({ value: null });
    expect(pass.needsSwap).toBe(false);
    pass.dispose();
  });


  it('multiplies it into the scene colour before bloom and haze, so glows and the air are not darkened', () => {
    expect(AoShader.fragmentShader).toContain('mix(1.0, ao, aoIntensity * weight)');
    expect(HazeShader.fragmentShader).not.toContain('tAo');
  });

  it('upsamples by depth: no occlusion on the sky or where the half-size map saw a different surface', () => {
    const src = AoShader.fragmentShader;
    expect(src).toContain('step(0.9999, depth)');
    expect(src).toContain('perspectiveDepthToViewZ(texture2D(tAoDepth, vUv).r');
    expect(src).toMatch(/smoothstep\([^;]*abs\(zFull - zHalf\)/);
  });

  it('reads plain white until it is handed an occlusion map, so a missing map never blackens the frame', () => {
    const t = AoShader.uniforms.tAo.value as THREE.DataTexture;
    expect(Array.from(t.image.data as Uint8Array)).toEqual([255, 255, 255, 255]);
  });
});

describe('hideFromAo', () => {
  it('hides sprites and see-through objects that write no depth while the AO reads the scene, then restores them', () => {
    const scene = new THREE.Scene();
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const house = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    hidden.visible = false;
    // The lake writes depth but fades out at its shore: the AO would see the whole polygon as solid.
    const water = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ transparent: true }));
    // Swaying grass: the AO's override material would draw it unbent.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(), swayMaterial('ao-test-grass', '#ffffff', 0.3));
    scene.add(smoke, glow, house, hidden, water, grass);
    const all = () => [smoke, glow, house, hidden, water, grass].map((o) => o.visible);
    const restore = hideFromAo(scene);
    expect(all()).toEqual([false, false, true, false, false, false]);
    restore();
    expect(all()).toEqual([true, true, true, false, true, true]);
  });

  it('keeps separate lists for overlapping calls, so nothing stays hidden', () => {
    const a = new THREE.Scene();
    const b = new THREE.Scene();
    const sa = new THREE.Sprite();
    const sb = new THREE.Sprite();
    a.add(sa);
    b.add(sb);
    const showA = hideFromAo(a);
    const showB = hideFromAo(b);
    showA();
    showB();
    expect([sa.visible, sb.visible]).toEqual([true, true]);
  });
});
