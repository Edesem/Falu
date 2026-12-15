import * as THREE from 'three';
import balance from '../sim/balance.json';
import type { Season } from '../sim/calendar';
import { pointInObb, aabbOfObb, type Aabb, type Obb } from '../sim/geom';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { wind } from './crops';
import { dirtyRect, type Feature } from './dirtyRect';
import { groundFeatures } from './groundFeatures';
import { geo, markShared } from './materials';
import { freeze } from './staticMatrix';
import { LOOKS } from './looks';
import type { GrassQuality } from './graphics';
import { fbm, noise2 } from './noise';
import { withRim } from './rimLight';
import { CAMERA_FOV, CAMERA_MAX_DISTANCE } from './cameraLimits';

/** The meadow grass's numbers: densities, heights, widths, chunk size and level-of-detail distances (`balance.json`). */
export const GRASS = balance.grass;
const G = GRASS;

/* Geometric safety margins, not look numbers, so they stay here rather than in balance.json. */
/** Half the diagonal of a unit cell, rounded up: how far a blade in a cell can be from the cell's centre. */
const CELL_HALF_DIAGONAL = 0.71;
/** How far a blade's root sits below the interpolated ground, so it never floats over a slope. */
const ROOT_SINK = 0.02;
/** Slack taken off a chunk's nearest distance before thinning it, and the nearest distance thinning ever assumes. */
const LOD_SLACK = 0.3;
const LOD_NEAREST = 0.5;

/** How far the grass bends in the wind (see grassMaterial). */
export const GRASS_SWAY = G.shape.sway;


/** The density multiplier for a grass setting. */
export function grassDensity(quality: GrassQuality): number {
  return quality === 'reduced' ? G.reducedDensity : 1;
}

/* ------------------------------------------------------------------------------------------------ blade geometry */

/**
 * One blade of unit height standing in the xy plane, tapering to a point. The same blade at every distance: the far
 * one only drops curve segments.
 * Near: three segments (rows at 0, 1/3 and 2/3, then the tip), each row a left, a centre and a right vertex so the
 * shader can fold the blade into a V: 10 vertices, 10 triangles.
 * Far: a single triangle (root left, root right, tip), the same width at the root.
 * `faluH` runs 0 at the root to 1 at the tip and `faluSide` -1 to 1 across the width. The shader sizes, bends, turns
 * and lights it, so the geometry stays flat.
 */
export function bladeGeometry(lod: 'near' | 'far'): THREE.BufferGeometry {
  return geo(`grassBlade-${lod}`, () => {
    const near = lod === 'near';
    const rows = near ? [0, 1 / 3, 2 / 3] : [0];
    const per = near ? 3 : 2;
    const pos: number[] = [];
    const h: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    for (const y of rows) {
      const w = 1 - y * G.shape.taper;
      if (near) {
        pos.push(-w, y, 0, 0, y, 0, w, y, 0);
        side.push(-1, 0, 1);
        h.push(y, y, y);
      } else {
        pos.push(-w, y, 0, w, y, 0);
        side.push(-1, 1);
        h.push(y, y);
      }
    }
    // The tip.
    const tip = rows.length * per;
    pos.push(0, 1, 0);
    h.push(1);
    side.push(0);
    for (let i = 0; i < rows.length - 1; i++) {
      const a = i * per;
      if (near) index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
      else index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = (rows.length - 1) * per;
    if (near) index.push(last, last + 1, tip, last + 1, last + 2, tip);
    else index.push(last, last + 1, tip);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(h.flatMap(() => [0, 0, 1]), 3));
    g.setAttribute('faluH', new THREE.Float32BufferAttribute(h, 1));
    g.setAttribute('faluSide', new THREE.Float32BufferAttribute(side, 1));
    g.setIndex(index);
    return g;
  });
}

/* ----------------------------------------------------------------------------------------------- blade packing */

/** A blade's packed random float: bit 22 is the type (tall), then 11 bits of rotation and 11 bits of height. Exact in a float32. */
const TALL_BIT = 4194304;

export interface BladeLook {
  tall: boolean;
  /** Radians. */
  rotation: number;
  /** 0..1 within the season's height range for its type. */
  fraction: number;
}

export function unpackBlade(packed: number): BladeLook {
  const tall = packed >= TALL_BIT;
  const rest = tall ? packed - TALL_BIT : packed;
  const rotI = Math.floor(rest / 2048);
  return { tall, rotation: (rotI / 2048) * Math.PI * 2, fraction: (rest - rotI * 2048) / 2047 };
}

/** What a blade is: ordinary grass, a seed-head stalk (hay meadow only) or a wildflower. */
export type BladeKind = 'grass' | 'seed' | 'flower';
const KINDS: readonly BladeKind[] = ['grass', 'seed', 'flower'];

export interface BladeFlags {
  kind: BladeKind;
  /** A dry, yellowed blade. */
  dry: boolean;
  /** Which of the season's four flower colours (flowers only). */
  flower: number;
}

/** The flags share one float: kind (0-2, as in KINDS) + 3 for dry + 6 per flower colour. Exact and small. */
export function unpackFlags(z: number): BladeFlags {
  const flower = Math.floor(z / 6);
  const rest = z - flower * 6;
  const dry = rest >= 3;
  return { kind: KINDS[rest - (dry ? 3 : 0)], dry, flower };
}

/** A blade's height in world units for a season (the shader computes the same from the same numbers). */
export function bladeHeight(season: Season, b: BladeLook, kind: BladeKind = 'grass'): number {
  const [lo, hi] = b.tall ? G.seasons[season].tall : G.seasons[season].pasture;
  const base = lo + (hi - lo) * b.fraction;
  if (kind === 'seed') return base * (G.seedHead.height[0] + (G.seedHead.height[1] - G.seedHead.height[0]) * b.fraction);
  if (kind === 'flower') return base * (G.flower.height[0] + (G.flower.height[1] - G.flower.height[0]) * b.fraction);
  return base;
}

/** The camera's `projectionMatrix[1][1]`: 1 / tan(fov / 2) for the shared camera fov. */
const MAX_PROJECTION = 1 / Math.tan((CAMERA_FOV * Math.PI) / 360);

/**
 * How far a blade of a season can reach from its root: straight up (the tallest seed head or flower stem) and sideways
 * (the lean, the gust sway, the wind wave, the clump's spread and the width). The chunks' boxes and spheres are padded by it.
 */
export function grassReach(season: Season): { up: number; out: number } {
  const s = G.seasons[season];
  const top = Math.max(s.tall[1], s.pasture[1], s.tall[1] * G.seedHead.height[1], s.pasture[1] * G.flower.height[1]);
  // The widest a blade can be each side of its root: the widest seed or flower head (times the grass profile) on a stalk
  // widened by the thinning, or the minimum pixel width on the smallest drawing buffer (`pixel.minViewHeight`) at the farthest distance.
  const thinned = bladeHalfWidth(top, G.keep.min, 1);
  const head = Math.max(G.shape.seedProfile[1], G.shape.flowerProfile[1]);
  const pxAtFar = (G.pixel.minViewHeight * 0.5 * MAX_PROJECTION) / GRASS_FAR;
  const widest = Math.max(head * thinned, G.pixel.minWidth / (2 * pxAtFar));
  return { up: top, out: top * (G.look.lean * 1.3 + GRASS_SWAY * 1.1 + G.wave.strength) + G.clump.radius + widest };
}

