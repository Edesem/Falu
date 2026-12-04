import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { wind } from './crops';
import { LOOKS } from './looks';

/** GLSL: smooth value noise and two layers of it drifting in different directions, as wave heights. */
const WAVES = /* glsl */ `
// An arithmetic hash (no sin()), so it stays stable as the clock grows over a long session.
float faluHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float faluNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(faluHash(i), faluHash(i + vec2(1.0, 0.0)), u.x), mix(faluHash(i + vec2(0.0, 1.0)), faluHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float faluWaves(vec2 p, float t) {
  return faluNoise(p * 1.7 + vec2(t * 0.12, t * 0.07)) * 0.6 + faluNoise(p * 3.9 - vec2(t * 0.09, -t * 0.15)) * 0.4;
}`;

/**
 * The lake's surface: a lit, transparent standard material whose shader adds a scrolling noise normal for the
 * ripples, a Fresnel blend towards the sky's colour at grazing angles, and soft foam along the shore (where the
 * blurred shore mask in the alpha map falls off). Everything is procedural; colours come from the season look.
 */
export function waterMaterial() {
  const material = new THREE.MeshStandardMaterial({ metalness: 0.15, transparent: true });
  const uniforms = {
    faluTime: wind,
    faluWaterSky: { value: new THREE.Color('#d9ecf5') },
    faluSkyMix: { value: 0 },
    faluRipple: { value: 0 },
    faluFoamColor: { value: new THREE.Color('#ffffff') },
    faluFoamAmount: { value: 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFaluWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFaluWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define FALU_GLINT_MAX 2.0
varying vec3 vFaluWorld;
uniform float faluTime;
uniform vec3 faluWaterSky;
uniform float faluSkyMix;
uniform float faluRipple;
uniform vec3 faluFoamColor;
uniform float faluFoamAmount;
${WAVES}`,
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
float faluFoam = 0.0;
#ifdef USE_ALPHAMAP
{
  // A band just inside the shore, broken up by drifting noise and a slow lapping pulse.
  float shore = texture2D(alphaMap, vAlphaMapUv).g;
  float band = smoothstep(0.2, 0.5, shore) * (1.0 - smoothstep(0.55, 0.9, shore));
  float lap = faluNoise(vFaluWorld.xz * 7.0 + vec2(faluTime * 0.25, faluTime * 0.1)) + 0.25 * sin(faluTime * 1.3 + shore * 9.0);
  faluFoam = band * smoothstep(0.35, 0.75, lap) * faluFoamAmount;
  diffuseColor.rgb = mix(diffuseColor.rgb, faluFoamColor, faluFoam);
  diffuseColor.a = mix(diffuseColor.a, 1.0, faluFoam * 0.8);
}
#endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // Ripples: the slope of the drifting wave heights, as a world-space normal turned into view space.
  const float e = 0.04;
  vec2 wp = vFaluWorld.xz;
  float dx = faluWaves(wp + vec2(e, 0.0), faluTime) - faluWaves(wp - vec2(e, 0.0), faluTime);
  float dz = faluWaves(wp + vec2(0.0, e), faluTime) - faluWaves(wp - vec2(0.0, e), faluTime);
  vec3 waveN = normalize(vec3(-dx, 2.0 * e / max(faluRipple, 1e-3), -dz));
  normal = normalize((viewMatrix * vec4(waveN, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // Fresnel: the water mirrors the sky at grazing angles and shows its own colour looking down.
  float fresnel = pow(1.0 - saturate(dot(normal, geometryViewDir)), 5.0);
  outgoingLight = mix(outgoingLight, faluWaterSky, (0.12 + 0.88 * fresnel) * faluSkyMix * (1.0 - faluFoam));
  // Keep glints from single ripple crests from blooming into blobs.
  outgoingLight = min(outgoingLight, vec3(FALU_GLINT_MAX));
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'falu-water';

  const setSeason = (s: Season) => {
    const w = LOOKS[s].water;
    material.color.set(w.color);
    material.roughness = w.roughness;
    material.opacity = w.opacity;
    uniforms.faluFoamColor.value.set(w.foam);
    uniforms.faluFoamAmount.value = w.foamAmount;
    uniforms.faluSkyMix.value = w.skyMix;
    uniforms.faluRipple.value = w.ripple;
  };
  /** The sky colour the water mirrors (the horizon of the moment). */
  const setSky = (c: THREE.ColorRepresentation) => uniforms.faluWaterSky.value.set(c);
  setSeason('spring');
  return { material, uniforms, setSeason, setSky };
}
