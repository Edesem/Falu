import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OVERLAY_LAYER } from './aoLayer';
import type { LookParams } from './postLook';
import { sunOnScreen } from './postLook';
import { PALETTE } from '../ui/mapPixels';
import { FrameMirror } from './waterReflection';

export { markOverlay, OVERLAY_LAYER, seeAllLayers } from './aoLayer';

/*
 * The screen look, in passes after the scene is drawn:
 *   scene → ambient occlusion (contact shade where things meet the ground and each other; computed, then applied)
 *   → overlays → bloom (HDR glow on the brightest parts, left in its own small texture) → final: one full-screen pass
 *   that adds the bloom, hazes (aerial depth, glow and shafts towards the sun), tone maps (ACES), converts to sRGB
 *   and grades (warm highlights, violet shadows, saturation, vignette), straight to the screen.
 * Haze works on linear light and needs depth; the grade works on display colours, so it comes last in the shader.
 * Three full-size passes (AO apply and its copy, final) instead of the six that separate bloom blend, haze, output
 * and grade passes cost.
 */

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Plain white, the occlusion map's stand-in until the AO pass provides one: no occlusion. */
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.needsUpdate = true;

export const AoShader = {
  name: 'FaluAo',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    tAo: { value: WHITE as THREE.Texture },
    tAoDepth: { value: WHITE as THREE.Texture },
    aoTexel: { value: new THREE.Vector2(1, 1) },
    aoIntensity: { value: 0 },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 400 },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tAo;
uniform sampler2D tAoDepth;
uniform vec2 aoTexel;
uniform float aoIntensity;
uniform float cameraNear;
uniform float cameraFar;
varying vec2 vUv;

// How much the raw depth changes from one full-size pixel to the next, taken from the side that is on this pixel's
// own surface (the smaller step, so a silhouette's jump is left out). Where the two sides disagree in sign (a thin
// thing, a ridge) there is no slope to follow.
float depthSlope(ivec2 p, ivec2 o, float d, ivec2 last) {
  float a = texelFetch(tDepth, min(p + o, last), 0).r - d;
  float b = d - texelFetch(tDepth, max(p - o, ivec2(0)), 0).r;
  return a * b > 0.0 ? (abs(a) < abs(b) ? a : b) : 0.0;
}

