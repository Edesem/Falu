import * as THREE from 'three';
import { daylight } from './daylight';
import { LOOKS } from './looks';
import { compile } from './shaderTestUtil';
import { installRimLight, rimLight, rimStrength, setRimLight, withRim } from './rimLight';

describe('installRimLight', () => {
  it('adds the backlit edge to the shared lighting chunk, for materials that ask for it', () => {
    installRimLight();
    const end = THREE.ShaderChunk.lights_fragment_end;
    expect(end).toContain('#ifdef FALU_RIM');
    expect(end).toMatch(/pow\(\s*1\.0 - [^;]*geometryViewDir[^;]*3\.0\s*\)/);
    expect(end).toContain('dot(-geometryViewDir');
    expect(THREE.ShaderChunk.lights_pars_begin).toContain('uniform vec3 faluRimDir;');
    expect(THREE.ShaderChunk.lights_pars_begin).toContain('uniform vec3 faluRimColor;');
  });

  it('keeps the rim out of the sun\'s shadow, reusing three\'s shadowed sun instead of sampling the shadow map again', () => {
    installRimLight();
    const end = THREE.ShaderChunk.lights_fragment_end;
    const ours = end.slice(end.indexOf('#ifdef FALU_RIM'));
    expect(ours).toContain('directLight.color');
    expect(ours).not.toContain('getShadow(');
    expect(ours).toContain('* faluSunLit');
  });

  it('counts a nearly dark sun as no sun rather than dividing by almost nothing, so no rim shows in shade at dawn', () => {
    installRimLight();
    expect(THREE.ShaderChunk.lights_fragment_end).toContain('faluSunFull < 1e-4 ? 0.0 :');
  });

  it('lights only meshes that receive shadows, since only they know when they stand in shade', () => {
    installRimLight();
    expect(THREE.ShaderChunk.lights_fragment_end).toContain('receiveShadow ? ');
  });

  it('lights edges that face the horizon, not broad flat surfaces such as fields and planks', () => {
    installRimLight();
    const end = THREE.ShaderChunk.lights_fragment_end;
    expect(end).toContain('(vec4(normal, 0.0) * viewMatrix).y');
    expect(end).toContain('1.0 - smoothstep(0.7, 0.95, abs(rimUp))');
  });

  it('patches the chunks only once however often it is installed', () => {
    installRimLight();
    installRimLight();
    expect(THREE.ShaderChunk.lights_fragment_end.split('#ifdef FALU_RIM').length).toBe(2);
    expect(THREE.ShaderChunk.lights_pars_begin.split('faluRimDir;').length).toBe(2);
  });
});

describe('withRim', () => {
  it('turns the rim on and hands the material the shared sun uniforms', () => {
    const m = withRim(new THREE.MeshStandardMaterial());
    expect(m.defines).toHaveProperty('FALU_RIM');
    const shader = compile(m);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
    expect(shader.uniforms.faluRimColor).toBe(rimLight.faluRimColor);
  });

  it('keeps whatever onBeforeCompile the material already had', () => {
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = (s) => {
      s.uniforms.mine = { value: 1 };
    };
    withRim(m);
    const shader = compile(m);
    expect(shader.uniforms.mine).toBeDefined();
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
  });

  it('keeps materials with different earlier patches in different programs', () => {
    const a = new THREE.MeshStandardMaterial();
    a.onBeforeCompile = (sh) => {
      sh.fragmentShader += '// a';
    };
    const b = new THREE.MeshStandardMaterial();
    b.onBeforeCompile = (sh) => {
      sh.fragmentShader += '// b';
    };
    withRim(a);
    withRim(b);
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
  });

  it('keeps an explicit program key the material already had', () => {
    const m = new THREE.MeshStandardMaterial();
    m.customProgramCacheKey = () => 'sway0.3';
    expect(withRim(m).customProgramCacheKey()).toContain('sway0.3');
  });

  it('wraps a material only once', () => {
    const m = new THREE.MeshStandardMaterial();
    const once = withRim(m).onBeforeCompile;
    expect(withRim(m).onBeforeCompile).toBe(once);
  });
});

describe('rimStrength', () => {
  it('is a daytime effect: none at night', () => {
    expect(rimStrength('summer', daylight(0, 'summer'))).toBe(0);
  });

  it('is strongest at golden hour, when the sun is low and warm', () => {
    const noon = rimStrength('summer', daylight(0.5, 'summer'));
    const evening = rimStrength('summer', daylight(18.6 / 24, 'summer'));
    expect(noon).toBeGreaterThan(0);
    expect(evening).toBeGreaterThan(noon);
  });

  it('comes from the season look', () => {
    for (const look of Object.values(LOOKS)) expect(look.rim).toBeGreaterThan(0);
  });
});

describe('setRimLight', () => {
  it('writes the sun direction and its colour scaled by the strength', () => {
    setRimLight([0, 1, 0], new THREE.Color(1, 0.5, 0.25), 2);
    expect(rimLight.faluRimDir.value.toArray()).toEqual([0, 1, 0]);
    expect(rimLight.faluRimColor.value.toArray()).toEqual([2, 1, 0.5]);
  });
});
