import * as THREE from 'three';
import { markShared } from '../materials';
import { withRim } from '../rimLight';

/**
 * What houses are made of: a physically based material for each, from pictures drawn by `tools/textures/house.py`.
 * One material serves every house on the map. What sets houses apart is in the vertices (see `HouseMesh`): the colour,
 * and in its alpha how worn the coat of paint or plaster is (1: bare, no coat at all).
 */
export const SURFACES = ['plaster', 'limedBrick', 'wood', 'thatch', 'clay', 'brick', 'stone'] as const;
export type Surface = (typeof SURFACES)[number];

interface Look {
  /** The picture set it is drawn with. */
  picture: string;
  /** World units one repeat of the picture covers. */
  tile: number;
  /** How strong the relief is. */
  relief: number;
  /** What shows where the coat has come off: a picture, its tint and its size. */
  under: { picture: string; tint: string; tile: number };
  /** The coat hides the picture's own colour (paint on wood), instead of tinting it (lime wash on plaster). */
  covers?: boolean;
}

const DAUB = { picture: 'plaster', tint: '#a07c54', tile: 0.3 };
export const LOOKS: Record<Surface, Look> = {
  plaster: { picture: 'plaster', tile: 0.62, relief: 0.8, under: DAUB },
  /** Lime plaster over brick, which shows where it has fallen. */
  limedBrick: { picture: 'plaster', tile: 0.62, relief: 0.8, under: { picture: 'brick', tint: '#e8dcd2', tile: 0.4 } },
  wood: { picture: 'wood', tile: 0.34, relief: 1, under: { picture: 'wood', tint: '#ffffff', tile: 0.34 }, covers: true },
  thatch: { picture: 'thatch', tile: 0.3, relief: 1.5, under: DAUB },
  clay: { picture: 'clay', tile: 0.3, relief: 0.9, under: DAUB },
  brick: { picture: 'brick', tile: 0.4, relief: 1.1, under: DAUB },
  stone: { picture: 'stone', tile: 0.5, relief: 1.2, under: DAUB },
};

const FOLDER = 'textures/house/';
const loads: Promise<void>[] = [];
const pictures = new Map<string, THREE.Texture>();

/** One flat pixel, so a house is its own colour until the picture arrives, and stays so if it never does. */
function pixel(colour: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
  }
  return c;
}

const FLAT: Record<string, string> = { normal: '#8080ff', orm: '#ffe6ff', color: '#c8b496' };

function picture(name: string, kind: 'color' | 'normal' | 'orm'): THREE.Texture {
  const key = `${name}-${kind}`;
  const known = pictures.get(key);
  if (known) return known;
  const t = markShared(new THREE.Texture());
  pictures.set(key, t);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
  if (typeof document === 'undefined') return t;
  t.image = pixel(name === 'plaster' && kind === 'color' ? '#dedad2' : FLAT[kind]);
  t.needsUpdate = true;
  loads.push(
    new Promise((done) => {
      new THREE.ImageLoader().load(
        `${import.meta.env.BASE_URL}${FOLDER}${key}.webp`,
        (image) => {
          // The graphics card keeps a texture's first size: let go of the pixel before giving it the picture.
          t.dispose();
          t.image = image;
          t.needsUpdate = true;
          done();
        },
        undefined,
        () => {
          console.warn(`The house picture ${key} did not load; drawing it flat.`);
          done();
        },
      );
    }),
  );
  return t;
}

/** When every picture asked for so far has arrived, or failed to: for whoever draws a house once and keeps the picture. */
export async function housePicturesReady(): Promise<void> {
  for (const name of SURFACES) surface(name, false);
  await Promise.all(loads);
}

const VERTEX = /* glsl */ `
#include <project_vertex>
vec4 faluAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
faluAt = instanceMatrix * faluAt;
#endif
vFaluAt = (modelMatrix * faluAt).xyz;
`;