/* ------------------------------------------------------------------------------------- level of detail by size on screen */

/** How far from the camera the grass is drawn at all: past the camera's farthest distance, plus a margin. */
export const GRASS_FAR = CAMERA_MAX_DISTANCE + G.lod.margin;

/**
 * The share of blades kept for a ground unit that spans `px` pixels on screen at the blade: all of them close up, and
 * fewer the smaller it looks (the same number of blades per screen pixel, down to a floor). Monotonic in `px`.
 */
export function grassKeepFraction(px: number): number {
  return Math.min(1, Math.max(G.keep.min, Math.pow(px / G.keep.fullPx, G.keep.exponent)));
}

/**
 * Whether a blade with the stable per-blade number `thin` (0..1) is drawn at `px`. A blade kept at one distance is kept
 * at every nearer one, so zooming only ever adds or removes the same few blades.
 */
export function grassKept(px: number, thin: number): boolean {
  return thin < grassKeepFraction(px);
}

/** How much wider each kept blade grows so the thinned field covers as much as the full one. */
export function bladeWidthScale(px: number): number {
  return 1 / grassKeepFraction(px);
}

/**
 * A blade's half width at its root, as the shader draws it (`faluHalf`): 1:aspect of its height `h0`, widened by 1 / `keep` so
 * the blades kept cover as much as the full field, times the shrink `s` (mask, leaving, far edge).
 */
export function bladeHalfWidth(h0: number, keep: number, s: number): number {
  return (h0 / (2 * G.width.aspect) / keep) * s;
}

/** Kept blades times the width the shader draws them at, relative to the full field: stays at 1 at every distance. */
export function grassCoverage(px: number): number {
  const keep = grassKeepFraction(px);
  return (keep * bladeHalfWidth(1, keep, 1)) / bladeHalfWidth(1, 1, 1);
}

/**
 * How much a blade shrinks on its way out: 1 while the share kept is 1 (nothing is thinned, so no blade is stunted), and as the
 * share falls, a blade just under its threshold shrinks to half (never to a point) over `keep.fadeBand`, blended in over the
 * same band so it is continuous. The shader mirrors it (`faluLeaving`).
 */
export function bladeLeavingScale(keep: number, thin: number): number {
  const band = G.keep.fadeBand;
  const min = G.shape.leaveMin;
  const leaving = min + (1 - min) * Math.min(1, Math.max(0, (keep - thin) / band));
  const active = Math.min(1, Math.max(0, (1 - keep) / band));
  return 1 + (leaving - 1) * active;
}

/**
 * A blade's half width on screen is never less than half the minimum pixel width (narrower shimmers and pops as the
 * camera moves). `widened` is how much of the minimum had to be made up, 0 to 1: the shader darkens such a blade a little.
 */
export function clampBladeWidth(half: number, px: number): { half: number; widened: number } {
  const wanted = G.pixel.minWidth / (2 * px);
  if (half >= wanted) return { half, widened: 0 };
  return { half: wanted, widened: 1 - (half * 2 * px) / G.pixel.minWidth };
}

/** Pixels one unit spans at distance 1: the screen's height in device pixels times the camera's projection. */
export function grassPixelsPerUnit(viewHeightPx: number, camera: THREE.Camera): number {
  return viewHeightPx * 0.5 * camera.projectionMatrix.elements[5];
}

/** Distance from the camera at which a chunk goes from three-segment to one-segment blades, for the view's pixels per unit. */
export function grassSwitchDistance(pxPerUnit: number): number {
  return pxPerUnit / G.lod.segmentPx;
}

/**
 * A chunk goes far when its nearest point is past the switch distance by the margin, and comes back near only when it is
 * inside the distance by the margin: small moves of the camera around the threshold flip nothing.
 */
export function chunkIsFar(wasFar: boolean, dMin: number, switchDistance: number): boolean {
  return wasFar ? dMin > switchDistance * (1 - G.lod.hysteresis) : dMin > switchDistance * (1 + G.lod.hysteresis);
}

/**
 * The thinning number below which a blade can still be drawn once its chunk is far: the share kept at the nearest a far
 * chunk can be (the switch distance less the margin). The far mesh draws exactly the blades under it.
 */
const FAR_CUT = grassKeepFraction(G.lod.segmentPx / (1 - G.lod.hysteresis));

/* ------------------------------------------------------------------------------------------------------ material */

/**
 * Shared by every season's material: the ground's weight maps and the fog mask (sampled in the vertex shader, so
 * paths, plots, water and unexplored land clear the grass with no rebuild), and the map's size.
 */
const masks = {
  faluGrassW1: { value: null as THREE.Texture | null },
  faluGrassW2: { value: null as THREE.Texture | null },
  faluGrassFog: { value: null as THREE.Texture | null },
  faluGrassMap: { value: new THREE.Vector2(1, 1) },
};

/** The numbers every material shares, straight from the balance file, and the view's height in pixels (see `setGrassViewHeight`). */
const common = {
  faluGrassLod: { value: new THREE.Vector4(GRASS_FAR, G.lod.fade, 0, 0) },
  faluGrassStyle: { value: new THREE.Vector4(G.look.facing, G.look.round, G.look.upBias, GRASS_SWAY) },
  faluGrassLean: { value: G.look.lean },
  faluGrassFold: { value: G.look.fold },
  faluGrassAspect: { value: G.width.aspect },
  faluGrassKeep: { value: new THREE.Vector4(G.keep.fullPx, G.keep.exponent, G.keep.min, G.keep.fadeBand) },
  faluGrassPixel: { value: new THREE.Vector2(G.pixel.minWidth, G.pixel.darken) },
  faluGrassFlatten: { value: new THREE.Vector2(G.lod.flatten[0], G.lod.flatten[1]) },
  faluGrassWave: { value: new THREE.Vector4(...unit2(G.wave.direction), 1 / G.wave.length, G.wave.speed) },
  faluGrassWaveMix: { value: new THREE.Vector2(G.wave.strength, G.wave.light) },
  faluGrassDecor: { value: new THREE.Vector4(G.seedHead.height[0], G.seedHead.height[1], G.flower.height[0], G.flower.height[1]) },
  /** Stem and head widths of seed stalks and flowers, as a share of the grass profile. */
  faluGrassProfile: { value: new THREE.Vector4(G.shape.seedProfile[0], G.shape.seedProfile[1], G.shape.flowerProfile[0], G.shape.flowerProfile[1]) },
  /** The grass's taper to its tip, the smallest a leaving blade shrinks to, where the far shrink starts (share of the fade) and the least lean. */
  faluGrassShape: { value: new THREE.Vector4(G.shape.taper, G.shape.leaveMin, G.shape.farShrink, G.shape.leanBase) },
  faluGrassCurve: { value: G.shape.curve },
  faluGrassPatch: { value: new THREE.Vector4(G.patch.scale, G.patch.hue, G.patch.value, G.patch.clump) },
  faluGrassDryMix: { value: G.look.dryMix },
  faluGrassTipMix: { value: G.ground.tipMix },
  /** The screen's height in device pixels (full resolution). */
  faluGrassView: { value: 1080 },
  /** The view's height in pixels actually rendered (see `setGrassRenderHeight`). */
  faluGrassRender: { value: 1080 },
  /** Pixels per world unit (as rendered) below which the wind stops bending blades, and above which it bends them fully. */
  faluGrassMotion: { value: new THREE.Vector2(G.motion.fadePx[0], G.motion.fadePx[1]) },
  /** Blades under these pixels per world unit (as rendered) take up to `mix` of the ground's colour and lose their shade jitter. */
  faluGrassContrast: { value: new THREE.Vector3(G.contrast.fadePx[0], G.contrast.fadePx[1], G.contrast.mix) },
};

