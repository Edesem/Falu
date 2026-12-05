import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { Daylight } from './daylight';
import { LOOKS } from './looks';

/**
 * A rim of sunlight on edges that face away from the camera towards the sun: people, grass tips
 * and roof edges glow when the sun is behind them, the backlit look of the golden hour.
 *   rim = pow(1 - N·V, 3) · max(-V·sunDir, 0) · sunColour
 * Every rim material shares these two uniforms; applyDaylight writes them once a frame.
 */
export const rimLight = {
  /** Unit vector towards the sun, world space. */
  faluRimDir: { value: new THREE.Vector3(0, 1, 0) },
  /** Sun colour times the rim strength; black at night. */
  faluRimColor: { value: new THREE.Color(0, 0, 0) },
};

const MARK = '// falu: rim light';

/** Patches three's shared lighting chunks once; only materials with the FALU_RIM define compile the rim in. */
export function installRimLight(): void {
  if (THREE.ShaderChunk.lights_fragment_end.includes(MARK)) return;
  THREE.ShaderChunk.lights_pars_begin += `\n${MARK}\n#ifdef FALU_RIM\nuniform vec3 faluRimDir;\nuniform vec3 faluRimColor;\n#endif\n`;
  THREE.ShaderChunk.lights_fragment_end += `
${MARK}
#ifdef FALU_RIM
// How much sun reaches this point, 0 in its shadow (grass glow uses it too). Only meshes that receive shadows
// know about shadow, so the others get no rim (below). three's light loop leaves
// directLight holding the last directional light, the sun, with its shadow already applied: compare it with
// the unshadowed sun instead of sampling the shadow map a second time.
float faluSunLit = 1.0;
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
float faluSunFull = dot(directionalLights[ NUM_DIR_LIGHTS - 1 ].color, vec3(1.0));
faluSunLit = faluSunFull < 1e-4 ? 1.0 : dot(directLight.color, vec3(1.0)) / faluSunFull;
#endif
#ifdef USE_SHADOWMAP
// A mesh that receives no shadows cannot tell when it stands in shade, so it gets no rim at all.
faluSunLit = receiveShadow ? faluSunLit : 0.0;
#endif
{
  vec3 rimSun = normalize((viewMatrix * vec4(faluRimDir, 0.0)).xyz);
  // Not on (nearly) flat surfaces: a field or plank seen at a low angle is not an edge.
  float rimUp = (vec4(normal, 0.0) * viewMatrix).y;
  float rimEdge = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0) * (1.0 - smoothstep(0.7, 0.95, abs(rimUp)));
  reflectedLight.directDiffuse += rimEdge * max(dot(-geometryViewDir, rimSun), 0.0) * faluRimColor * faluSunLit * material.diffuseColor;
}
#endif
`;
}

const wrapped = new WeakSet<THREE.Material>();

/** Gives a lit material the rim, keeping any onBeforeCompile it already has. */
export function withRim<M extends THREE.Material>(m: M): M {
  if (wrapped.has(m)) return m;
  wrapped.add(m);
  installRimLight();
  const own = m as M & { defines?: Record<string, unknown> };
  own.defines = { ...own.defines, FALU_RIM: '' };
  const prev = m.onBeforeCompile;
  // three keys programs by onBeforeCompile's source; ours is the same for every material, so keep the earlier key.
  const prevKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey.bind(m) : () => prev.toString();
  m.customProgramCacheKey = () => `rim|${prevKey()}`;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.uniforms.faluRimDir = rimLight.faluRimDir;
    shader.uniforms.faluRimColor = rimLight.faluRimColor;
  };
  return m;
}

/** How bright the rim is for a moment: only while the sun is up, brightest when it is low and warm. */
export function rimStrength(season: Season, d: Daylight): number {
  return LOOKS[season].rim * Math.min(1, d.sun * 4) * (1 - d.night) * (1 + d.warmth * 1.5);
}

/** Points the rim at the sun and colours it; strength 0 switches it off. */
export function setRimLight(dir: readonly [number, number, number], sunColor: THREE.Color, strength: number): void {
  rimLight.faluRimDir.value.set(...dir);
  rimLight.faluRimColor.value.copy(sunColor).multiplyScalar(strength);
}
