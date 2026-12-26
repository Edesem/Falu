import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { LOOKS } from './looks';
import type { GroundWeights } from './groundWeights';
import { GRASS, bladeMeanColor } from './grass';

/** The four repeating ground textures (placeholders: see docs/game-design.md), relative to the site root. */
export const GROUND_TEXTURES = {
  grass: 'textures/grass.jpg',
  dirt: 'textures/dirt.jpg',
  forest: 'textures/forest-floor.jpg',
  /** Meadow dotted with wildflowers, drifted into the grass in spring and summer. */
  flowers: 'textures/flower-meadow.jpg',
  /** Other meadows that drift into the grass in broad patches, so no single pattern covers the field: a dry, grazed one, a dark lush one, a second wildflower one. */
  grassDry: 'textures/grass-dry.jpg',
  grassLush: 'textures/grass-lush.jpg',
  flowers2: 'textures/flower-meadow-2.jpg',
};

export interface GroundTextures {
  grass: THREE.Texture;
  dirt: THREE.Texture;
  forest: THREE.Texture;
  flowers: THREE.Texture;
  grassDry: THREE.Texture;
  grassLush: THREE.Texture;
  flowers2: THREE.Texture;
}

/** Loads one repeating colour texture. */
export function loadRepeating(path: string, anisotropy: number, base = import.meta.env.BASE_URL): THREE.Texture {
  const t = new THREE.TextureLoader().load(base + path);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** Loads the repeating textures (they appear on the ground as soon as each arrives). */
export function loadGroundTextures(anisotropy: number, base = import.meta.env.BASE_URL): GroundTextures {
  const load = (path: string) => loadRepeating(path, anisotropy, base);
  return {
    grass: load(GROUND_TEXTURES.grass), dirt: load(GROUND_TEXTURES.dirt), forest: load(GROUND_TEXTURES.forest), flowers: load(GROUND_TEXTURES.flowers),
    grassDry: load(GROUND_TEXTURES.grassDry),
    grassLush: load(GROUND_TEXTURES.grassLush),
    flowers2: load(GROUND_TEXTURES.flowers2),
  };
}

/** 1 once a texture's image has arrived (a loader texture has no image, or an empty one, until then), else 0. */
function isLoaded(t: THREE.Texture): number {
  const img = t.image as { width?: number } | null | undefined;
  return img && (img.width ?? 0) > 0 ? 1 : 0;
}

/** World units one repeat of a texture covers. */
export const GROUND_TILE = 1.6;
const TILE = GROUND_TILE;

/** How much of a texture's own detail shows over its tint, by season: snow smooths the ground. */
const DETAIL: Record<Season, number> = { spring: 0.9, summer: 0.9, autumn: 0.95, winter: 0.35 };

/** How much of the meadow is flowering, by season (0 none, 1 the densest drifts). Autumn and winter keep the plain grass. */
export const FLOWER_AMOUNT: Record<Season, number> = { spring: 1, summer: 0.8, autumn: 0, winter: 0 };

/** How deeply garden soil is furrowed, by season (0 smooth). Snow hides the rows. */
export const FURROW_AMOUNT: Record<Season, number> = { spring: 0.7, summer: 1, autumn: 0.8, winter: 0 };

/** World units between furrows. */
const FURROW_SPACING = 0.32;

/** The dark soil colour garden dirt is tinted towards, and the pale cover it has under snow. */
const SOIL = '#6e5236';
const SOIL_WINTER = '#e8eef2';

export const GROUND_GLSL = /* glsl */ `
uniform sampler2D faluW1;
uniform sampler2D faluW2;
uniform sampler2D faluW3;
uniform sampler2D faluGrass;
uniform sampler2D faluDirt;
uniform sampler2D faluForest;
uniform sampler2D faluFlowers;
uniform sampler2D faluGrassDry;
uniform sampler2D faluGrassLush;
uniform sampler2D faluFlowers2;
uniform vec2 faluMapSize;
uniform vec3 faluStreet;
uniform vec3 faluForestColor;
uniform vec3 faluGarden;
uniform vec3 faluShore;
uniform vec3 faluClay;
uniform float faluDetail;
uniform float faluTile;
uniform float faluFlowerAmount;
uniform float faluFurrowAmount;
uniform float faluFurrowSpacing;
uniform vec4 faluLoaded;
uniform vec3 faluLoadedB;
uniform vec3 faluBladeMean;
uniform vec3 faluDryColor;
uniform float faluDryShare;
uniform vec3 faluTint;
uniform float faluMeadowAo;
varying vec2 vFaluXZ;

float faluHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float faluNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(faluHash(i), faluHash(i + vec2(1.0, 0.0)), f.x), mix(faluHash(i + vec2(0.0, 1.0)), faluHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// A texture by world position: two scales and angles blended by a slow noise, so the repeat is hard to see.
vec3 faluSample(sampler2D t, vec2 p) {
  vec2 uv = p / faluTile;
  vec3 a = texture2D(t, uv).rgb;
  vec3 b = texture2D(t, mat2(0.8, 0.6, -0.6, 0.8) * uv * 0.37 + 0.37).rgb;
  vec3 c = texture2D(t, mat2(-0.28, 0.96, -0.96, -0.28) * uv * 0.23 + 0.71).rgb;
  vec3 ab = mix(a, b, smoothstep(0.25, 0.75, faluNoise(p * 0.19)));
  return mix(ab, c, smoothstep(0.35, 0.65, faluNoise(p * 0.11 + 9.0)) * 0.6);
}
// Slow drift of brightness and hue over many repeats of a texture (never the same twice), so no tile reads as a tile.
vec3 faluMacro(vec2 p) {
  float n = faluNoise(p * 0.07) * 0.6 + faluNoise(p * 0.19 + 5.0) * 0.4;
  float m = faluNoise(p * 0.045 + 31.0);
  return vec3(1.0 + (n - 0.5) * 0.5 + (m - 0.5) * 0.12, 1.0 + (n - 0.5) * 0.5, 1.0 + (n - 0.5) * 0.5 - (m - 0.5) * 0.12);
}
// The texture's average colour (its top, 1x1 mip, whatever the texture's size), so a tint colour is the ground's average colour.
vec3 faluMean(sampler2D t) {
  ivec2 size = textureSize(t, 0);
  return textureLod(t, vec2(0.5), floor(log2(float(max(size.x, size.y))))).rgb;
}
// Which meadow a place is: plain, dry and grazed, or dark and lush, in broad patches (tens of units across) with wandering borders.
// Returns the weights of the dry and the lush meadow; the rest is the plain one. A variant only costs taps where it shows.
vec2 faluMeadowVariant(vec2 p) {
  float n = faluNoise(p * 0.045 + 61.0) * 0.7 + faluNoise(p * 0.13 + 13.0) * 0.3;
  return vec2(smoothstep(0.58, 0.72, n), 1.0 - smoothstep(0.32, 0.46, n));
}
// Until a texture has loaded (its loaded flag is 0) it samples as black: show the plain tint then, never a dark ground.
vec3 faluAlbedo(sampler2D t, vec2 p, vec3 colour, float loaded) {
  vec3 mean = faluMean(t);
  return colour * faluMacro(p) * mix(vec3(1.0), faluSample(t, p) / max(mean, vec3(0.004)), faluDetail * loaded);
}
`;

const MAIN = /* glsl */ `
{
  vec2 gp = vFaluXZ;
  vec2 muv = gp / faluMapSize;
  // Past the map's edge (the hills) the weight maps are read mirrored, so the meadow colour and the forest floor vary
  // like the map's own instead of streaking outwards from the edge texels; paths, plots, shores and clay fade out.
  // The hills are meadow and forest floor, with the distant tint, like the map's far side.
  vec2 mir = 1.0 - abs(mod(muv, 2.0) - 1.0);
  float faluOutside = smoothstep(0.0, 3.0, length(max(max(-gp, gp - faluMapSize), vec2(0.0))));
  float faluKeep = 1.0 - faluOutside;
  vec4 w1 = texture2D(faluW1, mir);
  vec4 w2 = texture2D(faluW2, mir);
  vec4 w3 = texture2D(faluW3, mir);
  // Noise moves the borders between materials, so they wander instead of following the 8-texel weight map.
  float jit = (faluNoise(gp * 1.6) - 0.5) * 0.34 + (faluNoise(gp * 7.0 + 3.0) - 0.5) * 0.16;
  float dirt = smoothstep(0.32, 0.68, w1.r + jit) * faluKeep;
  float forest = smoothstep(0.32, 0.68, w1.g + jit * 1.2);
  float garden = smoothstep(0.3, 0.7, w1.b + jit) * faluKeep;
  float shore = smoothstep(0.3, 0.7, w1.a + jit) * faluKeep;
  float clay = smoothstep(0.3, 0.7, w2.a + jit) * faluKeep;
  // Clumps of lighter and darker meadow, a few to a unit.
  vec3 meadow = w2.rgb * (0.93 + 0.14 * faluNoise(gp * 3.1));
  // From a distance the meadow takes the colour the blades average to (their root-to-tip gradient over the meadow colour,
  // and the dry ones), so where the blades thin out the ground has the same colour and value, and no ring shows.
  float tintT = max(faluTint.z * smoothstep(faluTint.x, faluTint.y, length(vViewPosition)), faluTint.z * faluOutside);
  vec3 bladeCol = mix(meadow, faluDryColor, faluDryShare) * faluBladeMean;
  vec3 meadowT = mix(meadow, bladeCol, tintT);
  vec3 grass = faluAlbedo(faluGrass, gp, meadowT, faluLoaded.x);
  vec2 variant = faluMeadowVariant(gp);
  if (variant.x > 0.01) grass = mix(grass, faluAlbedo(faluGrassDry, gp + 37.0, meadowT, faluLoadedB.x), variant.x);
  if (variant.y > 0.01) grass = mix(grass, faluAlbedo(faluGrassLush, gp + 91.0, meadowT, faluLoadedB.y), variant.y);
  // Flowers come in drifts: a slow noise says where the meadow is in bloom, and how strongly the season allows.
  float bloom = smoothstep(0.42, 0.62, faluNoise(gp * 0.11 + 17.0) * 0.7 + faluNoise(gp * 0.37) * 0.3) * faluFlowerAmount * faluLoaded.w;
  if (bloom > 0.01) {
    // Two wildflower meadows in broad patches, blended at their borders.
    float second = smoothstep(0.4, 0.6, faluNoise(gp * 0.05 + 3.0));
    vec3 blooms = faluAlbedo(faluFlowers, gp * 0.8, meadowT, faluLoaded.w);
    if (second > 0.01) blooms = mix(blooms, faluAlbedo(faluFlowers2, gp * 0.7 + 17.0, meadowT, faluLoadedB.z), second);
    grass = mix(grass, blooms, bloom);
  }
  // Under dense, tall grass the earth is in shadow: a little darkening, in broad lush patches (the blades' own lushness is a different noise, so this is a stand-in), so gaps between blades read as depth.
  grass *= 1.0 - faluMeadowAo * (0.55 + 0.45 * faluNoise(gp * 0.3)) * (1.0 - 0.6 * tintT);
  vec3 wood = faluAlbedo(faluForest, gp, faluForestColor, faluLoaded.z);
  vec3 earth = faluStreet;
  earth = mix(earth, faluGarden, garden);
  earth = mix(earth, faluShore, shore);
  earth = mix(earth, faluClay, clay);
  vec3 earthCol = faluAlbedo(faluDirt, gp, earth, faluLoaded.y);
  // Furrows: rows along the plot (its angle is in w3, unfiltered), dark in the grooves and a touch lighter on the ridges.
  float rowA = w3.r * 3.14159265;
  float across = dot(gp, vec2(-sin(rowA), cos(rowA))) / faluFurrowSpacing + faluNoise(gp * 2.3) * 0.35;
  float ridge = 0.5 + 0.5 * cos(across * 6.2831853);
  float furrow = w3.g * garden * faluFurrowAmount;
  earthCol *= 1.0 - furrow * (0.3 - 0.3 * ridge) + furrow * 0.06 * ridge;
  diffuseColor.rgb *= mix(mix(grass, wood, forest), earthCol, dirt);
}
`;

export interface GroundMaterial {
  material: THREE.MeshStandardMaterial;
  /** The weight maps; `needsUpdate` them after rewriting `weights`. */
  weightTextures: { w1: THREE.DataTexture; w2: THREE.DataTexture; w3: THREE.DataTexture };
  setSeason(season: Season): void;
}

/** The ground's material: the three repeating textures blended by the weight maps over the season's tints. */
export function groundMaterial(weights: GroundWeights, map: { width: number; height: number }, textures: GroundTextures): GroundMaterial {
  const dataTexture = (data: Uint8Array, space: string) => {
    const t = new THREE.DataTexture(data, weights.width, weights.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = space;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const loaded = new THREE.Vector4();
  const loadedB = new THREE.Vector3();
  // The meadow colour is stored as sRGB, so it is decoded on sampling; the weights are plain numbers.
  const weightTextures = { w1: dataTexture(weights.w1, THREE.NoColorSpace), w2: dataTexture(weights.w2, THREE.SRGBColorSpace), w3: dataTexture(weights.w3, THREE.NoColorSpace) };
  // Row angles must not blend between neighbouring plots.
  weightTextures.w3.magFilter = weightTextures.w3.minFilter = THREE.NearestFilter;
  const uniforms = {
    faluW1: { value: weightTextures.w1 },
    faluW2: { value: weightTextures.w2 },
    faluW3: { value: weightTextures.w3 },
    faluGrass: { value: textures.grass },
    faluDirt: { value: textures.dirt },
    faluForest: { value: textures.forest },
    faluFlowers: { value: textures.flowers },
    faluGrassDry: { value: textures.grassDry },
    faluGrassLush: { value: textures.grassLush },
    faluFlowers2: { value: textures.flowers2 },
    faluFlowerAmount: { value: 0 },
    faluFurrowAmount: { value: 0 },
    faluFurrowSpacing: { value: FURROW_SPACING },
    faluMapSize: { value: new THREE.Vector2(map.width, map.height) },
    faluStreet: { value: new THREE.Color() },
    faluForestColor: { value: new THREE.Color() },
    faluGarden: { value: new THREE.Color() },
    faluShore: { value: new THREE.Color() },
    faluClay: { value: new THREE.Color() },
    faluDetail: { value: 1 },
    faluTile: { value: TILE },
    faluBladeMean: { value: new THREE.Color() },
    faluDryColor: { value: new THREE.Color().setRGB(GRASS.straw[0], GRASS.straw[1], GRASS.straw[2], THREE.SRGBColorSpace) },
    faluDryShare: { value: 0 },
    // Where the tint starts and ends (distance from the camera), and how much of it: none under snow, where the blades are few.
    faluTint: { value: new THREE.Vector3(GRASS.ground.tintFrom, GRASS.ground.tintTo, GRASS.ground.tint) },
    faluMeadowAo: { value: GRASS.ground.ao },
    // 1 for each texture (grass, dirt, forest, flowers) once its image has arrived; read each time the uniforms are uploaded.
    faluLoaded: {
      get value() {
        return loaded.set(isLoaded(textures.grass), isLoaded(textures.dirt), isLoaded(textures.forest), isLoaded(textures.flowers));
      },
    },
    // The same for the extra meadows: dry, lush, second wildflower.
    faluLoadedB: {
      get value() {
        return loadedB.set(isLoaded(textures.grassDry), isLoaded(textures.grassLush), isLoaded(textures.flowers2));
      },
    },
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  material.userData.ownedTextures = [weightTextures.w1, weightTextures.w2, weightTextures.w3, textures.grass, textures.dirt, textures.forest, textures.flowers, textures.grassDry, textures.grassLush, textures.flowers2];
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFaluXZ;')
      // World position, so the weight map stays aligned with the land however the mesh is placed.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaluXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_GLSL}`)
      .replace('#include <map_fragment>', MAIN);
  };
  let current: Season | null = null;
  const setSeason = (season: Season) => {
    if (season === current) return;
    current = season;
    const look = LOOKS[season];
    const winter = season === 'winter';
    uniforms.faluStreet.value.set(look.street);
    uniforms.faluForestColor.value.set(look.forestFloor);
    uniforms.faluGarden.value.set(look.garden).lerp(new THREE.Color(winter ? SOIL_WINTER : SOIL), winter ? 0.2 : 0.4);
    uniforms.faluShore.value.set(look.shore);
    uniforms.faluClay.value.set(look.clay);
    uniforms.faluDetail.value = DETAIL[season];
    uniforms.faluBladeMean.value.copy(bladeMeanColor(season));
    uniforms.faluDryShare.value = GRASS.seasons[season].dry * GRASS.look.dryMix;
    uniforms.faluTint.value.z = winter ? 0 : GRASS.ground.tint;
    uniforms.faluMeadowAo.value = winter ? 0 : GRASS.ground.ao;
    uniforms.faluFlowerAmount.value = FLOWER_AMOUNT[season];
    uniforms.faluFurrowAmount.value = FURROW_AMOUNT[season];
  };
  setSeason('spring');
  return { material, weightTextures, setSeason };
}