function unit2(v: readonly number[]): [number, number] {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

/**
 * Tells the grass how tall the screen is in device pixels at full resolution (call it on resize and when the device pixel ratio
 * changes), so the level of detail follows the size blades have on screen and not the adaptive render scale.
 */
export function setGrassViewHeight(px: number): void {
  common.faluGrassView.value = Math.max(1, px);
}

/**
 * Tells the grass how tall the view is in pixels actually rendered (screen height times the render pixel ratio). It is separate
 * from `setGrassViewHeight` because aliasing depends on the samples really drawn, and the sway fade does not change draw cost,
 * so the adaptive-scale feedback loop that `grassPixelRatio` guards against does not apply to it.
 */
export function setGrassRenderHeight(px: number): void {
  common.faluGrassRender.value = Math.max(1, px);
}

/** How much of the wind's bend a blade shows, for px pixels (as rendered) per world unit at its root. */
export function grassSwayFade(px: number): number {
  return smoothstep(G.motion.fadePx[0], G.motion.fadePx[1], px);
}

/** How far a blade at px pixels (as rendered) per world unit moves toward the ground's colour: `mix` when tiny, 0 when big. */
export function grassContrastFade(px: number): number {
  return (1 - smoothstep(G.contrast.fadePx[0], G.contrast.fadePx[1], px)) * G.contrast.mix;
}

/** The screen height the grass is working with. */
export function grassViewHeight(): number {
  return common.faluGrassView.value;
}

/**
 * Points the grass at the ground's two weight maps and the fog's mask. Call it once for a view (the textures are
 * the ones the ground and the fog already keep up to date), and again if the maps are replaced.
 */
export function bindGrassMasks(t: { w1: THREE.Texture; w2: THREE.Texture; fog: THREE.Texture }, map: { width: number; height: number }): void {
  masks.faluGrassW1.value = t.w1;
  masks.faluGrassW2.value = t.w2;
  masks.faluGrassFog.value = t.fog;
  masks.faluGrassMap.value.set(map.width, map.height);
}

/** The meadow tint of a season's blade on average, a colour multiplier: between the root and tip multipliers. The ground takes this colour at a distance. */
export function bladeMeanColor(season: Season): THREE.Color {
  const { root, tip } = LOOKS[season].grass;
  return new THREE.Color(...root).lerp(new THREE.Color(...tip), G.ground.tipMix);
}

/** The season's four flower colours (as many as the look has, repeated to fill four). */
function flowerColors(season: Season): THREE.Color[] {
  const list = LOOKS[season].flowers;
  return Array.from({ length: 4 }, (_, i) => new THREE.Color(list.length ? list[i % list.length] : '#ffffff'));
}

const grassMats = new Map<Season, THREE.MeshStandardMaterial>();

const VERTEX_DECLARATIONS = /* glsl */ `
attribute vec4 faluInst;
attribute vec4 faluInst2;
attribute float faluH;
attribute float faluSide;
uniform float uWind;
uniform vec2 faluGrassMap;
uniform sampler2D faluGrassW1;
uniform sampler2D faluGrassW2;
uniform sampler2D faluGrassFog;
uniform vec4 faluGrassLod;
uniform vec4 faluGrassStyle;
uniform float faluGrassLean;
uniform float faluGrassFold;
uniform float faluGrassAspect;
uniform vec4 faluGrassKeep;
uniform vec2 faluGrassPixel;
uniform vec2 faluGrassFlatten;
uniform float faluGrassRender;
uniform vec2 faluGrassMotion;
uniform vec3 faluGrassContrast;
uniform vec4 faluGrassWave;
uniform vec2 faluGrassWaveMix;
uniform vec4 faluGrassDecor;
uniform vec4 faluGrassProfile;
uniform vec4 faluGrassShape;
uniform float faluGrassCurve;
uniform vec4 faluGrassPatch;
uniform vec3 faluGrassSeed;
uniform vec3 faluGrassFlowers[4];
uniform float faluGrassDryMix;
uniform float faluGrassView;
uniform vec4 faluGrassSize;
uniform vec3 faluGrassDry;
uniform float faluGrassUseDry;
uniform vec3 faluGrassHill;
uniform vec4 faluGrassMask;
uniform vec4 faluGrassMask2;
uniform float faluGrassShade;
varying float vFaluH;
varying vec3 vFaluCol;
varying vec3 vFaluHeadCol;
varying float vFaluHead;
varying vec3 vFaluGroundCol;
varying float vFaluGround;
varying float vFaluWave;

float faluHash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float faluVNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(faluHash2(i), faluHash2(i + vec2(1.0, 0.0)), f.x), mix(faluHash2(i + vec2(0.0, 1.0)), faluHash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/**
 * Everything about one blade, worked out from its packed instance (x, ground height, z, and a packed random; then the
 * stable thinning number, its place in its clump, its kind flags and its clump): how much of the ground's masks let it
 * stand, how big a unit looks on screen at its root, and so how many blades are kept and how wide they are; then its
 * frame. Runs where the normal is set up, since the normal is part of it. Positions are world positions: the chunk
 * meshes sit at the origin.
 */
export const GRASS_VERTEX_SHAPE = /* glsl */ `
float faluPk = faluInst.w;
float faluTall = step(4194304.0, faluPk);
faluPk -= faluTall * 4194304.0;
float faluRotI = floor(faluPk / 2048.0);
float faluHr = (faluPk - faluRotI * 2048.0) / 2047.0;
float faluRot = faluRotI / 2048.0 * 6.2831853;
float faluRand = fract(faluRot * 7.13 + faluHr * 3.7);
vec3 faluRoot = faluInst.xyz;
float faluThin = faluInst2.x;
float faluRadial = faluInst2.y;
float faluFlags = faluInst2.z;
float faluClump = faluInst2.w;
float faluKind = mod(faluFlags, 3.0);
float faluDryF = mod(floor(faluFlags / 3.0), 2.0);
float faluFlowerI = floor(faluFlags / 6.0);
float faluSeed = 1.0 - min(1.0, abs(faluKind - 1.0));
float faluBloom = 1.0 - min(1.0, abs(faluKind - 2.0));

// Where the ground says there is no meadow, and where the fog has not been lifted, the blade shrinks to nothing.
vec2 faluUv = faluRoot.xz / faluGrassMap;
float faluIn = step(0.0, faluUv.x) * step(faluUv.x, 1.0) * step(0.0, faluUv.y) * step(faluUv.y, 1.0);
vec4 faluW1 = texture2D(faluGrassW1, faluUv);
vec4 faluW2 = texture2D(faluGrassW2, faluUv);
float faluBare = max(max(faluW1.r, faluW1.b), max(faluW1.a, faluW2.a));
float faluMask = mix(1.0, (1.0 - smoothstep(faluGrassMask.x, faluGrassMask.y, faluBare)) * (1.0 - smoothstep(faluGrassMask.z, faluGrassMask.w, faluW1.g)), faluIn);
faluMask *= smoothstep(faluGrassMask2.x, faluGrassMask2.y, texture2D(faluGrassFog, faluUv).r);

// How big a ground unit looks at the root, in pixels at full screen resolution (the same for any adaptive render scale). Blades are thinned by a
// stable number of their own, so the same ones come and go; those that stay widen to keep the cover; and a leaving blade
// shrinks a little first. The same maths as grassKeepFraction in grass.ts.
vec3 faluToCam = cameraPosition - faluRoot;
float faluDist = length(faluToCam);
float faluPx = faluGrassView * 0.5 * projectionMatrix[1][1] / max(faluDist, 0.05);
float faluPxR = faluGrassRender * 0.5 * projectionMatrix[1][1] / max(faluDist, 0.05);
float faluMove = smoothstep(faluGrassMotion.x, faluGrassMotion.y, faluPxR);
float faluSoft = (1.0 - smoothstep(faluGrassContrast.x, faluGrassContrast.y, faluPxR)) * faluGrassContrast.z;
float faluKeepF = clamp(pow(faluPx / faluGrassKeep.x, faluGrassKeep.y), faluGrassKeep.z, 1.0);
float faluPresent = step(faluThin, faluKeepF);
float faluLeaving = mix(1.0, mix(faluGrassShape.y, 1.0, clamp((faluKeepF - faluThin) / faluGrassKeep.w, 0.0, 1.0)), clamp((1.0 - faluKeepF) / faluGrassKeep.w, 0.0, 1.0));
// Past the farthest distance the colour goes to the ground's first and the blade shrinks last.
float faluGroundMix = smoothstep(faluGrassLod.x - faluGrassLod.y, faluGrassLod.x, faluDist);
float faluFarShrink = 1.0 - smoothstep(faluGrassLod.x - faluGrassLod.y * faluGrassShape.z, faluGrassLod.x, faluDist);
float faluS = faluMask * faluPresent * faluLeaving * faluFarShrink;

vec2 faluSize = mix(faluGrassSize.xy, faluGrassSize.zw, faluTall);
float faluMul = mix(1.0, mix(faluGrassDecor.x, faluGrassDecor.y, faluHr), faluSeed) * mix(1.0, mix(faluGrassDecor.z, faluGrassDecor.w, faluHr), faluBloom);
float faluH0 = mix(faluSize.x, faluSize.y, faluHr) * faluMul;
float faluHt = faluH0 * faluS;
// A blade is 1:aspect as wide as tall at the root; thinned fields widen the blades that stay, and none is under the minimum on screen.
float faluHalf = faluH0 / (2.0 * faluGrassAspect) / faluKeepF * faluS;
float faluWide = faluHalf * 2.0 * faluPx;
float faluHalfC = max(faluHalf, faluGrassPixel.x / (2.0 * faluPx) * faluS);
float faluNarrow = clamp(1.0 - faluWide / faluGrassPixel.x, 0.0, 1.0);

// Seed heads and flowers are a thin stem with a thick head on top; grass tapers to its tip.
float faluProf = mix(1.0 - faluH * faluGrassShape.x, mix(faluGrassProfile.x, faluGrassProfile.y, step(0.5, faluH)), faluSeed);
faluProf = mix(faluProf, mix(faluGrassProfile.z, faluGrassProfile.w, step(0.5, faluH)), faluBloom);
float faluX = faluSide * faluProf;

// Turn a blade that is close to edge-on toward the camera, so it never vanishes. Blades are the same either side
// (mod pi), and the turn is full exactly at edge-on, so it is continuous as the camera moves.
float faluToward = atan(-faluToCam.x, faluToCam.z);
float faluDelta = mod(faluToward - faluRot + 1.5707963, 3.1415927) - 1.5707963;
float faluAngle = faluRot + faluDelta * smoothstep(faluGrassStyle.x, 1.5707963, abs(faluDelta));
vec3 faluR = vec3(cos(faluAngle), 0.0, sin(faluAngle));
vec3 faluF = vec3(-sin(faluAngle), 0.0, cos(faluAngle));

// The blade curves along its length: it leans over the more, the higher the point (blades at a clump's edge lean the
// most, outward), and gusts and the wind wave add to the lean. The wave travels with the wind and bends whole bands together.
float faluLean = faluGrassLean * (faluGrassShape.w + faluRand) * (0.7 + 0.6 * faluRadial);
float faluGust = sin(uWind * 1.3 + faluRoot.x * 0.9 + faluRoot.z * 0.6) * 0.6 + sin(uWind * 2.9 + faluRoot.x * 2.3 - faluRoot.z * 1.7) * 0.4;
float faluAlong = dot(faluRoot.xz, faluGrassWave.xy);
float faluAcross = dot(faluRoot.xz, vec2(-faluGrassWave.y, faluGrassWave.x));
float faluWave = faluVNoise(vec2((faluAlong - uWind * faluGrassWave.w) * faluGrassWave.z, faluAcross * faluGrassWave.z * 0.7));
float faluY = position.y;
float faluUp = faluY * (1.0 - faluGrassCurve * faluLean * faluLean * faluY);
float faluOver = faluLean * faluY * faluY;
float faluSway = faluGust * faluGrassStyle.w * faluY * faluY * faluMove;
float faluBend = faluWave * faluGrassWaveMix.x * faluY * faluY * faluMove;
// The centre vertices of a row lift along the normal, folding the blade into a V that catches the light on one side.
float faluFoldUp = faluGrassFold * faluProf * faluHalfC * (1.0 - abs(faluSide)) * step(faluH, 0.99);
vec3 faluP = faluRoot
  + faluR * (faluX * faluHalfC)
  + vec3(0.0, faluUp, 0.0) * faluHt
  + faluF * (faluOver * faluHt + faluFoldUp)
  + vec3(faluSway, 0.0, faluSway * 0.4) * faluHt
  + vec3(faluGrassWave.x, 0.0, faluGrassWave.y) * (faluBend * faluHt);

// The normal follows the curve, tilts across the width so a flat blade shades as if rounded, and leans up like the
// meadow it grows from. It is made to face the camera: the sign flips back for the back face, which three flips.
// Far away it turns to the ground's own up, so a distant blade shades like the ground under it and does not sparkle.
vec3 faluN = normalize(faluF * (1.0 - 0.5 * faluLean * faluLean * faluY) - vec3(0.0, 1.0, 0.0) * (2.0 * faluLean * faluY));
float faluFace = dot(faluF, faluToCam) >= 0.0 ? 1.0 : -1.0;
vec3 faluNs = normalize(faluFace * faluN + faluR * (faluSide * faluGrassStyle.y) + vec3(0.0, faluGrassStyle.z, 0.0));
float faluFlat = 1.0 - smoothstep(faluGrassFlatten.x, faluGrassFlatten.y, faluPx);
vec3 objectNormal = faluFace * normalize(mix(faluNs, vec3(0.0, 1.0, 0.0), faluFlat));
`;

/** The blade's position, its height up the blade for the gradient, and its colour: the meadow under it. */
const BLADE_POSITION = /* glsl */ `
vec3 transformed = faluP;
vFaluH = faluH;
vFaluWave = faluWave;
{
  // The meadow colour under the root, so the blade melts into the ground; past the map's edge the hills' tint.
  float faluOut = length(faluRoot.xz - clamp(faluRoot.xz, vec2(0.0), faluGrassMap));
  vec3 faluMeadow = mix(faluW2.rgb, faluGrassHill, smoothstep(0.0, faluGrassMask2.z, faluOut) * faluGrassMask2.w);
  vec3 faluCol = mix(faluMeadow, faluGrassDry, faluGrassUseDry);
  // Broad patches of greener and yellower meadow from slow noise of the place, and a little value jitter per clump.
  float faluPatch = faluVNoise(faluRoot.xz * faluGrassPatch.x);
  vec3 faluGreener = vec3(1.0 - faluGrassPatch.y * 0.55, 1.0 + faluGrassPatch.y * 0.2, 1.0 - faluGrassPatch.y * 0.45);
  vec3 faluYellower = vec3(1.0 + faluGrassPatch.y * 0.45, 1.0 + faluGrassPatch.y * 0.05, 1.0 - faluGrassPatch.y * 0.8);
  faluCol *= mix(faluGreener, faluYellower, faluPatch) * (1.0 + faluGrassPatch.z * (faluPatch - 0.5) * 2.0);
  faluCol *= 1.0 + faluGrassPatch.w * (fract(faluClump * 0.61803) - 0.5) * 2.0;
  // Dry, yellowed blades.
  faluCol = mix(faluCol, faluGrassDry, faluDryF * faluGrassDryMix);
  vFaluCol = faluCol * (1.0 + faluGrassShade * (1.0 - faluSoft) * (faluRand - 0.5));
  // The head of a seed stalk is pale; a flower's is the colour of its patch.
  vFaluHead = step(0.5, faluH) * max(faluSeed, faluBloom);
  vFaluHeadCol = mix(faluGrassSeed, faluGrassFlowers[int(clamp(faluFlowerI, 0.0, 3.0))], faluBloom);
  // Far away, and where the width had to be made up, the blade takes the ground's colour, so the field does not brighten as you zoom out.
  vFaluGroundCol = faluMeadow;
  vFaluGround = max(max(faluGroundMix, faluNarrow * faluGrassPixel.y), faluSoft);
}
`;

/**
 * The meadow-grass material for a season. Each blade runs from a dark root to a bright tip (the season's colours),
 * takes the meadow colour from the ground's weight map under its root (with patches of greener and yellower grass,
 * dry blades, pale seed heads and the odd wildflower), and glows when the camera looks through it towards the sun (the
 * rim light's shared sun uniforms: it follows the sun and is gone at night). Wind waves bend whole bands of it and
 * lighten them.
 *
 * The geometry only holds a flat blade; the vertex shader places, sizes, folds, bends and turns each one from its
 * instance (see `buildGrass`), thins and widens the field by the size a unit has on screen, sways it in the shared
 * wind, and shrinks it where paths, plots, water, shore, clay, forest floor or unexplored fog lie (see
 * `bindGrassMasks`). The material is shared by every chunk of every view.
 */
export function grassMaterial(season: Season): THREE.MeshStandardMaterial {
  let m = grassMats.get(season);
  if (m) return m;
  // Not three's own vertex colours or instance matrices: the instance is two vec4s and the colour comes from the ground.
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide });
  const { root, tip, glow } = LOOKS[season].grass;
  const sizes = G.seasons[season];
  const winter = season === 'winter';
  const uniforms = {
    faluGrassRoot: { value: new THREE.Color(...root) },
    faluGrassTip: { value: new THREE.Color(...tip) },
    faluGrassGlow: { value: glow },
    faluGrassSize: { value: new THREE.Vector4(sizes.pasture[0], sizes.pasture[1], sizes.tall[0], sizes.tall[1]) },
    // Seed stalks are dark in the green seasons and golden in autumn, with the dry grass.
    faluGrassSeed: { value: new THREE.Color(...((season === 'autumn' ? G.seedHead.autumn : G.seedHead.pale) as [number, number, number])) },
    faluGrassFlowers: { value: flowerColors(season) },
    // Winter's few stalks are straw-coloured whatever the snow under them, as the old tufts were.
    faluGrassDry: { value: new THREE.Color().setRGB(G.straw[0], G.straw[1], G.straw[2], THREE.SRGBColorSpace) },
    faluGrassUseDry: { value: winter ? 1 : 0 },
    faluGrassHill: { value: new THREE.Color(LOOKS[season].hills) },
    faluGrassMask: { value: new THREE.Vector4(G.mask.bare[0], G.mask.bare[1], G.mask.wood[0], G.mask.wood[1]) },
    faluGrassMask2: { value: new THREE.Vector4(G.mask.fog[0], G.mask.fog[1], G.hill.reach, G.hill.mix) },
    faluGrassShade: { value: G.look.shade },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    Object.assign(shader.uniforms, masks, common, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace('#include <beginnormal_vertex>', GRASS_VERTEX_SHAPE)
      .replace('#include <begin_vertex>', BLADE_POSITION);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vFaluH;\nvarying vec3 vFaluCol;\nvarying vec3 vFaluHeadCol;\nvarying float vFaluHead;\nvarying vec3 vFaluGroundCol;\nvarying float vFaluGround;\nvarying float vFaluWave;\nuniform vec3 faluGrassRoot;\nuniform vec3 faluGrassTip;\nuniform float faluGrassGlow;\nuniform float faluGrassTipMix;\nuniform vec2 faluGrassWaveMix;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 faluGradient = mix(faluGrassRoot, faluGrassTip, vFaluH);
          vec3 faluBlade = mix(faluGradient * vFaluCol, vFaluHeadCol * (0.8 + 0.4 * vFaluH), vFaluHead);
          // Far away (and where the width was made up) the blade is the ground's colour under the average of its gradient.
          faluBlade = mix(faluBlade, vFaluGroundCol * mix(faluGrassRoot, faluGrassTip, faluGrassTipMix), vFaluGround);
          // Blades bent over by a wave of wind show their light backs: the band reads lighter.
          diffuseColor.rgb *= faluBlade * (1.0 + vFaluWave * faluGrassWaveMix.y * (0.35 + 0.65 * vFaluH));
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          // Sun shining through the blade towards the eye, strongest at the thin tip.
          vec3 glowSun = normalize((viewMatrix * vec4(faluRimDir, 0.0)).xyz);
          float through = pow(max(dot(-geometryViewDir, glowSun), 0.0), 4.0);
          reflectedLight.directDiffuse += through * vFaluH * faluGrassGlow * faluRimColor * faluSunLit * diffuseColor.rgb;
        }`,
      );
  };
  // Every season runs the same shader code (its numbers are uniforms), so they share one program.
  mat.customProgramCacheKey = () => `grass|sway${GRASS_SWAY}`;
  withRim(mat);
  m = markShared(mat);
  grassMats.set(season, m);
  return m;
}

