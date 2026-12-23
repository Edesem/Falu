import * as THREE from 'three';

/** How long a tree takes to cross-fade between two models, in milliseconds. */
export const FADE_MS = 700;

/** 0 to 1 progress of a fade that began at `start`. */
export function fadeProgress(now: number, start: number): number {
  return Math.min(1, Math.max(0, (now - start) / FADE_MS));
}

/** The opacity an instance has in the model it fades `out` of or into, at progress `p`. The two always add up to one. */
export function fadeAlpha(out: boolean, p: number): number {
  return out ? 1 - p : p;
}

/**
 * What goes into the fade attribute: the incoming model stores its opacity (0 to 1), the outgoing one stores 2 plus
 * its opacity. The shader then keeps the dither's other half for the outgoing model, so every pixel belongs to
 * exactly one of the two and the tree never thins out halfway.
 */
export function fadeValue(out: boolean, p: number): number {
  return out ? 2 + fadeAlpha(true, p) : fadeAlpha(false, p);
}

/** The shader's per-pixel decision, in JavaScript: whether a pixel with dither `noise` (0 up to 1) is drawn. */
export function ditherKeeps(value: number, noise: number): boolean {
  if (value > 1.5) return noise >= 1 - (value - 2);
  return value >= 1 || noise < value;
}

/** The per-instance attribute holding each instance's opacity. */
export const FADE_ATTRIBUTE = 'aFade';

/** A new attribute for `capacity` instances, all fully opaque. */
export function createFadeAttribute(capacity: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity)).fill(1), 1);
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
}

/**
 * A geometry that shares `source`'s buffers but also carries `fade`, so several instanced meshes can use one model
 * with their own fade values.
 */
export function withFade(source: THREE.BufferGeometry, fade: THREE.InstancedBufferAttribute): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.index = source.index;
  for (const [name, attribute] of Object.entries(source.attributes)) g.setAttribute(name, attribute);
  g.setAttribute(FADE_ATTRIBUTE, fade);
  for (const group of source.groups) g.addGroup(group.start, group.count, group.materialIndex);
  g.boundingSphere = source.boundingSphere?.clone() ?? null;
  g.boundingBox = source.boundingBox?.clone() ?? null;
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g;
}

/**
 * Patches a shader so instances below full opacity are drawn as a screen-door dither (it works with fog and the post
 * effects). Shadows need the same patch on the depth material: see `fadeDepthMaterial`.
 */
export function patchFadeShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float ${FADE_ATTRIBUTE};\nvarying float vFade;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFade = ${FADE_ATTRIBUTE};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vFade;')
    .replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
if (vFade < 1.0 || vFade > 1.5) {
  float faluNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade > 1.5 ? faluNoise < 1.0 - (vFade - 2.0) : faluNoise >= vFade) discard;
}`,
    );
}

/**
 * A copy of `base` that honours the fade attribute. The textures and other settings are shared with the original.
 * A clone does not keep the base's shader hooks, so they are run first and the fade patch on top (the leaf material
 * lights its cards from outside this way, see `lightFromOutside`).
 */
export function fadeMaterial<T extends THREE.Material>(base: T): T {
  const m = base.clone() as T;
  const baseCompile = base.onBeforeCompile;
  const baseKey = base.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    baseCompile.call(m, shader, renderer);
    patchFadeShader(shader);
  };
  m.customProgramCacheKey = () => `faluTreeFade|${baseKey.call(base)}`;
  return m;
}

/**
 * The shadow pass's material for a faded model: three draws shadows with its own depth material, which knows nothing of
 * the fade, so the two models would both cast a full shadow. Dithered alike, their shadows add up to one tree's. The
 * cut-out texture of the leaf cards is carried over.
 */
export function fadeDepthMaterial(base: THREE.Material): THREE.MeshDepthMaterial {
  const { map, alphaTest } = base as THREE.MeshPhongMaterial;
  const m = new THREE.MeshDepthMaterial({ map, alphaTest });
  m.onBeforeCompile = patchFadeShader;
  m.customProgramCacheKey = () => 'faluTreeFadeDepth';
  // Its shape does not move with time, unlike the swaying crops' (see `hasSwayingCasters`).
  m.userData.still = true;
  return m;
}
