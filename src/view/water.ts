import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { wind } from './crops';
import { LOOKS } from './looks';
import { mirroredFrame, SCENERY } from './waterReflection';

/** The bed under all water: river pebbles and silt, seen from above. */
export const RIVER_BED = 'textures/river-bed.jpg';
/** World units one repeat of the bed texture covers. */
const BED_TILE = 3;
/** The texture's average colour (linear), so that the season look's `bed` is what it averages to. */
const BED_MEAN = 'vec3(0.355, 0.278, 0.184)';

/** GLSL: value noise, Voronoi cells, and the wave heights made of them. */
const NOISE = /* glsl */ `
// Arithmetic hashes (no sin()), so they stay stable as the clock grows over a long session.
float faluHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 faluHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float faluNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(faluHash(i), faluHash(i + vec2(1.0, 0.0)), u.x), mix(faluHash(i + vec2(0.0, 1.0)), faluHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Voronoi cells whose points circle slowly with t. x: distance to the nearest point, y: how far from a border
// between two cells (0 on it), z: a number of the cell's own.
vec3 faluVoronoi(vec2 p, float t) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 h = faluHash2(i + g);
      // A circle by a cheap triangle wave, good enough for a wandering point.
      vec2 at = 0.5 + 0.38 * (abs(fract(h + t * (0.12 + 0.1 * h.yx)) * 4.0 - 2.0) - 1.0);
      float d = length(g + at - f);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = h.x;
      } else if (d < d2) d2 = d;
    }
  return vec3(d1, d2 - d1, id);
}
float faluWaves(vec2 p, float t) {
  return faluNoise(p * 1.7 + vec2(t * 0.12, t * 0.07)) * 0.6 + faluNoise(p * 3.9 - vec2(t * 0.09, -t * 0.15)) * 0.4;
}
// The slope of the waves.
vec2 faluSlope(vec2 p, float t) {
  const float e = 0.05;
  return vec2(faluWaves(p + vec2(e, 0.0), t) - faluWaves(p - vec2(e, 0.0), t), faluWaves(p + vec2(0.0, e), t) - faluWaves(p - vec2(0.0, e), t)) / (2.0 * e);
}
// The net of light the ripples throw on the bed: two sheets of cell borders sliding over each other, bright only where both are.
float faluNet(vec2 p, float t) {
  float a = 1.0 - smoothstep(0.0, 0.3, faluVoronoi(p * 1.9, t * 1.5).y);
  float b = 1.0 - smoothstep(0.0, 0.34, faluVoronoi(p * 1.5 + 7.3, -t * 1.2 + 40.0).y);
  return min(a, b) + 0.35 * a * a;
}`;