/* ------------------------------------------------------------------------------------------------------ chunks */

interface ChunkInfo {
  kind: 'near' | 'far';
  cx: number;
  cy: number;
  /** Blades in the chunk's instance buffer. */
  count: number;
  /** The chunk's box: x and z from its cell, y from the land and the tallest blade. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  /** Shared by the chunk's near and far meshes: whether the chunk is on its far blades (see `chunkIsFar`). */
  state: { far: boolean };
  /** How many blades have a thinning number in a bucket below each index: `cum[b]` is the prefix that holds every blade under bucket `b`. */
  cum: Uint32Array;
}

function chunkGrid(s: GameState): { cols: number; rows: number } {
  return { cols: Math.ceil((s.map.width + 2 * G.margin) / G.chunk), rows: Math.ceil((s.map.height + 2 * G.margin) / G.chunk) };
}

/** What stands in each chunk that the grass must keep off, or that makes the grass beside it grow tall. */
interface Obstacles {
  buildings: Obb[];
  /** Tree positions: x, y pairs. */
  trees: number[];
  plots: Obb[];
}

const TREE_CLEARANCE = balance.nodes.treeClearance;

/** Sorts the buildings, trees and plots into the chunks they touch (with the reach of the tall-grass edge). */
function indexObstacles(s: GameState): Map<number, Obstacles> {
  const { cols, rows } = chunkGrid(s);
  const out = new Map<number, Obstacles>();
  const reach = Math.max(TREE_CLEARANCE, G.tall.edgeRadius) + 1;
  const at = (minX: number, minY: number, maxX: number, maxY: number, add: (o: Obstacles) => void) => {
    const c0 = Math.max(0, Math.floor((minX - reach + G.margin) / G.chunk));
    const c1 = Math.min(cols - 1, Math.floor((maxX + reach + G.margin) / G.chunk));
    const r0 = Math.max(0, Math.floor((minY - reach + G.margin) / G.chunk));
    const r1 = Math.min(rows - 1, Math.floor((maxY + reach + G.margin) / G.chunk));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const key = r * cols + c;
        let o = out.get(key);
        if (!o) out.set(key, (o = { buildings: [], trees: [], plots: [] }));
        add(o);
      }
  };
  for (const b of s.buildings) {
    const a = aabbOfObb(b);
    at(a.minX, a.minY, a.maxX, a.maxY, (o) => o.buildings.push(b));
  }
  for (const p of s.plots) {
    const a = aabbOfObb(p);
    at(a.minX, a.minY, a.maxX, a.maxY, (o) => o.plots.push(p));
  }
  for (const n of s.nodes) if (n.kind === 'tree') at(n.x, n.y, n.x, n.y, (o) => o.trees.push(n.x, n.y));
  return out;
}