void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).r;
  float sky = step(0.9999, depth);
  // The occlusion map is half size, and tAoDepth is the full-size scene depth, read at the map's texel centres
  // by the very pixel the occlusion pass read (see depthTexel in patchDepthReads). Blend the four nearest texels,
  // each by how closely the depth it saw matches what this pixel's surface would have there (relative to the
  // distance, so near and far are judged alike): at a silhouette (a roof edge against the sky, a person against
  // the far meadow) only the texels on this pixel's own surface count. The surface is followed by its slope, as
  // ground seen at a grazing angle changes depth by several percent from one texel to the next. Raw depth is what
  // runs straight across the screen over a flat surface, so the slope is taken and followed in it.
  float zFull = -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
  vec2 base = (floor(vUv / aoTexel - 0.5) + 0.5) * aoTexel;
  vec2 f = fract(vUv / aoTexel - 0.5);
  ivec2 aoDepthSize = textureSize(tAoDepth, 0);
  ivec2 last = aoDepthSize - 1;
  ivec2 pixel = clamp(ivec2(vUv * vec2(aoDepthSize)), ivec2(0), last);
  vec2 slope = vec2(depthSlope(pixel, ivec2(1, 0), depth, last), depthSlope(pixel, ivec2(0, 1), depth, last));
  float sum = 0.0;
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i - (i / 2) * 2), float(i / 2));
    vec2 uv = base + o * aoTexel;
    // A texel centre sits on the boundary between two full-size pixels; the quarter-pixel bias picks the first.
    ivec2 t = clamp(ivec2(uv * vec2(aoDepthSize) - 0.25), ivec2(0), aoDepthSize - 1);
    float z = -perspectiveDepthToViewZ(texelFetch(tAoDepth, t, 0).r, cameraNear, cameraFar);
    float zExpected = -perspectiveDepthToViewZ(depth + dot(slope, vec2(t - pixel)), cameraNear, cameraFar);
    vec2 near = mix(1.0 - f, f, o);
    float bilinear = near.x * near.y;
    float w = bilinear * (1.0 - smoothstep(0.02, 0.06, abs(z - zExpected) / zFull));
    sum += texture2D(tAo, uv).r * w;
    total += w;
  }
  // Thinner than a texel (a fence post, a leg): no texel saw it, so take the nearest one's contact shade.
  float ao = total > 1e-3 ? sum / total : texture2D(tAo, vUv).r;
  float weight = 1.0 - sky;
  gl_FragColor = vec4(c.rgb * mix(1.0, ao, aoIntensity * weight), c.a);
}`,
};

/** Colours the village needs that the menu map has no use for: without them a dirt path is pulled to the map's orange foothills. */
export const PIXEL_LOOK_EXTRAS = {
  earth: '#9a7a55',
  dust: '#c4a57a',
  bark: '#5a3d28',
  stone: '#8f8a82',
} as const;

/** The map's ink and signal reds: kept for outlines, never matched, or the darkest leaves turn maroon. */
const NOT_MATCHED: readonly (keyof typeof PALETTE)[] = ['ink', 'mountainShadow', 'red', 'redHighlight'];

/** A hex colour as GLSL, in display (sRGB) values like the graded colour it is matched against. */
function glslColour(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4));
  return `vec3(${r}, ${g}, ${b})`;
}

/** The pixel look's palette: the menu map's landscape colours and the village extras. */
const PIXEL_PALETTE = [
  ...Object.entries(PALETTE)
    .filter(([name]) => !NOT_MATCHED.includes(name as keyof typeof PALETTE))
    .map(([, hex]) => hex),
  ...Object.values(PIXEL_LOOK_EXTRAS),
].map(glslColour);

export const FinalShader = {
  name: 'FaluFinal',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    toneMappingExposure: { value: 1 },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 400 },
    projInv: { value: new THREE.Matrix4() },
    sunView: { value: new THREE.Vector3(0, 1, 0) },
    sunUv: { value: new THREE.Vector2(0.5, 0.5) },
    sunWeight: { value: 0 },
    hazeColor: { value: new THREE.Color() },
    sunColor: { value: new THREE.Color() },
    density: { value: 0 },
    sunGlow: { value: 0 },
    rays: { value: 0 },
    highlight: { value: new THREE.Vector3(1, 1, 1) },
    shadow: { value: new THREE.Vector3(1, 1, 1) },
    saturation: { value: 1 },
    contrast: { value: 1 },
    vignette: { value: 0 },
    /** 1 draws the pixel look: dither, the map's palette and ink outlines. */
    pixelLook: { value: 0 },
    /** One buffer pixel in uv, for the outline's neighbours. */
    texel: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
#include <packing>
// Declares toneMappingExposure and the tone mapping functions; the material is toneMapped = false so three does not add them too.
#include <tonemapping_pars_fragment>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform float cameraNear;
uniform float cameraFar;
uniform mat4 projInv;
uniform vec3 sunView;
uniform vec2 sunUv;
uniform float sunWeight;
uniform vec3 hazeColor;
uniform vec3 sunColor;
uniform float density;
uniform float sunGlow;
uniform float rays;
uniform vec3 highlight;
uniform vec3 shadow;
uniform float saturation;
uniform float contrast;
uniform float vignette;
uniform float pixelLook;
uniform vec2 texel;
varying vec2 vUv;

// The pixel look: the menu map's palette, its ink, and how strongly the frame is drawn towards them.
const int PALETTE_SIZE = ${PIXEL_PALETTE.length};
const vec3 PALETTE[PALETTE_SIZE] = vec3[](
  ${PIXEL_PALETTE.join(',\n  ')}
);
const vec3 INK = ${glslColour(PALETTE.ink)};
// Colour steps per channel; the dither spreads the step between neighbouring pixels.
const float LEVELS = 6.0;
// How much of a step the dither may move a pixel: the full step turns a flat meadow into grain.
const float DITHER = 0.45;
// How far each pixel moves towards its nearest palette colour: all the way would lose the browns and greys the map lacks.
const float PALETTE_PULL = 0.4;
// An outline where a neighbour lies this much farther away, relative to this pixel's distance: objects against what
// is behind them, not grass blades against the ground just behind.
const float EDGE = 0.12;

// Ordered 4x4 Bayer threshold for this screen pixel, from 0 to 15/16.
float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  int i = int(q.x) + int(q.y) * 4;
  int m[16] = int[](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return float(m[i]) / 16.0;
}

vec3 nearestPaletteColour(vec3 c) {
  vec3 best = PALETTE[0];
  float bestD = 1e9;
  for (int i = 0; i < PALETTE_SIZE; i++) {
    vec3 d = c - PALETTE[i];
    // Weighted like the eye: green counts most.
    float dd = dot(d * d, vec3(0.3, 0.59, 0.11));
    if (dd < bestD) {
      bestD = dd;
      best = PALETTE[i];
    }
  }
  return best;
}

// Distance from the camera at uv, far for open sky.
float distanceAt(vec2 uv) {
  float d = texture2D(tDepth, uv).r;
  return d >= 0.9999 ? cameraFar : -perspectiveDepthToViewZ(d, cameraNear, cameraFar);
}

// Haze starts a little in front of the camera so close-ups stay crisp.
const float HAZE_START = 45.0;
const int RAY_SAMPLES = 24;

// Open sky at uv; nothing outside the frame, so off-screen samples do not smear the edge into streaks.
float isSky(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return step(0.9999, texture2D(tDepth, uv).r);
}

void main() {
  // The bloom is added to the frame here, as three's own bloom pass blended it before the haze.
  vec3 col = texture2D(tDiffuse, vUv).rgb + texture2D(tBloom, vUv).rgb;
  float depth = texture2D(tDepth, vUv).r;
  float sky = step(0.9999, depth);

  // View-space position of this pixel, from depth.
  vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = projInv * clip;
  vec3 pos = view.xyz / view.w;
  vec3 ray = normalize(pos);
  float dist = mix(length(pos), cameraFar, sky);

  // Aerial haze, tinted towards the sun's colour where we look into the light.
  float facing = max(dot(ray, sunView), 0.0);
  float glow = pow(facing, 6.0) * sunGlow;
  float haze = 1.0 - exp(-max(dist - HAZE_START, 0.0) * density);
  haze *= 1.0 - sky;
  col = mix(col, mix(hazeColor, sunColor, min(glow, 1.0)), haze * 0.55);
  // Light scattered towards the eye: strongest in the sky and the far distance.
  col += sunColor * glow * pow(facing, 10.0) * max(sky, haze) * 0.6;

  // Light shafts: march towards the sun and gather open sky.
  if (rays > 0.0 && sunWeight > 0.0) {
    vec2 stride = (sunUv - vUv) / float(RAY_SAMPLES);
    vec2 uv = vUv;
    float decay = 1.0;
    float shafts = 0.0;
    for (int i = 0; i < RAY_SAMPLES; i++) {
      uv += stride;
      shafts += isSky(uv) * decay;
      decay *= 0.93;
    }
    shafts /= float(RAY_SAMPLES);
    col += sunColor * shafts * rays * sunWeight * (1.0 - sky * 0.5);
  }

  // Tone mapping and the sRGB transfer, as three's OutputShader does them.
  #ifdef LINEAR_TONE_MAPPING
    col = LinearToneMapping(col);
  #elif defined(REINHARD_TONE_MAPPING)
    col = ReinhardToneMapping(col);
  #elif defined(CINEON_TONE_MAPPING)
    col = CineonToneMapping(col);
  #elif defined(ACES_FILMIC_TONE_MAPPING)
    col = ACESFilmicToneMapping(col);
  #elif defined(AGX_TONE_MAPPING)
    col = AgXToneMapping(col);
  #elif defined(NEUTRAL_TONE_MAPPING)
    col = NeutralToneMapping(col);
  #elif defined(CUSTOM_TONE_MAPPING)
    col = CustomToneMapping(col);
  #endif
  #ifdef SRGB_TRANSFER
    col = sRGBTransferOETF(vec4(col, 1.0)).rgb;
  #endif

  // The grade works on display colours, so it comes after.
  vec3 c = col;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // Split toning: violet-cool in the darks, amber in the lights.
  c *= mix(shadow, highlight, smoothstep(0.05, 0.85, l));
  c = (c - 0.5) * contrast + 0.5;
  l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, saturation);
  // Soft vignette, a touch stronger at the top and bottom like a painted vista.
  vec2 d = (vUv - 0.5) * vec2(1.0, 1.15);
  c *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.0);

  if (pixelLook > 0.5) {
    // Fewer colour steps, dithered like the menus' hatching, then drawn towards the map's palette.
    c = floor(clamp(c, vec3(0.0), vec3(1.0)) * LEVELS + 0.5 + (bayer4(gl_FragCoord.xy) - 0.5) * DITHER) / LEVELS;
    c = mix(c, nearestPaletteColour(c), PALETTE_PULL);
    // A one-pixel ink outline on the near side of every edge where something stands in front of what is behind it.
    if (sky < 0.5) {
      float here = distanceAt(vUv);
      float far = max(max(distanceAt(vUv + vec2(texel.x, 0.0)), distanceAt(vUv - vec2(texel.x, 0.0))),
                      max(distanceAt(vUv + vec2(0.0, texel.y)), distanceAt(vUv - vec2(0.0, texel.y))));
      float edge = step(EDGE, (far - here) / max(here, 1e-3));
      c = mix(c, INK, edge * 0.85);
    }
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`,
};