/** What the water looks like at a pixel, worked out before three lights it. */
const SURFACE = /* glsl */ `
vec3 faluN = vec3(0.0, 1.0, 0.0);
vec3 faluCalm = faluN;
float faluFoam = 0.0;
{
  vec2 wp = vFaluWorld.xz;
  float depth = max(vFaluDepth, 0.0);
  float open = 1.0 - faluIce;
  vec2 flow = vFaluFlow * open;
  float speed = length(flow);

  // The surface is carried along by the flow. Two copies of it, half a cycle apart, each slide downstream and start over
  // while the other covers for it; the noise puts neighbouring places out of step, so the whole river never pulses.
  const float CYCLE = 3.0;
  float clock = faluTime / CYCLE + faluNoise(wp * 0.6);
  vec2 phase = fract(vec2(clock, clock + 0.5));
  float second = abs(phase.x * 2.0 - 1.0);
  vec2 pa = wp - flow * CYCLE * (phase.x - 0.5);
  vec2 pb = wp - flow * CYCLE * (phase.y - 0.5) + 17.3;

  // Ripples; running water is choppier than still water.
  vec2 slope = mix(faluSlope(pa, faluTime), faluSlope(pb, faluTime), second) * faluRipple * (0.7 + 1.6 * speed);
  // The smooth swell alone, for the mirrored scenery: by the cells' sharp borders it would break up into noise.
  faluCalm = normalize(vec3(-slope.x * 0.22, 1.0, -slope.y * 0.22));
  // Distortion: the slopes push every pattern on the water and under it about.
  vec2 faluDistort = slope * 0.9;
  vec3 cells = mix(faluVoronoi((pa + faluDistort) * 1.25, faluTime), faluVoronoi((pb + faluDistort) * 1.25, faluTime), second);
  slope += faluDistort * (cells.x - 0.4) * 0.8;
  faluN = normalize(vec3(-slope.x, 1.0, -slope.y));

  // Refraction: the look bends as it enters, and lands on the bed somewhere else.
  vec3 look = normalize(vFaluWorld - cameraPosition);
  // Bent by the broad swell only: by every ripple, the pebbles would smear into swirls.
  vec3 bent = refract(look, normalize(vec3(-slope.x * 0.3, 1.0, -slope.y * 0.3)), 0.75);
  float dive = max(-bent.y, 0.3);
  vec2 bp = wp + bent.xz / dive * depth + faluDistort * min(depth, 0.6) * 0.15;

  // The bed: pebbles and silt, tiled and offset, lighter and darker in patches so the tiling does not show.
  vec3 pebbles = mix(vec3(1.0), texture2D(faluBed, bp * faluTiling + faluOffset).rgb / ${BED_MEAN}, faluBedLoaded);
  vec3 bed = faluBedColor * pebbles * (0.8 + 0.4 * faluNoise(bp * 0.7 + 4.0));

  // Caustics, where the sun still reaches the bed. Lit like the rest, so shade and night put them out.
  float caustics = faluCaustics * smoothstep(0.02, 0.2, depth) * exp(-depth * 1.1);
  if (caustics > 0.01) bed *= 1.0 + caustics * 1.5 * faluNet(bp + faluDistort * 0.6, faluTime);

  // Absorption: the longer the light's way down and back up, the more of its red and then its green is gone; what comes
  // back instead is the water's own colour.
  vec3 through = exp(-faluAbsorb * depth * (1.0 / dive + 0.9));
  vec3 own = diffuseColor.rgb * (0.88 + 0.3 * cells.x);
  vec3 col = mix(own, bed, through);

  // Foam: a lapping line along the shore, and streaks torn off the cells where the water runs fast.
  float lap = faluNoise(wp * 6.0 + vec2(faluTime * 0.25, faluTime * 0.1)) + 0.25 * sin(faluTime * 1.3 + depth * 30.0);
  float shoreFoam = smoothstep(0.01, 0.04, depth) * (1.0 - smoothstep(0.05, 0.13, depth)) * smoothstep(0.5, 0.95, lap);
  float torn = mix(faluNoise(pa * vec2(2.6)), faluNoise(pb * vec2(2.6)), second);
  float streaks = (1.0 - smoothstep(0.02, 0.16, cells.y)) * smoothstep(0.45, 0.75, torn) * smoothstep(0.35, 1.1, speed);
  faluFoam = clamp(shoreFoam * 0.6 + streaks * 0.75, 0.0, 1.0) * faluFoamAmount;
  col = mix(col, faluFoamColor, faluFoam);

  // Ice: pale and still, with cracks along the borders of big cells, darker where it is deep.
  if (faluIce > 0.0) {
    vec3 plates = faluVoronoi(wp * 0.55 + faluNoise(wp * 1.3) * 0.5, 3.0);
    float crack = 1.0 - smoothstep(0.0, 0.035, plates.y);
    vec3 ice = diffuseColor.rgb * (0.92 + 0.12 * plates.z + 0.1 * faluNoise(wp * 2.1)) * mix(1.08, 0.86, smoothstep(0.1, 0.9, depth));
    col = mix(col, mix(ice, vec3(0.95), crack * 0.6), faluIce);
  }
  diffuseColor.rgb = col;
  // The water thins out to nothing at its edge, where the wet bank shows through.
  diffuseColor.a *= smoothstep(0.0, 0.07, vFaluDepth);
}`;