const PARS = /* glsl */ `
varying vec3 vFaluAt;
uniform sampler2D faluUnder;
uniform vec3 faluUnderTint;
uniform float faluUnderScale;
uniform float faluCovers;
uniform float faluSnow;
float faluDots(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float faluDrift(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(faluDots(i), faluDots(i + vec3(1, 0, 0)), f.x), mix(faluDots(i + vec3(0, 1, 0)), faluDots(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(faluDots(i + vec3(0, 0, 1)), faluDots(i + vec3(1, 0, 1)), f.x), mix(faluDots(i + vec3(0, 1, 1)), faluDots(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

const COLOUR = /* glsl */ `
#ifdef USE_COLOR_ALPHA
{
  vec3 coat = diffuseColor.rgb * vColor.rgb;
  float worn = vColor.a;
  if (worn < 0.995) {
    float hold = texture2D(roughnessMap, vRoughnessMapUv).b;
    float grain = dot(diffuseColor.rgb, vec3(0.45, 0.4, 0.15));
    coat = mix(coat, vColor.rgb * (0.6 + 1.3 * grain), faluCovers);
    vec3 under = texture2D(faluUnder, vMapUv * faluUnderScale).rgb * faluUnderTint;
    // The coat stands proud of what is under it, and shades it along its broken edge.
    under *= 1.0 - 0.45 * smoothstep(worn - 0.09, worn - 0.02, hold);
    coat = mix(under, coat, smoothstep(worn - 0.015, worn + 0.015, hold));
  }
  // Patches of old rain and sun, wider than any one picture, so no two walls repeat.
  float drift = faluDrift(vFaluAt * 3.1) * 0.6 + faluDrift(vFaluAt * 9.7) * 0.4;
  diffuseColor.rgb = coat * (0.8 + 0.36 * drift);
  diffuseColor.a *= step(0.0, worn);
}
#endif
`;

const SNOW = /* glsl */ `
#include <normal_fragment_maps>
if (faluSnow > 0.0) {
  float up = inverseTransformDirection(nonPerturbedNormal, viewMatrix).y;
  float lies = faluSnow * smoothstep(0.24, 0.42, up + (faluDrift(vFaluAt * 7.0) - 0.5) * 0.3 + (faluDrift(vFaluAt * 31.0) - 0.5) * 0.16);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95), lies);
  roughnessFactor = mix(roughnessFactor, 0.8, lies);
  normal = normalize(mix(normal, nonPerturbedNormal, lies * 0.75));
}
`;

const made = new Map<string, THREE.MeshStandardMaterial>();

/** The material of a surface; `snowy` lays snow on whatever of it faces the sky. */
export function surface(name: Surface, snowy: boolean): THREE.MeshStandardMaterial {
  const key = `${name}|${snowy}`;
  let m = made.get(key);
  if (!m) {
    const look = LOOKS[name];
    const orm = picture(look.picture, 'orm');
    m = new THREE.MeshStandardMaterial({
      name,
      map: picture(look.picture, 'color'),
      normalMap: picture(look.picture, 'normal'),
      normalScale: new THREE.Vector2(look.relief, look.relief),
      roughnessMap: orm,
      aoMap: orm,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
    });
    const uniforms = {
      faluUnder: { value: picture(look.under.picture, 'color') },
      faluUnderTint: { value: new THREE.Color(look.under.tint) },
      faluUnderScale: { value: look.tile / look.under.tile },
      faluCovers: { value: look.covers ? 1 : 0 },
      faluSnow: { value: snowy ? 1 : 0 },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFaluAt;').replace('#include <project_vertex>', VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
        .replace('#include <color_fragment>', COLOUR)
        .replace('#include <normal_fragment_maps>', SNOW);
    };
    // The surfaces differ in their uniforms alone, so all of them share one shader.
    m.customProgramCacheKey = () => 'falu-house';
    made.set(key, (m = markShared(withRim(m))));
  }
  return m;
}