type Uniforms = Record<string, THREE.IUniform>;

/** What applyLook writes into: the final material (haze and grade), the bloom pass settings and the occlusion passes. */
export interface LookTargets {
  final: { uniforms: Uniforms };
  bloom: { strength: number; radius: number; threshold: number };
  ao: { updateGtaoMaterial(p: { radius?: number; thickness?: number }): void };
  aoApply: { uniforms: Uniforms };
}

export interface LookScene {
  camera: THREE.PerspectiveCamera;
  /** Unit vector towards the sun, world space. */
  sunDir: readonly [number, number, number];
  sunColor: THREE.ColorRepresentation;
  hazeColor: THREE.ColorRepresentation;
}

/** Writes a moment's look and the camera's view of the sun into the passes. */
export function applyLook(t: LookTargets, p: LookParams, s: LookScene): void {
  // The renderer refreshes these only while drawing; the camera may have moved since.
  s.camera.updateMatrixWorld();
  const u = t.final.uniforms;
  u.cameraNear.value = s.camera.near;
  u.cameraFar.value = s.camera.far;
  (u.projInv.value as THREE.Matrix4).copy(s.camera.projectionMatrixInverse);
  (u.sunView.value as THREE.Vector3).set(...s.sunDir).transformDirection(s.camera.matrixWorldInverse);
  const sun = sunOnScreen(s.camera, s.sunDir);
  (u.sunUv.value as THREE.Vector2).set(sun.x, sun.y);
  u.sunWeight.value = sun.weight;
  (u.sunColor.value as THREE.Color).set(s.sunColor);
  (u.hazeColor.value as THREE.Color).set(s.hazeColor);
  u.density.value = p.haze.density;
  u.sunGlow.value = p.haze.sunGlow;
  u.rays.value = p.haze.rays;

  (u.highlight.value as THREE.Vector3).set(...p.grade.highlight);
  (u.shadow.value as THREE.Vector3).set(...p.grade.shadow);
  u.saturation.value = p.grade.saturation;
  u.contrast.value = p.grade.contrast;
  u.vignette.value = p.grade.vignette;

  t.bloom.strength = p.bloom.strength;
  t.bloom.radius = p.bloom.radius;
  t.bloom.threshold = p.bloom.threshold;

  const a = t.aoApply.uniforms;
  a.aoIntensity.value = p.ao.intensity;
  a.cameraNear.value = s.camera.near;
  a.cameraFar.value = s.camera.far;
  t.ao.updateGtaoMaterial({ radius: p.ao.radius, thickness: p.ao.thickness });
}

