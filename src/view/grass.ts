import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { makeSwayMaterial } from './crops';
import { terrainHeight } from '../sim/terrain';
import { isOpenGround } from '../sim/world';
import { hillColor, meadowColor } from './groundColor';
import { geo, markShared } from './materials';
import { freeze } from './staticMatrix';
import { LOOKS } from './looks';
import { fbm, hash2 } from './noise';

/** A tuft of unit height: five narrow blades fanning out. The grass shader darkens the root and lights the tip. */
function tuft(): THREE.BufferGeometry {
  return geo('grassTuft', () => {
    const blades: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.BufferGeometry();
      // A tapering blade: two triangles meeting in a point.
      b.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, 0.0, 1, 0.08, -0.05, 0, 0, 0.0, 1, 0.08, 0.0, 1, 0.08], 3));
      // The blade's own height, 0 at the root and 1 at the tip, set before scaling and leaning.
      b.setAttribute('faluH', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1], 1));
      b.scale(1, 0.7 + (i % 3) * 0.15, 1);
      b.rotateZ((i - 2) * 0.22);
      b.rotateY(i * 1.3);
      blades.push(b);
    }
    const g = mergeGeometries(blades)!;
    g.computeVertexNormals();
    return g;
  });
}

/** How far the grass bends in the wind (see swayMaterial). */
export const GRASS_SWAY = 0.35;

const grassMats = new Map<Season, THREE.MeshStandardMaterial>();

/**
 * The swaying meadow-grass material for a season: each blade runs from a dark root to a bright tip (the
 * season's colours), and glows when the camera looks through it towards the sun. The glow uses the rim
 * light's shared sun uniforms, so it follows the sun and is gone at night.
 */
export function grassMaterial(season: Season): THREE.MeshStandardMaterial {
  let m = grassMats.get(season);
  if (m) return m;
  // The tuft has no vertex colours of its own; the gradient lives in the shader.
  const mat = makeSwayMaterial('#ffffff', GRASS_SWAY, false);
  const { root, tip, glow } = LOOKS[season].grass;
  const uniforms = {
    faluGrassRoot: { value: new THREE.Color(...root) },
    faluGrassTip: { value: new THREE.Color(...tip) },
    faluGrassGlow: { value: glow },
  };
  const sway = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sway.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float faluH;\nvarying float vFaluH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFaluH = faluH;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFaluH;\nuniform vec3 faluGrassRoot;\nuniform vec3 faluGrassTip;\nuniform float faluGrassGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(faluGrassRoot, faluGrassTip, vFaluH);')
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
  const swayKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `grass|${swayKey()}`;
  m = markShared(mat);
  grassMats.set(season, m);
  return m;
}

/**
 * Tufts of grass over the open meadow, thicker where the noise says the grass grows lush.
 * In winter only a few dry stalks poke through the snow.
 */
export function buildGrass(s: GameState, season: Season): THREE.Group {
  // `group.userData.applyFog(seen)`, when there is any grass, packs the tufts on explored ground for drawing.
  const group = new THREE.Group();
  group.name = 'grass';
  const winter = season === 'winter';
  const spots: [number, number, number][] = [];
  const { width, height } = s.map;
  // The grass carries on past the map's edge onto the hills, thinning out.
  const M = 8;
  for (let y = -M; y < height + M; y++)
    for (let x = -M; x < width + M; x++) {
      const out = Math.max(0, -x, x - width + 1, -y, y - height + 1);
      const lush = fbm(x * 0.3, y * 0.3, 3, 47);
      const n = Math.round((winter ? 2 : 4 + Math.max(0, lush - 0.35) * 40) * (1 - out / M));
      for (let i = 0; i < n; i++) {
        const sx = x + hash2(x * 31 + i, y, 1);
        const sy = y + hash2(x, y * 31 + i, 2);
        // Past the map's edge the hills are open; inside it, grass keeps off paths, plots, buildings, water and trees.
        const inside = sx >= 0 && sy >= 0 && sx <= width && sy <= height;
        if (inside && !isOpenGround(s, sx, sy)) continue;
        spots.push([sx, sy, hash2(x + i, y - i, 3)]);
      }
    }
  if (!spots.length) return freeze(group);
  const inst = new THREE.InstancedMesh(tuft(), grassMaterial(season), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const c = new THREE.Color();
  spots.forEach(([x, z, r], i) => {
    const h = winter ? 0.07 + r * 0.05 : 0.06 + r * 0.08 + fbm(x * 0.5, z * 0.5, 2, 48) * 0.05;
    q.setFromEuler(e.set((r - 0.5) * 0.3, r * 6.28, 0));
    m.compose(v.set(x, terrainHeight(s.map, x, z), z), q, sc.set(h * 0.9, h, h * 0.9));
    inst.setMatrixAt(i, m);
    if (winter) c.setRGB(0.62, 0.55, 0.4, THREE.SRGBColorSpace);
    else {
      const [cr, cg, cb] = x < 0 || z < 0 || x > width || z > height ? hillColor(x, z, terrainHeight(s.map, x, z), season, width, height) : meadowColor(x, z, season);
      c.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
    }
    inst.setColorAt(i, c);
  });
  inst.receiveShadow = true;
  group.add(inst);
  // Every tuft's matrix and colour as built, so the fog can pack just the explored ones into the instance buffers.
  const allMatrices = (inst.instanceMatrix.array as Float32Array).slice();
  const allColors = (inst.instanceColor!.array as Float32Array).slice();
  const total = spots.length;
  group.userData.applyFog = (seen: (x: number, z: number) => boolean) => {
    const matrices = inst.instanceMatrix.array as Float32Array;
    const colors = inst.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0; i < total; i++) {
      if (!seen(spots[i][0], spots[i][1])) continue;
      matrices.set(allMatrices.subarray(i * 16, i * 16 + 16), n * 16);
      colors.set(allColors.subarray(i * 3, i * 3 + 3), n * 3);
      n++;
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor!.needsUpdate = true;
    inst.computeBoundingSphere();
  };
  return freeze(group);
}
