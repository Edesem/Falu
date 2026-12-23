import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import balance from '../sim/balance.json';
import { hillColor } from './groundColor';
import { buildHillGeometry, type HillLattice } from './hillMesh';
import { fbm, hash2 } from './noise';
import { freeze } from './staticMatrix';

export { LOOKS, type SeasonLook } from './looks';
import { LOOKS } from './looks';

export { groundSignature } from './groundFeatures';

/** Value noise that repeats every `period` units, for seamless tiling textures. */
function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const sm = (t: number) => t * t * (3 - 2 * t);
  const fx = sm(x - xi);
  const fy = sm(y - yi);
  const h = (a: number, b: number) => hash2(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * A tiling grey grain of grass blades and soil specks, like the painted map's detail, so the
 * hills just past the edge have the same texture as the meadow inside. Returns its mean in linear light.
 */
function grainTexture(): { texture: THREE.CanvasTexture; mean: number } {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  let mean = 1;
  if (ctx) {
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const n = (periodicNoise((x / S) * 8, (y / S) * 8, 8, 5) + periodicNoise((x / S) * 16, (y / S) * 16, 16, 6)) / 2;
        const v = 205 + (n - 0.5) * 50 + (hash2(x, y, 9) - 0.5) * 24;
        const o = (y * S + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 260; i++) {
      const x = hash2(i, 1, 12) * S;
      const y = hash2(i, 2, 12) * S;
      ctx.strokeStyle = i % 2 ? 'rgba(150,150,150,0.5)' : 'rgba(250,250,250,0.5)';
      // Keep blades off the border so the texture has no seam.
      if (x < 4 || y < 8 || x > S - 4) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (hash2(i, 3, 12) - 0.5) * 3, y - 2 - hash2(i, 4, 12) * 3);
      ctx.stroke();
    }
    const data = ctx.getImageData(0, 0, S, S).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += new THREE.Color().setRGB(data[i] / 255, 0, 0, THREE.SRGBColorSpace).r;
    mean = sum / (S * S);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return { texture, mean: mean || 1 };
}

/**
 * How much bigger than the small map's the land around a map is: the hills, their woods, the far ridges and the haze
 * all grow with it, so the ridges stand as far (in proportion to the map) on a large map as on a small one.
 */
export function surroundScale(map: { width: number; height: number }): number {
  const small = balance.map.sizes.small;
  return Math.hypot(map.width, map.height) / Math.hypot(small.width, small.height);
}

/** The most triangles the hills of a small map may have: two fifths of the old uniform grid. Larger maps get more, by area. */
const HILL_TRIANGLES = (168000 * 2) / 5;
/** How far under the playable ground the hills run inside the map: enough that steep land does not poke through. */
const HILL_SINK = 0.1;

/** Height of the hills' surface: the land, kept just under the playable ground inside the map. */
export function hillHeight(map: GameMap, x: number, z: number): number {
  const inside = x > 0 && z > 0 && x < map.width && z < map.height;
  return terrainHeight(map, x, z) - (inside ? HILL_SINK : 0);
}

/** Baked hill colours and the world rectangle they cover. */
export interface HillColors {
  texture: THREE.DataTexture;
  origin: [number, number];
  size: [number, number];
}

/** The hills' own material, for when there is no ground material to share. */
function bakedHillMaterial(lattice: HillLattice): {
  material: THREE.MeshStandardMaterial;
  colors: HillColors;
  recolor: (season: Season, width: number, height: number) => void;
} {
  // The colour lives in a texture with a texel on every lattice point, so a coarse mesh keeps the old detail.
  const texW = lattice.nx + 1;
  const texH = lattice.nz + 1;
  const colorData = new Uint8Array(texW * texH * 4);
  const colorMap = new THREE.DataTexture(colorData, texW, texH, THREE.RGBAFormat, THREE.UnsignedByteType);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.magFilter = THREE.LinearFilter;
  colorMap.minFilter = THREE.LinearMipmapLinearFilter;
  colorMap.generateMipmaps = true;
  colorMap.wrapS = colorMap.wrapT = THREE.ClampToEdgeWrapping;
  const origin: [number, number] = [lattice.x0 - lattice.dx / 2, lattice.z0 - lattice.dz / 2];
  const size: [number, number] = [texW * lattice.dx, texH * lattice.dz];
  const detail = grainTexture();
  const material = new THREE.MeshStandardMaterial({ roughness: 1, map: detail.texture });
  // Divide out the grain's average so the hills keep the meadow's colour on average.
  material.color.setScalar(1 / detail.mean);
  // The baked colours only live in a shader uniform, which a scan of the material's properties does not find.
  material.userData.ownedTextures = [colorMap];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hillColors = { value: colorMap };
    shader.uniforms.hillOrigin = { value: new THREE.Vector2(...origin) };
    shader.uniforms.hillSize = { value: new THREE.Vector2(...size) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHillXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHillXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHillXZ;\nuniform sampler2D hillColors;\nuniform vec2 hillOrigin;\nuniform vec2 hillSize;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture2D(hillColors, (vHillXZ - hillOrigin) / hillSize).rgb;');
  };
  const recolor = (season: Season, width: number, height: number) => {
    for (let j = 0; j < texH; j++)
      for (let i = 0; i < texW; i++) {
        const [r, g, b] = hillColor(lattice.x0 + i * lattice.dx, lattice.z0 + j * lattice.dz, lattice.height(i, j), season, width, height);
        const o = (j * texW + i) * 4;
        colorData[o] = Math.round(r * 255);
        colorData[o + 1] = Math.round(g * 255);
        colorData[o + 2] = Math.round(b * 255);
        colorData[o + 3] = 255;
      }
    colorMap.needsUpdate = true;
  };
  return { material, colors: { texture: colorMap, origin, size }, recolor };
}

/** The hills ringing the village, as high as the map's seed made them, and the far Carpathian ridges. */
export function buildSurroundings(map: GameMap, groundMaterial?: THREE.Material): {
  hills: THREE.Mesh;
  mountains: THREE.Mesh;
  recolor: (season: Season) => void;
  /** The baked hill colours, when the hills were not given the ground's own material. */
  hillColors?: HillColors;
} {
  const { width, height } = map;
  const scale = surroundScale(map);
  const pad = 60 * scale;
  const { geometry: geo, lattice } = buildHillGeometry(
    (x, z) => hillHeight(map, x, z),
    { minX: -pad, minZ: -pad, maxX: width + pad, maxZ: height + pad },
    { minX: 0, minZ: 0, maxX: width, maxZ: height },
    { maxTriangles: HILL_TRIANGLES * scale * scale },
  );
  // Given the ground's own material, the hills are the same ground as the map: same textures, tints and haze.
  // Without it they get a stand-in of their own, with colours baked for each season.
  const baked = groundMaterial ? undefined : bakedHillMaterial(lattice);
  const material = groundMaterial ?? baked!.material;
  const hills = new THREE.Mesh(geo, material);
  hills.receiveShadow = true;
  hills.castShadow = true;

  // Far ridges: a ring of jagged peaks.
  const ring = new THREE.CylinderGeometry(115 * scale, 115 * scale, 1, 240, 24, true);
  const rp = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const z = rp.getZ(i);
    const a = Math.atan2(z, x);
    const frac = rp.getY(i) + 0.5;
    const peak = (7 + fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 5, 21) * 24) * scale;
    rp.setY(i, -2 + (peak + 2) * frac);
  }
  ring.computeVertexNormals();
  const mcol = new Float32Array(rp.count * 3);
  ring.setAttribute('color', new THREE.BufferAttribute(mcol, 3));
  const mountains = new THREE.Mesh(ring, new THREE.MeshLambertMaterial({ side: THREE.BackSide, vertexColors: true }));
  mountains.position.set(width / 2, 0, height / 2);
  // The ridges stand outside every shadow box: casting would only redraw them in the shadow pass.
  mountains.receiveShadow = true;

  const recolor = (season: Season) => {
    const look = LOOKS[season];
    baked?.recolor(season, width, height);
    const c = new THREE.Color();
    const rock = new THREE.Color(look.mountains);
    const snow = new THREE.Color(season === 'winter' ? '#f4f7fa' : '#e8eef4');
    // Forest clothes the lower slopes, a little bluer with distance; bare rock and snow above.
    const woods = new THREE.Color(season === 'winter' ? '#c9d3dc' : season === 'autumn' ? '#7d7550' : '#5d7a5a').lerp(rock, 0.35);
    const snowLine = season === 'winter' ? 6 : season === 'summer' ? 20 : 15;
    for (let i = 0; i < rp.count; i++) {
      // Snow and tree lines are set for the small map's ridges; taller ridges keep the same look.
      const y = rp.getY(i) / scale;
      const a = Math.atan2(rp.getZ(i), rp.getX(i));
      const n = fbm(Math.cos(a) * 9 + 3, Math.sin(a) * 9 + y * 0.15, 3, 41);
      const treeLine = 6 + n * 6;
      c.copy(woods).lerp(rock, Math.min(1, Math.max(0, (y - treeLine) / 4)));
      c.multiplyScalar(0.9 + n * 0.2);
      c.lerp(snow, Math.min(0.9, Math.max(0, (y - snowLine - (n - 0.5) * 8) / 5)));
      mcol[i * 3] = c.r;
      mcol[i * 3 + 1] = c.g;
      mcol[i * 3 + 2] = c.b;
    }
    ring.attributes.color.needsUpdate = true;
  };
  freeze(hills);
  freeze(mountains);
  return { hills, mountains, recolor, hillColors: baked?.colors };
}

/** A vertical sky gradient for the scene background. */
export function skyTexture(season: Season): THREE.CanvasTexture {
  const look = LOOKS[season];
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, look.skyTop);
  g.addColorStop(0.75, look.skyHorizon);
  g.addColorStop(1, look.fog);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