/** Replaces `from` in a shader source, or throws: a three upgrade that moves it must fail loudly, not silently unpatch. */
function replaceOnce(src: string, from: string, to: string, what: string): string {
  if (!src.includes(from)) throw new Error(`Cannot patch the depth reads: ${what} not found in the shader`);
  return src.replace(from, () => to);
}

/**
 * Makes three's GTAO and denoise shaders read depth by one full-size pixel, the same one wherever they read it.
 * The occlusion is drawn at half size, so a texel centre falls exactly on the boundary between two full-size depth
 * pixels, where getDepth (a filtered fetch) and the normal's texelFetch could round to different pixels and speckle
 * the normals at silhouettes. depthTexel nudges a quarter pixel so the centre is unambiguously the first of the
 * two (elsewhere the shift is negligible), and clamps, since texelFetch out of range is undefined.
 */
export function patchDepthReads(src: string): string {
  let out = replaceOnce(
    src,
    'float getDepth(const vec2 uv) {',
    'ivec2 depthTexel(vec2 uv) {\n\t\t\tivec2 size = textureSize(tDepth, 0);\n\t\t\treturn clamp(ivec2(uv * vec2(size) - 0.25), ivec2(0), size - 1);\n\t\t}\n\n\t\tfloat getDepth(const vec2 uv) {',
    'getDepth',
  );
  out = replaceOnce(out, 'return textureLod(tDepth, uv.xy, 0.0).r;', 'return texelFetch(tDepth, depthTexel(uv), 0).r;', 'getDepth body');
  return replaceOnce(out, 'ivec2 p = ivec2(uv * size);', 'ivec2 p = depthTexel(uv);', 'ivec2 p in computeNormalFromDepth');
}

