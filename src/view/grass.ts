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
import { fbm } from './noise';
import { withRim } from './rimLight';

/** The meadow grass's numbers: densities, heights, widths, chunk size and level-of-detail distances (`balance.json`). */
export const GRASS = balance.grass;
const G = GRASS;

/** How far the grass bends in the wind (see grassMaterial). */
export const GRASS_SWAY = 0.35;


/** The density multiplier for a grass setting. */
export function grassDensity(quality: GrassQuality): number {
  return quality === 'reduced' ? G.reducedDensity : 1;
}

/* ------------------------------------------------------------------------------------------------ blade geometry */

/**
 * One blade of unit height standing in the xy plane, half a unit wide at the root, tapering to a point.
 * Near: three segments (rows at 0, 1/3 and 2/3, then the tip): 7 vertices, 5 triangles.
 * Far: a single triangle, wider by `width.far` to make up for the blades thinned out at a distance.
 * `faluH` runs 0 at the root to 1 at the tip, `faluSide` -1 to 1 across the width, and `faluFar` is 1 on the far blade.
 * The shader sizes, bends, turns and lights it, so the geometry stays flat.
 */
export function bladeGeometry(lod: 'near' | 'far'): THREE.BufferGeometry {
  return geo(`grassBlade-${lod}`, () => {
    const rows = lod === 'near' ? [0, 1 / 3, 2 / 3] : [0];
    const wide = lod === 'near' ? 1 : G.width.far;
    const pos: number[] = [];
    const h: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    for (const y of rows) {
      const w = (1 - y * 0.9) * wide;
      pos.push(-w, y, 0, w, y, 0);
      h.push(y, y);
      side.push(-1, 1);
    }
    // The tip.
    pos.push(0, 1, 0);
    h.push(1);
    side.push(0);
    for (let i = 0; i < rows.length - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = (rows.length - 1) * 2;
    index.push(last, last + 1, rows.length * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(h.flatMap(() => [0, 0, 1]), 3));
    g.setAttribute('faluH', new THREE.Float32BufferAttribute(h, 1));
    g.setAttribute('faluSide', new THREE.Float32BufferAttribute(side, 1));
    g.setAttribute('faluFar', new THREE.Float32BufferAttribute(h.map(() => (lod === 'far' ? 1 : 0)), 1));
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

/** A blade's height in world units for a season (the shader computes the same from the same numbers). */
export function bladeHeight(season: Season, b: BladeLook): number {
  const [lo, hi] = b.tall ? G.seasons[season].tall : G.seasons[season].pasture;
  return lo + (hi - lo) * b.fraction;
}

/* ---------------------------------------------------------------------------------------------- level of detail */

/** Which blade a distance from the camera calls for. */
export function grassLod(distance: number): 'near' | 'far' | 'hidden' {
  if (distance < G.lod.near) return 'near';
  return distance < G.lod.far ? 'far' : 'hidden';
}

const BOTH = { near: true, far: true } as const;
const NEAR = { near: true, far: false } as const;
const FAR = { near: false, far: true } as const;
const NONE = { near: false, far: false } as const;

/**
 * Which blade meshes to draw for a chunk whose nearest and farthest points are `dMin` and `dMax` from the camera.
 * Across the blend band both are drawn: the shader shrinks the near blades and grows the far ones with each
 * blade's own distance, so they swap by size and never pop. Returns shared objects, so a frame allocates nothing.
 */
export function chunkLod(dMin: number, dMax: number): { readonly near: boolean; readonly far: boolean } {
  const near = dMin < G.lod.near;
  const far = dMax > G.lod.near - G.lod.blend && dMin < G.lod.far;
  return near ? (far ? BOTH : NEAR) : far ? FAR : NONE;
}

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

/** The numbers every material shares, straight from the balance file. */
const common = {
  faluGrassLod: { value: new THREE.Vector4(G.lod.near, G.lod.blend, G.lod.far, G.lod.fade) },
  faluGrassStyle: { value: new THREE.Vector4(G.look.facing, G.look.round, G.look.upBias, GRASS_SWAY) },
  faluGrassLean: { value: G.look.lean },
};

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

const grassMats = new Map<Season, THREE.MeshStandardMaterial>();

const VERTEX_DECLARATIONS = /* glsl */ `
attribute vec4 faluInst;
attribute float faluH;
attribute float faluSide;
attribute float faluFar;
uniform float uWind;
uniform vec2 faluGrassMap;
uniform sampler2D faluGrassW1;
uniform sampler2D faluGrassW2;
uniform sampler2D faluGrassFog;
uniform vec4 faluGrassLod;
uniform vec4 faluGrassStyle;
uniform float faluGrassLean;
uniform vec4 faluGrassSize;
uniform vec2 faluGrassWidth;
uniform vec3 faluGrassDry;
uniform float faluGrassUseDry;
uniform vec3 faluGrassHill;
uniform vec4 faluGrassMask;
uniform vec4 faluGrassMask2;
uniform float faluGrassShade;
varying float vFaluH;
varying vec3 vFaluCol;
`;

/**
 * Everything about one blade, worked out from its packed instance (x, ground height, z, and a packed random):
 * how much of the ground's masks let it stand, how far from the camera it is, and so how big; then its frame.
 * Runs where the normal is set up, since the normal is part of it. Positions are world positions: the chunk meshes
 * sit at the origin.
 */
const BLADE_FRAME = /* glsl */ `
float faluPk = faluInst.w;
float faluTall = step(4194304.0, faluPk);
faluPk -= faluTall * 4194304.0;
float faluRotI = floor(faluPk / 2048.0);
float faluHr = (faluPk - faluRotI * 2048.0) / 2047.0;
float faluRot = faluRotI / 2048.0 * 6.2831853;
float faluRand = fract(faluRot * 7.13 + faluHr * 3.7);
vec3 faluRoot = faluInst.xyz;

// Where the ground says there is no meadow, and where the fog has not been lifted, the blade shrinks to nothing.
vec2 faluUv = faluRoot.xz / faluGrassMap;
float faluIn = step(0.0, faluUv.x) * step(faluUv.x, 1.0) * step(0.0, faluUv.y) * step(faluUv.y, 1.0);
vec4 faluW1 = texture2D(faluGrassW1, faluUv);
vec4 faluW2 = texture2D(faluGrassW2, faluUv);
float faluBare = max(max(faluW1.r, faluW1.b), max(faluW1.a, faluW2.a));
float faluKeep = mix(1.0, (1.0 - smoothstep(faluGrassMask.x, faluGrassMask.y, faluBare)) * (1.0 - smoothstep(faluGrassMask.z, faluGrassMask.w, faluW1.g)), faluIn);
faluKeep *= smoothstep(faluGrassMask2.x, faluGrassMask2.y, texture2D(faluGrassFog, faluUv).r);

// Near blades give way to far ones across the blend band, and everything fades out at the far limit.
vec3 faluToCam = cameraPosition - faluRoot;
float faluDist = length(faluToCam);
float faluNearT = smoothstep(faluGrassLod.x - faluGrassLod.y, faluGrassLod.x, faluDist);
float faluLod = mix(1.0 - faluNearT, faluNearT, faluFar) * (1.0 - smoothstep(faluGrassLod.z - faluGrassLod.w, faluGrassLod.z, faluDist));
float faluScale = faluKeep * faluLod;
vec2 faluSize = mix(faluGrassSize.xy, faluGrassSize.zw, faluTall);
float faluHt = mix(faluSize.x, faluSize.y, faluHr) * faluScale;
float faluWd = mix(faluGrassWidth.x, faluGrassWidth.y, faluTall) * faluScale;

// Turn a blade that is close to edge-on toward the camera, so it never vanishes. Blades are the same either side
// (mod pi), and the turn is full exactly at edge-on, so it is continuous as the camera moves.
float faluToward = atan(-faluToCam.x, faluToCam.z);
float faluDelta = mod(faluToward - faluRot + 1.5707963, 3.1415927) - 1.5707963;
float faluAngle = faluRot + faluDelta * smoothstep(faluGrassStyle.x, 1.5707963, abs(faluDelta));
vec3 faluR = vec3(cos(faluAngle), 0.0, sin(faluAngle));
vec3 faluF = vec3(-sin(faluAngle), 0.0, cos(faluAngle));

// The blade curves along its length: it leans over the more, the higher the point, and gusts add to the lean.
float faluLean = faluGrassLean * (0.3 + faluRand);
float faluGust = sin(uWind * 1.3 + faluRoot.x * 0.9 + faluRoot.z * 0.6) * 0.6 + sin(uWind * 2.9 + faluRoot.x * 2.3 - faluRoot.z * 1.7) * 0.4;
float faluY = position.y;
float faluUp = faluY * (1.0 - 0.25 * faluLean * faluLean * faluY);
float faluOver = faluLean * faluY * faluY;
float faluSway = faluGust * faluGrassStyle.w * faluY * faluY;
vec3 faluP = faluRoot
  + faluR * (position.x * faluWd)
  + vec3(0.0, faluUp, 0.0) * faluHt
  + faluF * (faluOver * faluHt)
  + vec3(faluSway, 0.0, faluSway * 0.4) * faluHt;

// The normal follows the curve, tilts across the width so a flat blade shades as if rounded, and leans up like the
// meadow it grows from. It is made to face the camera: the sign flips back for the back face, which three flips.
vec3 faluN = normalize(faluF * (1.0 - 0.5 * faluLean * faluLean * faluY) - vec3(0.0, 1.0, 0.0) * (2.0 * faluLean * faluY));
float faluFace = dot(faluF, faluToCam) >= 0.0 ? 1.0 : -1.0;
vec3 objectNormal = faluFace * normalize(faluFace * faluN + faluR * (faluSide * faluGrassStyle.y) + vec3(0.0, faluGrassStyle.z, 0.0));
`;

/** The blade's position, its height up the blade for the gradient, and its colour: the meadow under it. */
const BLADE_POSITION = /* glsl */ `
vec3 transformed = faluP;
vFaluH = faluH;
{
  // The meadow colour under the root, so the blade melts into the ground; past the map's edge the hills' tint.
  float faluOut = length(faluRoot.xz - clamp(faluRoot.xz, vec2(0.0), faluGrassMap));
  vec3 faluMeadow = mix(faluW2.rgb, faluGrassHill, smoothstep(0.0, faluGrassMask2.z, faluOut) * faluGrassMask2.w);
  vFaluCol = mix(faluMeadow, faluGrassDry, faluGrassUseDry) * (1.0 + faluGrassShade * (faluRand - 0.5));
}
`;

/**
 * The meadow-grass material for a season. Each blade runs from a dark root to a bright tip (the season's colours),
 * takes the meadow colour from the ground's weight map under its root, and glows when the camera looks through it
 * towards the sun (the rim light's shared sun uniforms: it follows the sun and is gone at night).
 *
 * The geometry only holds a flat blade; the vertex shader places, sizes, bends and turns each one from its instance
 * (see `buildGrass`), sways it in the shared wind, and shrinks it where paths, plots, water, shore, clay, forest floor
 * or unexplored fog lie (see `bindGrassMasks`). The material is shared by every chunk of every view.
 */
export function grassMaterial(season: Season): THREE.MeshStandardMaterial {
  let m = grassMats.get(season);
  if (m) return m;
  // Not three's own vertex colours or instance matrices: the instance is one vec4 and the colour comes from the ground.
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide });
  const { root, tip, glow } = LOOKS[season].grass;
  const sizes = G.seasons[season];
  const winter = season === 'winter';
  const uniforms = {
    faluGrassRoot: { value: new THREE.Color(...root) },
    faluGrassTip: { value: new THREE.Color(...tip) },
    faluGrassGlow: { value: glow },
    faluGrassSize: { value: new THREE.Vector4(sizes.pasture[0], sizes.pasture[1], sizes.tall[0], sizes.tall[1]) },
    faluGrassWidth: { value: new THREE.Vector2(G.width.pasture, G.width.tall) },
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
      .replace('#include <beginnormal_vertex>', BLADE_FRAME)
      .replace('#include <begin_vertex>', BLADE_POSITION);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFaluH;\nvarying vec3 vFaluCol;\nuniform vec3 faluGrassRoot;\nuniform vec3 faluGrassTip;\nuniform float faluGrassGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(faluGrassRoot, faluGrassTip, vFaluH) * vFaluCol;')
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

/**
 * Scatters one chunk's blades. The map is cut into cells a unit square; each cell gets blades by the lushness noise
 * and the season, and cells with blades emit them round by round (the first blade of every cell, then the second ...),
 * so any prefix of the buffer is an even thinning of the whole chunk: the far mesh draws a prefix.
 */
function scatterChunk(s: GameState, season: Season, mult: number, cx: number, cy: number, obstacles: Obstacles | undefined): Float32Array {
  const size = G.chunk;
  const x0 = -G.margin + cx * size;
  const z0 = -G.margin + cy * size;
  const { width, height } = s.map;
  const look = G.seasons[season];
  const cells = size * size;
  const counts = new Uint16Array(cells);
  const pTall = new Float32Array(cells);
  const random = rng(cx * 7919 + cy * 104729 + G.seed);
  const trees = obstacles?.trees ?? [];
  const plots = obstacles?.plots ?? [];
  const edge2 = G.tall.edgeRadius * G.tall.edgeRadius;
  // The trees each cell has to look at: those within the tall-grass edge of the cell (a cell in a wood has a few, not the wood's hundreds).
  const reachCell = G.tall.edgeRadius + 0.71;
  const reachCell2 = reachCell * reachCell;
  const cellTrees: number[] = [];
  const treeFrom = new Int32Array(cells + 1);
  let most = 0;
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
      if (n > most) most = n;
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
  const out = new Float32Array(sum * 4);
  // The land under the chunk: terrain height at the cell corners, interpolated per blade.
  const lattice = new Float32Array((size + 1) * (size + 1));
  for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) lattice[j * (size + 1) + i] = terrainHeight(s.map, x0 + i, z0 + j);
  const buildings = obstacles?.buildings ?? [];
  const reach2 = TREE_CLEARANCE * TREE_CLEARANCE;
  let n = 0;
  for (let round = 0; round < most; round++)
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const k = j * size + i;
        if (counts[k] <= round) continue;
        const fx = random();
        const fz = random();
        // One random number gives the rotation and height bits, and (in what is left over) the type.
        const r = random() * TALL_BIT;
        const packed = Math.floor(r);
        const tall = r - packed < pTall[k];
        const x = x0 + i + fx;
        const z = z0 + j + fz;
        // Buildings and individual trees are not in the ground's weight maps (water, paths, plots and woods are).
        let blocked = false;
        for (let b = 0; b < buildings.length && !blocked; b++) blocked = pointInObb([x, z], buildings[b]);
        for (let t = treeFrom[k]; t < treeFrom[k + 1] && !blocked; t += 2) blocked = (cellTrees[t] - x) ** 2 + (cellTrees[t + 1] - z) ** 2 < reach2;
        if (blocked) continue;
        const a = (j * (size + 1) + i) | 0;
        const y = (lattice[a] * (1 - fx) + lattice[a + 1] * fx) * (1 - fz) + (lattice[a + size + 1] * (1 - fx) + lattice[a + size + 2] * fx) * fz;
        out[n * 4] = x;
        out[n * 4 + 1] = y - 0.02;
        out[n * 4 + 2] = z;
        out[n * 4 + 3] = packed + (tall ? TALL_BIT : 0);
        n++;
      }
  return out.subarray(0, n * 4);
}

/** The near and far meshes of one chunk, sharing a single instance buffer. Null for a chunk with no grass. */
function buildChunk(s: GameState, season: Season, mult: number, cx: number, cy: number, obstacles: Obstacles | undefined): THREE.Mesh[] {
  const data = scatterChunk(s, season, mult, cx, cy, obstacles);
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
  const top = Math.max(G.seasons[season].tall[1], G.seasons[season].pasture[1]);
  maxY += top;
  const instance = new THREE.InstancedBufferAttribute(new Float32Array(data), 4);
  // Blades lean and sway past their roots: the sphere is as big as the chunk plus the tallest blade.
  const centre = new THREE.Vector3(minX + size / 2, (minY + maxY) / 2, minZ + size / 2);
  const radius = Math.hypot(size / 2, size / 2, (maxY - minY) / 2) + top * 0.8;
  const meshes: THREE.Mesh[] = [];
  for (const kind of ['near', 'far'] as const) {
    const base = bladeGeometry(kind);
    const g = new THREE.InstancedBufferGeometry();
    // Own copies, so freeing one chunk's geometry never drops the buffers the others draw with.
    g.index = base.index!.clone();
    for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.getAttribute(name).clone());
    g.setAttribute('faluInst', instance);
    // The far blades are a thinned, even subset of the same buffer.
    g.instanceCount = kind === 'near' ? count : Math.ceil(count * G.lod.farKeep);
    g.boundingSphere = new THREE.Sphere(centre.clone(), radius);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(minX + size, maxY, minZ + size));
    const mesh = new THREE.Mesh(g, grassMaterial(season));
    mesh.name = `grass-${cx}-${cy}-${kind}`;
    // Chunks are drawn by distance (updateGrassLod) and culled by their sphere; blades cannot be picked.
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.ownGeometry = true;
    mesh.userData.grass = { kind, cx, cy, count, minX, maxX: minX + size, minY, maxY, minZ, maxZ: minZ + size } satisfies ChunkInfo;
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * The meadow's grass: square chunks of blades over the open meadow, thicker where the noise says the grass grows lush,
 * tall hay-meadow grass among the short pasture grass (see `balance.json` `grass`). Each chunk is two meshes, near
 * blades (3 segments) and far blades (1 triangle), with one `vec4` per blade; the chunk's own bounding sphere lets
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
export function grassFeatures(s: GameState): Feature[] {
  return groundFeatures(s).filter((f) => /^(building|pad|trees|plot):/.test(f.id));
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
 * Shows each chunk's near or far blades by its distance to the camera, and hides the chunks out of range.
 * Cheap and allocation-free: run it every frame.
 */
export function updateGrassLod(group: THREE.Group, camera: THREE.Vector3): void {
  const { x, y, z } = camera;
  for (const m of group.children) {
    const c = m.userData.grass as ChunkInfo;
    const dx = Math.max(c.minX - x, 0, x - c.maxX);
    const dy = Math.max(c.minY - y, 0, y - c.maxY);
    const dz = Math.max(c.minZ - z, 0, z - c.maxZ);
    const fx = Math.max(Math.abs(c.minX - x), Math.abs(c.maxX - x));
    const fy = Math.max(Math.abs(c.minY - y), Math.abs(c.maxY - y));
    const fz = Math.max(Math.abs(c.minZ - z), Math.abs(c.maxZ - z));
    const show = chunkLod(Math.sqrt(dx * dx + dy * dy + dz * dz), Math.sqrt(fx * fx + fy * fy + fz * fz));
    m.visible = c.kind === 'near' ? show.near : show.far;
  }
}