/** A small fast seeded random stream (mulberry32). */
function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The thinning numbers are sorted into this many buckets (a counting sort): the far mesh draws the first few. */
const BUCKETS = 256;
/** Floats a blade takes while it is built: x, y, z, packed, thin, radial, flags, clump. */
const REC = 8;

interface Scattered {
  inst: Float32Array;
  inst2: Float32Array;
  /** How many of the blades (the first ones) a far chunk draws: those the per-blade threshold can still keep once the chunk is far. */
  farCount: number;
  /** Cumulative blade counts by thinning bucket (BUCKETS + 1 entries). */
  cum: Uint32Array;
}

/**
 * Scatters one chunk's blades in clumps. The map is cut into cells a unit square; each cell gets blades by the lushness
 * noise and the season, in clumps of 4 to 12 round a centre in the cell, each blade leaning outward from it. Every blade
 * gets a stable random number to thin by, and the buffer is sorted by it (a counting sort), so any prefix of the buffer
 * is an even thinning of the whole chunk and the same blades go first as the camera draws away.
 */
function scatterChunk(s: GameState, season: Season, mult: number, cx: number, cy: number, obstacles: Obstacles | undefined): Scattered {
  const size = G.chunk;
  const x0 = -G.margin + cx * size;
  const z0 = -G.margin + cy * size;
  const { width, height } = s.map;
  const look = G.seasons[season];
  const cells = size * size;
  const counts = new Uint16Array(cells);
  const pTall = new Float32Array(cells);
  // Keyed by the game's map seed too, so each game has its own scatter (and the same one every time it is rebuilt).
  const random = rng(Math.imul(s.map.seed ?? 1, 0x9e3779b1) ^ (cx * 7919 + cy * 104729 + G.seed));
  const trees = obstacles?.trees ?? [];
  const plots = obstacles?.plots ?? [];
  const edge2 = G.tall.edgeRadius * G.tall.edgeRadius;
  // The trees each cell has to look at: those within the tall-grass edge of the cell (a cell in a wood has a few, not the wood's hundreds).
  const reachCell = G.tall.edgeRadius + CELL_HALF_DIAGONAL;
  const reachCell2 = reachCell * reachCell;
  const cellTrees: number[] = [];
  const treeFrom = new Int32Array(cells + 1);
  let sum = 0;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = x0 + i + 0.5;
      const z = z0 + j + 0.5;
      const out = Math.max(0, -x, x - width, -z, z - height);
      const lush = fbm(x * 0.3, z * 0.3, 3, 47);
      // The grass carries on past the map's edge onto the hills, thinning out.
      const thin = Math.max(0, 1 - out / G.margin);
      const bonus = G.density.lushGain * Math.min(Math.max(0, lush - G.density.lushFrom), G.density.lushMax - G.density.lushFrom);
      const d = (G.density.base + bonus) * look.density * mult * thin;
      const n = Math.floor(d) + (random() < d - Math.floor(d) ? 1 : 0);
      const k = j * size + i;
      counts[k] = n;
      sum += n;
      // Tall hay-meadow grass where it is lush, and along the edges of woods and fields.
      let p = smoothstep(G.tall.from, G.tall.from + G.tall.range, lush);
      let nearEdge = false;
      treeFrom[k] = cellTrees.length;
      for (let t = 0; t < trees.length; t += 2) {
        const d2 = (trees[t] - x) ** 2 + (trees[t + 1] - z) ** 2;
        if (d2 >= reachCell2) continue;
        cellTrees.push(trees[t], trees[t + 1]);
        if (d2 < edge2) nearEdge = true;
      }
      treeFrom[k + 1] = cellTrees.length;
      for (let t = 0; t < plots.length && !nearEdge; t++) nearEdge = (plots[t].x - x) ** 2 + (plots[t].y - z) ** 2 < (Math.hypot(plots[t].w, plots[t].h) / 2 + G.tall.edgeRadius) ** 2;
      if (nearEdge) p = Math.min(1, p + G.tall.edgeBonus);
      pTall[k] = p * look.tallShare;
    }
  // The land under the chunk: terrain height at the cell corners, interpolated per blade.
  const lattice = new Float32Array((size + 1) * (size + 1));
  for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) lattice[j * (size + 1) + i] = terrainHeight(s.map, x0 + i, z0 + j);
  const buildings = obstacles?.buildings ?? [];
  const reach2 = TREE_CLEARANCE * TREE_CLEARANCE;
  const rec = new Float32Array(sum * REC);
  const bucketCount = new Int32Array(BUCKETS);
  const [clumpLo, clumpHi] = G.clump.size;
  const TAU = Math.PI * 2;
  let n = 0;
  let clumps = 0;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      let left = counts[k];
      while (left > 0) {
        // A clump: a centre in the cell, a size, a type and a height lean it shares, and a colour of flower if it is in a flower patch.
        const members = Math.min(left, clumpLo + Math.floor(random() * (clumpHi - clumpLo + 1)));
        left -= members;
        const ccx = x0 + i + random();
        const ccz = z0 + j + random();
        const clumpId = ++clumps;
        const clumpHeight = random();
        const tall = random() < pTall[k];
        const inPatch = noise2(ccx * G.flower.patchScale, ccz * G.flower.patchScale, 83) > G.flower.patchFrom;
        const flowerColour = Math.min(3, Math.floor(noise2(ccx * 0.4, ccz * 0.4, 97) * 4));
        for (let m = 0; m < members; m++) {
          const ang = random() * TAU;
          const rr = G.clump.radius * Math.sqrt(random());
          const x = ccx + Math.cos(ang) * rr;
          const z = ccz + Math.sin(ang) * rr;
          // Always drawn from the stream so a blocked blade does not shift the rest of the clump.
          const heightMix = random();
          const rotJitter = random();
          const thinRaw = random();
          const kindRoll = random();
          const dryRoll = random();
          // Buildings and individual trees are not in the ground's weight maps (water, paths, plots and woods are).
          let blocked = false;
          for (let b = 0; b < buildings.length && !blocked; b++) blocked = pointInObb([x, z], buildings[b]);
          for (let t = treeFrom[k]; t < treeFrom[k + 1] && !blocked; t += 2) blocked = (cellTrees[t] - x) ** 2 + (cellTrees[t + 1] - z) ** 2 < reach2;
          if (blocked) continue;
          // Each blade leans outward from its clump's centre: its width runs across that direction.
          const rot = (((ang - Math.PI / 2 + (rotJitter - 0.5) * 0.8) % TAU) + TAU) % TAU;
          const rotI = Math.min(2047, Math.floor((rot / TAU) * 2048));
          const frac = clumpHeight * 0.5 + heightMix * 0.5;
          const heightI = Math.min(2047, Math.floor(frac * 2047));
          // Kind index as in KINDS: 0 grass, 1 seed head, 2 flower.
          let kind = 0;
          if (tall && kindRoll < look.seed) kind = 1;
          else if (!tall && inPatch && kindRoll < look.flower * G.flower.gain) kind = 2;
          const dry = kind === 0 && dryRoll < look.dry;
          const thin = Math.min(Math.fround(thinRaw), 0.99999994);
          // A clump spills a little over its cell's edge: extrapolate the cell's own corners rather than clamping to the edge height.
          const lx = x - (x0 + i);
          const lz = z - (z0 + j);
          const a = (j * (size + 1) + i) | 0;
          const y = (lattice[a] * (1 - lx) + lattice[a + 1] * lx) * (1 - lz) + (lattice[a + size + 1] * (1 - lx) + lattice[a + size + 2] * lx) * lz;
          const o = n * REC;
          rec[o] = x;
          rec[o + 1] = y - ROOT_SINK;
          rec[o + 2] = z;
          rec[o + 3] = rotI * 2048 + heightI + (tall ? TALL_BIT : 0);
          rec[o + 4] = thin;
          rec[o + 5] = rr / G.clump.radius;
          rec[o + 6] = kind + (dry ? 3 : 0) + flowerColour * 6;
          rec[o + 7] = clumpId;
          bucketCount[Math.floor(thin * BUCKETS)]++;
          n++;
        }
      }
    }
  // The counting sort: blades in ascending order of their thinning number.
  const start = new Int32Array(BUCKETS);
  for (let b = 1; b < BUCKETS; b++) start[b] = start[b - 1] + bucketCount[b - 1];
  const cum = new Uint32Array(BUCKETS + 1);
  for (let b = 0; b < BUCKETS; b++) cum[b + 1] = cum[b] + bucketCount[b];
  const farCount = cum[Math.min(BUCKETS, Math.ceil(FAR_CUT * BUCKETS))];
  const inst = new Float32Array(n * 4);
  const inst2 = new Float32Array(n * 4);
  for (let r = 0; r < n; r++) {
    const o = r * REC;
    const at = start[Math.floor(rec[o + 4] * BUCKETS)]++;
    inst[at * 4] = rec[o];
    inst[at * 4 + 1] = rec[o + 1];
    inst[at * 4 + 2] = rec[o + 2];
    inst[at * 4 + 3] = rec[o + 3];
    inst2[at * 4] = rec[o + 4];
    inst2[at * 4 + 1] = rec[o + 5];
    inst2[at * 4 + 2] = rec[o + 6];
    inst2[at * 4 + 3] = rec[o + 7];
  }
  return { inst, inst2, farCount, cum };
}