/** AO samples per pixel: fewer than three's default of 16, since the denoise pass smooths it anyway. */
const AO_SAMPLES = 12;

/**
 * Ground-truth ambient occlusion at half resolution. It only computes the occlusion map (gtaoMap); the AO apply
 * pass (AoShader) multiplies it into the frame before bloom, upsampling by depth. Blending it here would mean
 * drawing into the multisampled scene target again after it has been resolved, which some browsers invalidate.
 *
 * It draws no geometry of its own. It reads the scene pass's resolved depth texture (full size, so the half-size
 * occlusion map samples it at every second pixel) and reconstructs the normals from that depth, so the world is
 * drawn twice a frame (shadow map, main view) rather than three times. What occludes is therefore whatever writes
 * depth in the scene pass: the sky, stars and the moon write none, and the overlays are drawn after this pass.
 * Being a full-frame multiply, it also shades direct light and lit windows (and so their bloom a little), and pixels
 * that no half-size texel saw (thin posts) take the nearest texel's. Both are slight at the subtle strengths in
 * looks.ts, and lookParams eases it off at night.
 */
export class AoPass extends GTAOPass {
  /**
   * @param depth holds the depth texture of the target the scene pass drew into this frame; the composer
   *   alternates two targets, so it changes between frames.
   * @param initialDepth one of those depth textures. Handing it to three's constructor means no normal+depth
   *   target is ever made.
   */
  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    private readonly depth: { value: THREE.Texture | null },
    initialDepth: THREE.DepthTexture,
  ) {
    super(scene, camera, 1, 1, { depthTexture: initialDepth });
    this.needsSwap = false;
    // Only compute the AO here; the AO apply pass multiplies it into the frame.
    this.output = GTAOPass.OUTPUT.Off;
    this.updateGtaoMaterial({ samples: AO_SAMPLES });
    // Read texel by texel, like the depth texel the AO apply pass checks it against, so a neighbour's
    // occlusion is not blended across a silhouette.
    this.gtaoMap.magFilter = this.gtaoMap.minFilter = THREE.NearestFilter;
    for (const m of [this.gtaoMaterial, this.pdMaterial]) {
      m.fragmentShader = patchDepthReads(m.fragmentShader);
      m.needsUpdate = true;
    }
  }

  override setSize(width: number, height: number): void {
    super.setSize(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)));
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    const d = this.depth.value;
    if (d && d !== this.depthTexture) {
      // Not setGBuffer: it flags the materials for recompiling, and this happens every frame as the composer
      // alternates its targets. The shaders only differ by this uniform.
      this.depthTexture = d as THREE.DepthTexture;
      this.gtaoMaterial.uniforms.tDepth.value = d;
      this.pdMaterial.uniforms.tDepth.value = d;
      this.depthRenderMaterial.uniforms.tDepth.value = d;
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }

  override dispose(): void {
    this.blendMaterial.dispose();
    this.gtaoMaterial.dispose();
    super.dispose();
  }
}

/**
 * Draws the world (everything but the overlays, which OverlayPass adds after the occlusion) and notes which
 * target's depth texture holds this frame's depth (the composer alternates targets). Meanwhile the other target still
 * holds the frame before, which the water mirrors.
 */
export class ScenePass extends RenderPass {
  readonly depth = { value: null as THREE.Texture | null };
  private readonly mirror = new FrameMirror();

  override setSize(): void {
    this.mirror.forget();
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    const layers = this.camera.layers.mask;
    this.camera.layers.disable(OVERLAY_LAYER);
    this.mirror.show(readBuffer);
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      this.camera.layers.mask = layers;
      this.mirror.hide();
    }
    this.mirror.remember(readBuffer, this.camera as THREE.PerspectiveCamera);
    this.depth.value = readBuffer.depthTexture;
  }
}

/**
 * Draws only the game overlays onto the frame, after the ambient occlusion so it never dims them. It draws into
 * the scene target without clearing, so the scene's depth still hides overlays behind buildings, and without
 * the sky background, which would paint over everything.
 */
