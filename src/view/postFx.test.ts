import * as THREE from 'three';
import { daylight } from './daylight';
import { AoPass, applyLook, GradeShader, hideFromAo, HazeShader } from './postFx';
import { lookParams } from './postLook';
import { swayMaterial } from './crops';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

/** Uniform names a GLSL source declares. */
const declared = (src: string) => [...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]).sort();

describe('post-processing shaders', () => {
  for (const [name, shader] of [['haze', HazeShader], ['grade', GradeShader]] as const) {
    it(`${name}: declares exactly the uniforms it is given`, () => {
      expect(declared(shader.fragmentShader)).toEqual(Object.keys(shader.uniforms).sort());
    });
  }
});

describe('applyLook', () => {
  const make = (s: typeof HazeShader | typeof GradeShader) => new THREE.ShaderMaterial({ ...s, uniforms: THREE.UniformsUtils.clone(s.uniforms) });
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const bloom = { strength: 0, radius: 0, threshold: 0 };
  const ao = new AoPass(new THREE.Scene(), camera);

  it('writes the grade, haze and bloom settings for the moment into the passes', () => {
    const haze = make(HazeShader);
    const grade = make(GradeShader);
    const p = lookParams('autumn', daylight(0.5, 'autumn'));
    applyLook({ haze, grade, bloom, ao }, p, { camera, sunDir: [0, 1, 0], sunColor: '#ffd9a8', hazeColor: '#e3d6c2' });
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
    applyLook({ haze, grade, bloom, ao }, lookParams('summer', daylight(0.5, 'summer')), { camera, sunDir: [0, 0, -1], sunColor: '#fff', hazeColor: '#fff' });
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
    applyLook({ haze, grade, bloom, ao }, lookParams('summer', daylight(0.5, 'summer')), { camera: cam, sunDir: [1, 0, 0], sunColor: '#fff', hazeColor: '#fff' });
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
    applyLook(
      { haze, grade: new THREE.ShaderMaterial({ ...GradeShader, uniforms: THREE.UniformsUtils.clone(GradeShader.uniforms) }), bloom: { strength: 0, radius: 0, threshold: 0 }, ao },
      p,
      { camera, sunDir: [0, 1, 0], sunColor: '#fff', hazeColor: '#fff' },
    );
    expect(haze.uniforms.aoIntensity.value).toBe(p.ao.intensity);
    expect(ao.gtaoMaterial.uniforms.radius.value).toBe(p.ao.radius);
    expect(ao.gtaoMaterial.uniforms.thickness.value).toBe(p.ao.thickness);
    ao.dispose();
  });
});

describe('haze pass and the occlusion', () => {
  it('multiplies the occlusion into the linear scene colour before adding haze', () => {
    expect(HazeShader.fragmentShader).toContain('col *= mix(1.0, texture2D(tAo, vUv).r, aoIntensity);');
  });

  it('reads plain white until it is handed an occlusion map, so a missing map never blackens the frame', () => {
    const t = HazeShader.uniforms.tAo.value as THREE.DataTexture;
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