/** The near and far meshes of one chunk, sharing their instance buffers. Empty for a chunk with no grass. */
function buildChunk(s: GameState, season: Season, mult: number, cx: number, cy: number, obstacles: Obstacles | undefined): THREE.Mesh[] {
  const { inst: data, inst2, farCount, cum } = scatterChunk(s, season, mult, cx, cy, obstacles);
  const count = data.length / 4;
  if (!count) return [];
  const size = G.chunk;
  const minX = -G.margin + cx * size;
  const minZ = -G.margin + cy * size;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < data.length; i += 4) {
    if (data[i] < minY) minY = data[i];
    if (data[i] > maxY) maxY = data[i];
  }
  // Blades stand taller than their roots and lean, sway and bend in the wind past them (#302): the box, and the
  // sphere round it, hold every vertex of every blade at full height and full reach.
  const reach = grassReach(season);
  maxY += reach.up;
  const instance = new THREE.InstancedBufferAttribute(data, 4);
  const instance2Attr = new THREE.InstancedBufferAttribute(inst2, 4);
  const box = new THREE.Box3(new THREE.Vector3(minX - reach.out, minY, minZ - reach.out), new THREE.Vector3(minX + size + reach.out, maxY, minZ + size + reach.out));
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const state = { far: false };
  const meshes: THREE.Mesh[] = [];
  for (const kind of ['near', 'far'] as const) {
    const base = bladeGeometry(kind);
    const g = new THREE.InstancedBufferGeometry();
    // Own copies, so freeing one chunk's geometry never drops the buffers the others draw with.
    g.index = base.index!.clone();
    for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.getAttribute(name).clone());
    g.setAttribute('faluInst', instance);
    g.setAttribute('faluInst2', instance2Attr);
    // The same blades, shaped and coloured the same: a far chunk only skips those the per-blade threshold removes at that distance anyway.
    g.instanceCount = kind === 'near' ? count : farCount;
    g.boundingSphere = sphere.clone();
    g.boundingBox = box.clone();
    const mesh = new THREE.Mesh(g, grassMaterial(season));
    mesh.name = `grass-${cx}-${cy}-${kind}`;
    // Chunks are drawn by distance (updateGrassLod) and culled by their sphere; blades cannot be picked.
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.ownGeometry = true;
    mesh.userData.grass = { kind, cx, cy, count, minX, maxX: minX + size, minY, maxY, minZ, maxZ: minZ + size, state, cum } satisfies ChunkInfo;
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * The meadow's grass: square chunks of blades over the open meadow, thicker where the noise says the grass grows lush,
 * tall hay-meadow grass among the short pasture grass (see `balance.json` `grass`). Each chunk is two meshes of the same
 * blades, near (3 segments) and far (1 triangle), with two `vec4`s per blade; the chunk's own bounding sphere lets
 * three.js cull it. Call `updateGrassLod` each frame to show the right ones. In winter only a few dry stalks poke through the snow.
 *
 * Paths, plots, water, shore, clay, woods and the fog are not tested here: the shader reads them from the ground's
 * weight maps and the fog mask (`bindGrassMasks`). Buildings and single trees are, so a new one needs `rebuildGrassArea`.
 * `density` scales the blade count (see `grassDensity`).
 */