export class OverlayPass extends Pass {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    super();
    this.needsSwap = false;
  }

  // writeBuffer, deltaTime and maskActive are unused: the overlays go straight onto the frame.
  override render(...[renderer, , readBuffer]: [THREE.WebGLRenderer, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, number?, boolean?]): void {
    const layers = this.camera.layers.mask;
    const background = this.scene.background;
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const shadowsPending = renderer.shadowMap.needsUpdate;
    const matrices = this.scene.matrixWorldAutoUpdate;
    this.camera.layers.set(OVERLAY_LAYER);
    this.scene.background = null;
    // The scene pass already brought every matrix up to date this frame.
    this.scene.matrixWorldAutoUpdate = false;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    // Three tests casters against this camera's layers, so a pending redraw must wait for the world pass.
    renderer.shadowMap.needsUpdate = false;
    try {
      renderer.setRenderTarget(readBuffer);
      renderer.render(this.scene, this.camera);
    } finally {
      this.camera.layers.mask = layers;
      this.scene.background = background;
      this.scene.matrixWorldAutoUpdate = matrices;
      renderer.autoClear = autoClear;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.shadowMap.needsUpdate = shadowsPending;
    }
  }
}

/** A shader pass that reads the scene's depth, wherever the composer has put the frame since. */
class DepthShaderPass extends ShaderPass {
  constructor(
    shader: { uniforms: Uniforms; vertexShader: string; fragmentShader: string },
    protected readonly depth: { value: THREE.Texture | null },
  ) {
    super(shader);
  }
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    this.uniforms.tDepth.value = this.depth.value;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

/** three's UnrealBloomPass internals that its typings leave out. */
interface BloomInternals {
  _fsQuad: FullScreenQuad;
  _oldClearColor: THREE.Color;
  _oldClearAlpha: number;
  materialHighPassFilter: THREE.ShaderMaterial;
  highPassUniforms: Record<string, THREE.IUniform>;
}

const BLUR_X = new THREE.Vector2(1, 0);
const BLUR_Y = new THREE.Vector2(0, 1);

/**
 * three's bloom, minus its last step. UnrealBloomPass blends the blurred glow additively onto the frame it read,
 * a full-size pass that also draws into the (resolved, multisampled) scene target again, which some browsers
 * invalidate (#126). This one stops once the glow is composited, leaves it in `texture` and draws only into its
 * own small targets; the final pass adds it. Steps 1 to 3 below mirror UnrealBloomPass.render in three 0.187.
 */
export class BloomPass extends UnrealBloomPass {
  /** The blurred glow, half size. */
  get texture(): THREE.Texture {
    return this.renderTargetsHorizontal[0].texture;
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, _deltaTime?: number, maskActive?: boolean): void {
    const self = this as unknown as BloomInternals;
    const quad = self._fsQuad;
    renderer.getClearColor(self._oldClearColor);
    self._oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);
    if (maskActive) renderer.state.buffers.stencil.setTest(false);

    // 1. Extract bright areas
    self.highPassUniforms.tDiffuse.value = readBuffer.texture;
    self.highPassUniforms.luminosityThreshold.value = this.threshold;
    quad.material = self.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright);
    renderer.clear();
    quad.render(renderer);

    // 2. Blur all the mips progressively
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const blur = this.separableBlurMaterials[i];
      quad.material = blur;
      blur.uniforms.colorTexture.value = input.texture;
      blur.uniforms.direction.value = BLUR_X;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]);
      renderer.clear();
      quad.render(renderer);
      blur.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      blur.uniforms.direction.value = BLUR_Y;
      renderer.setRenderTarget(this.renderTargetsVertical[i]);
      renderer.clear();
      quad.render(renderer);
      input = this.renderTargetsVertical[i];
    }

    // 3. Composite all the mips
    quad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    this.compositeMaterial.uniforms.bloomTintColors.value = this.bloomTintColors;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]);
    renderer.clear();
    quad.render(renderer);

    // (three's step 4, the additive blend onto readBuffer, is the final pass's `+ bloom`.)
    if (maskActive) renderer.state.buffers.stencil.setTest(true);
    renderer.setClearColor(self._oldClearColor, self._oldClearAlpha);
    renderer.autoClear = oldAutoClear;
  }
}

/**
 * Bloom, haze, tone mapping, sRGB and grade in one pass, drawn to the screen (FinalShader). It is the last pass,
 * so the frame it reads (and the scene depth, in the same target) is never the one it draws into.
 * The shader does the tone mapping itself, with defines kept in step with the renderer exactly like three's OutputPass.
 */
export class FinalPass extends DepthShaderPass {
  private outputColorSpace: string | null = null;
  private toneMapping: THREE.ToneMapping | null = null;