/**
 * The surface of all water: a lit standard material whose shader reads the depth and the flow each vertex carries (see
 * `waterSurface.ts`). It is carried along by the flow, rippled by noise and Voronoi cells, and looks through to a tiled bed bent by
 * refraction, lit by caustics and swallowed by absorption, with foam where it is shallow or fast, the sky mirrored at grazing
 * angles, the scenery mirrored over it (`waterReflection.ts`), and ice in winter. Colours come from the season look. `bed` is the bed's texture; until it has loaded the bed is plain.
 */
export function waterMaterial(bed?: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ metalness: 0, transparent: true });
  material.userData.ownedTextures = bed ? [bed] : [];
  const uniforms = {
    faluTime: wind,
    faluBed: { value: bed ?? null },
    faluBedLoaded: {
      get value() {
        const image = bed?.image as { width?: number } | null | undefined;
        return image && (image.width ?? 0) > 0 ? 1 : 0;
      },
    },
    faluTiling: { value: new THREE.Vector2(1 / BED_TILE, 1 / BED_TILE) },
    faluOffset: { value: new THREE.Vector2(0.37, 0.61) },
    faluBedColor: { value: new THREE.Color() },
    faluAbsorb: { value: new THREE.Vector3() },
    faluCaustics: { value: 0 },
    faluIce: { value: 0 },
    faluWaterSky: { value: new THREE.Color('#d9ecf5') },
    faluSkyMix: { value: 0 },
    faluRipple: { value: 0 },
    faluFoamColor: { value: new THREE.Color('#ffffff') },
    faluFoamAmount: { value: 0 },
    ...mirroredFrame,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 flow;\nattribute float waterDepth;\nvarying vec3 vFaluWorld;\nvarying vec2 vFaluFlow;\nvarying float vFaluDepth;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFaluWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFaluFlow = flow;\nvFaluDepth = waterDepth;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define FALU_GLINT_MAX 2.0
varying vec3 vFaluWorld;
varying vec2 vFaluFlow;
varying float vFaluDepth;
uniform float faluTime;
uniform sampler2D faluBed;
uniform float faluBedLoaded;
uniform vec2 faluTiling;
uniform vec2 faluOffset;
uniform vec3 faluBedColor;
uniform vec3 faluAbsorb;
uniform float faluCaustics;
uniform float faluIce;
uniform vec3 faluWaterSky;
uniform float faluSkyMix;
uniform float faluRipple;
uniform vec3 faluFoamColor;
uniform float faluFoamAmount;
${NOISE}
${SCENERY}`,
      )
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>\n${SURFACE}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(faluN, 0.0)).xyz);')
      .replace(
        '#include <opaque_fragment>',
        `{
  // Fresnel: the water mirrors the sky at grazing angles and shows what is under it looking down. The mirrored sky is
  // deeper blue the higher up the water throws the look.
  vec3 look = normalize(vFaluWorld - cameraPosition);
  float fresnel = pow(1.0 - saturate(dot(normal, geometryViewDir)), 5.0);
  float up = saturate(reflect(look, faluN).y);
  vec3 mirrored = faluWaterSky * mix(vec3(1.0), vec3(0.5, 0.72, 0.95), up);
  outgoingLight = mix(outgoingLight, mirrored, (0.08 + 0.92 * fresnel) * faluSkyMix * (1.0 - faluFoam));
  // The banks, trees and houses in it, stronger than real water would show them from this high up: the player nearly always
  // looks down steeply, where Fresnel alone leaves next to nothing.
  if (faluFrameReady > 0.5) {
    vec3 away = reflect(look, faluCalm);
    vec4 scenery = faluScenery(vFaluWorld, normalize(vec3(away.x, max(away.y, 0.03), away.z)));
    float glance = 1.0 - saturate(-look.y);
    outgoingLight = mix(outgoingLight, scenery.rgb, scenery.a * mix(0.4, 0.95, glance) * (1.0 - faluFoam));
  }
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
    uniforms.faluBedColor.value.set(w.bed);
    uniforms.faluAbsorb.value.set(...w.absorb);
    uniforms.faluCaustics.value = w.caustics;
    uniforms.faluIce.value = s === 'winter' ? 1 : 0;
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