export function buildGrass(s: GameState, season: Season, density = 1): THREE.Group {
  const group = new THREE.Group();
  group.name = 'grass';
  const { cols, rows } = chunkGrid(s);
  const obstacles = indexObstacles(s);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (const m of buildChunk(s, season, density, cx, cy, obstacles.get(cy * cols + cx))) group.add(m);
  return freeze(group);
}

/**
 * What the built grass depends on, with the box each can reach: buildings, levelled building sites, trees and plots
 * (their edges grow tall grass). The rest of what clears the grass (paths, the plots' own ground, water, shore, clay,
 * the fog) lives in the shader's masks. Compare two lists with `grassDirtyBoxes` to find the areas for `rebuildGrassArea`.
 */
export function grassFeatures(s: GameState, features: readonly Feature[] = groundFeatures(s)): Feature[] {
  return features.filter((f) => /^(building|pad|trees|plot):/.test(f.id));
}

/** The box of each feature that appeared, vanished or changed between two lists (one box each, so distant changes stay apart). */
export function grassDirtyBoxes(prev: readonly Feature[], next: readonly Feature[]): Aabb[] {
  const before = new Map(prev.map((f) => [f.id, f]));
  const boxes: Aabb[] = [];
  for (const f of next) {
    const was = before.get(f.id);
    if (!was || was.hash !== f.hash) boxes.push(dirtyRect(was ? [was] : [], [f])!);
    before.delete(f.id);
  }
  for (const f of before.values()) boxes.push(dirtyRect([f], [])!);
  return boxes;
}