  constructor(
    depth: { value: THREE.Texture | null },
    private readonly bloom: { readonly texture: THREE.Texture },
  ) {
    super(FinalShader, depth);
    // Three would otherwise inject its own tone mapping into the program, on top of the one in the shader.
    this.material.toneMapped = false;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    this.uniforms.tBloom.value = this.bloom.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    if (this.outputColorSpace !== renderer.outputColorSpace || this.toneMapping !== renderer.toneMapping) {
      this.outputColorSpace = renderer.outputColorSpace;
      this.toneMapping = renderer.toneMapping;
      const defines: Record<string, string> = {};
      if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = '';
      const mapping = TONE_MAPPING_DEFINES[this.toneMapping];
      if (mapping) defines[mapping] = '';
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

const TONE_MAPPING_DEFINES: Partial<Record<THREE.ToneMapping, string>> = {
  [THREE.LinearToneMapping]: 'LINEAR_TONE_MAPPING',
  [THREE.ReinhardToneMapping]: 'REINHARD_TONE_MAPPING',
  [THREE.CineonToneMapping]: 'CINEON_TONE_MAPPING',
  [THREE.ACESFilmicToneMapping]: 'ACES_FILMIC_TONE_MAPPING',
  [THREE.AgXToneMapping]: 'AGX_TONE_MAPPING',
  [THREE.NeutralToneMapping]: 'NEUTRAL_TONE_MAPPING',
  [THREE.CustomToneMapping]: 'CUSTOM_TONE_MAPPING',
};

/**
 * Multiplies the occlusion map into the frame (AoShader), via the spare buffer and copied straight back, so the
 * frame stays in the scene's own target and nothing swaps. Swapping would put the overlays (drawn next) into the
 * spare target, whose depth buffer lacks the scene depth they must test against. Applying the occlusion in the final
 * shader instead would darken those overlays and let the bloom pick from the un-occluded frame. The copy
 * overwrites every pixel, so it is safe on a multisampled target that was already resolved (unlike blending onto it).
 */
/** A shader pass that draws back into the scene target (no swap), so the scene depth stays with the frame. */
export class InPlacePass extends DepthShaderPass {
  private readonly copy = new FullScreenQuad(new THREE.ShaderMaterial({ ...CopyShader, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), depthTest: false, depthWrite: false }));

  constructor(shader: { uniforms: Uniforms; vertexShader: string; fragmentShader: string }, depth: { value: THREE.Texture | null }) {
    super(shader, depth);
    this.needsSwap = false;
  }

  /** A hook for subclasses to set uniforms that depend on the frame, just before the shader runs. */
  protected beforeShade(): void {}

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    this.beforeShade();
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    (this.copy.material as THREE.ShaderMaterial).uniforms.tDiffuse.value = writeBuffer.texture;
    // No clear: it would wipe the scene depth the final pass reads from this target.
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(readBuffer);
      this.copy.render(renderer);
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  override dispose(): void {
    (this.copy.material as THREE.Material).dispose();
    this.copy.dispose();
    super.dispose();
  }
}

export class AoApplyPass extends InPlacePass {
  constructor(depth: { value: THREE.Texture | null }) {
    super(AoShader, depth);
  }

  /** The AO map is half the frame's size (see AoPass.setSize); the shader steps between its texels. */
  override setSize(width: number, height: number): void {
    this.uniforms.aoTexel.value.set(1 / Math.max(1, Math.ceil(width / 2)), 1 / Math.max(1, Math.ceil(height / 2)));
  }

  // The occlusion was computed from this same full-size depth; sampled at the half-size texel centres it is the
  // depth of a full-size pixel inside each texel, which is what the shader compares each pixel's own depth to.
  protected override beforeShade(): void {
    this.uniforms.tAoDepth.value = this.depth.value;
  }
}

const DOF_BLUR_PIXELS = 6;

export const DofShader = {
  name: 'FaluDof',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    texel: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 400 },
    focusDistance: { value: 15 },
    blurRadius: { value: DOF_BLUR_PIXELS },
  },
  vertexShader: FULLSCREEN_VERT,
  fragmentShader: /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 texel;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDistance;
uniform float blurRadius;
varying vec2 vUv;

float viewDistance(vec2 uv) {
  float d = texture2D(tDepth, uv).r;
  // The sky is at the far plane: as blurred as the farthest ground.
  return d > 0.9999 ? cameraFar : -perspectiveDepthToViewZ(d, cameraNear, cameraFar);
}

// How far out of focus a point at this distance is, 0 to 1: a band round the focus stays sharp, the near and far sides blur.
float blurAmount(float z) {
  float band = focusDistance * 0.25;
  return clamp((abs(z - focusDistance) - band) / (focusDistance * 0.9), 0.0, 1.0);
}

void main() {
  float c = blurAmount(viewDistance(vUv));
  vec4 sum = texture2D(tDiffuse, vUv);
  float total = 1.0;
  // Two rings of a golden-angle spiral; a neighbour only counts if it is not much sharper than this pixel, so a sharp
  // foreground never bleeds into a blurred background.
  for (int i = 1; i <= 24; i++) {
    float r = sqrt(float(i) / 24.0);
    float a = float(i) * 2.399963;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * r * c * blurRadius * texel;
    float w = step(blurAmount(viewDistance(uv)) * 1.25 + 0.02, c) < 0.5 ? 1.0 : 0.0;
    sum += texture2D(tDiffuse, uv) * w;
    total += w;
  }
  gl_FragColor = sum / total;
}`,
};

/** A soft focus: blurs by distance from `focusDistance` (view units), drawn back into the scene target like the occlusion. Off until asked. */
export class DofPass extends InPlacePass {
  constructor(depth: { value: THREE.Texture | null }) {
    super(DofShader, depth);
    this.enabled = false;
  }

  override setSize(width: number, height: number): void {
    this.uniforms.texel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  /** The blur is measured in screen pixels at a render scale of 1; a sharper render scale spreads it over more pixels. */
  setPixelRatio(ratio: number): void {
    this.uniforms.blurRadius.value = DOF_BLUR_PIXELS * ratio;
  }

  /** Focuses on what is `distance` away from this camera. */
  focus(camera: THREE.PerspectiveCamera, distance: number): void {
    this.uniforms.focusDistance.value = distance;
    this.uniforms.cameraNear.value = camera.near;
    this.uniforms.cameraFar.value = camera.far;
  }
}

/**
 * Multisamples for the scene target. three discards a multisampled target's colour after each resolve in Oculus
 * Browser, which makes any later blend onto it (overlays, bloom) undefined; there the scene is not multisampled.
 */
export function sceneSamples(userAgent: string): number {
  return /OculusBrowser/.test(userAgent) ? 0 : 4;
}

/** The scene drawn through ambient occlusion, bloom, and one final pass of haze, tone mapping and the grade. */
export class PostFx {
  readonly composer: EffectComposer;
  private readonly ao: AoPass;
  private readonly aoApply: AoApplyPass;
  private readonly bloom: BloomPass;
  private readonly final: FinalPass;
  private readonly dof: DofPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    // Multisampled HDR target with a depth texture: antialiasing survives, and the haze can read depth.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: sceneSamples(typeof navigator === 'undefined' ? '' : navigator.userAgent) });
    const depthTexture = new THREE.DepthTexture(1, 1);
    target.depthTexture = depthTexture;
    this.composer = new EffectComposer(renderer, target);
    const scenePass = new ScenePass(scene, camera);
    this.ao = new AoPass(scene, camera, scenePass.depth, depthTexture);
    this.aoApply = new AoApplyPass(scenePass.depth);
    // The occlusion map keeps its texture object across resizes, so it is handed over once.
    this.aoApply.uniforms.tAo.value = this.ao.gtaoMap;
    this.bloom = new BloomPass(new THREE.Vector2(1, 1), 0.3, 0.6, 0.9);
    this.dof = new DofPass(scenePass.depth);
    this.final = new FinalPass(scenePass.depth, this.bloom);
    this.composer.addPass(scenePass);
    this.composer.addPass(this.ao);
    this.composer.addPass(this.aoApply);
    this.composer.addPass(new OverlayPass(scene, camera));
    this.composer.addPass(this.dof);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.final);
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    (this.final.uniforms.texel.value as THREE.Vector2).set(1 / Math.max(1, Math.round(w * pixelRatio)), 1 / Math.max(1, Math.round(h * pixelRatio)));
    this.composer.setPixelRatio(pixelRatio);
    this.dof.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  update(p: LookParams, s: LookScene): void {
    applyLook({ final: this.final, bloom: this.bloom, ao: this.ao, aoApply: this.aoApply }, p, s);
  }

  /** Turns the pixel look's dither, palette and ink outlines on or off. */
  setPixelLook(on: boolean): void {
    this.final.uniforms.pixelLook.value = on ? 1 : 0;
  }

  /** Turns the soft focus on or off. */
  setDof(on: boolean): void {
    this.dof.enabled = on;
  }

  /** Focuses the soft focus on what is `distance` from the camera. */
  focus(camera: THREE.PerspectiveCamera, distance: number): void {
    this.dof.focus(camera, distance);
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