/**
 * Redoes the chunks that touch any of the world boxes (after a building went up or came down, or the ground under it was levelled).
 * The rest of the grass is untouched. Disposes the old chunks' geometry.
 */
export function rebuildGrassArea(group: THREE.Group, s: GameState, season: Season, density: number, boxes: readonly Aabb[]): void {
  const { cols, rows } = chunkGrid(s);
  const redo = new Set<number>();
  for (const box of boxes) {
    const c0 = Math.max(0, Math.floor((box.minX + G.margin) / G.chunk));
    const c1 = Math.min(cols - 1, Math.floor((box.maxX + G.margin) / G.chunk));
    const r0 = Math.max(0, Math.floor((box.minY + G.margin) / G.chunk));
    const r1 = Math.min(rows - 1, Math.floor((box.maxY + G.margin) / G.chunk));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) redo.add(r * cols + c);
  }
  for (const m of [...group.children]) {
    const info = m.userData.grass as ChunkInfo;
    if (!redo.has(info.cy * cols + info.cx)) continue;
    group.remove(m);
    (m as THREE.Mesh).geometry.dispose();
  }
  const obstacles = indexObstacles(s);
  for (const key of redo) {
    const cx = key % cols;
    const cy = Math.floor(key / cols);
    for (const m of buildChunk(s, season, density, cx, cy, obstacles.get(key))) {
      freeze(m);
      group.add(m);
    }
  }
}

/**
 * Shows each chunk's near or far blades by its distance to the camera, and hides the chunks past the far limit.
 * `pxPerUnit` is the view's pixels per unit at distance 1 (`grassPixelsPerUnit`), so the switch distance follows the size
 * blades have on screen. A chunk keeps its state until the camera is a margin past the threshold (`chunkIsFar`).
 * Cheap and allocation-free: run it every frame.
 */
export function updateGrassLod(group: THREE.Group, camera: THREE.Vector3, pxPerUnit: number): void {
  const { x, y, z } = camera;
  const switchAt = grassSwitchDistance(pxPerUnit);
  for (const m of group.children) {
    const c = m.userData.grass as ChunkInfo;
    const dx = Math.max(c.minX - x, 0, x - c.maxX);
    const dy = Math.max(c.minY - y, 0, y - c.maxY);
    const dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    const dMin = Math.sqrt(dx * dx + dy * dy + dz * dz);
    c.state.far = chunkIsFar(c.state.far, dMin, switchAt);
    m.visible = dMin < GRASS_FAR && (c.kind === 'far') === c.state.far;
    if (!m.visible) continue;
    // Draw only the blades the threshold can keep at the chunk's nearest point (the buffer is sorted by it): the rest
    // would be shrunk to nothing in the shader, so they cost nothing to leave out and the picture is the same.
    const keep = grassKeepFraction(pxPerUnit / Math.max(dMin - LOD_SLACK, LOD_NEAREST));
    (m as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount = c.cum[Math.min(BUCKETS, Math.ceil(keep * BUCKETS))];
  }
}
