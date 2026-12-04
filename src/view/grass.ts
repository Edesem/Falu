import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { swayMaterial } from './crops';
import { terrainHeight } from '../sim/terrain';
import { isOpenGround } from '../sim/world';
import { hillColor, meadowColor } from './groundColor';
import { geo } from './materials';
import { fbm, hash2 } from './noise';

/** A tuft of unit height: five narrow blades fanning out, dark at the root and light at the tip. */
function tuft(): THREE.BufferGeometry {
  return geo('grassTuft', () => {
    const blades: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.BufferGeometry();
      // A tapering blade: two triangles meeting in a point.
      b.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, 0.0, 1, 0.08, -0.05, 0, 0, 0.0, 1, 0.08, 0.0, 1, 0.08], 3));
      b.setAttribute('color', new THREE.Float32BufferAttribute([0.45, 0.5, 0.4, 0.45, 0.5, 0.4, 1.15, 1.15, 1.05, 0.45, 0.5, 0.4, 1.15, 1.15, 1.05, 1.15, 1.15, 1.05], 3));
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

/**
 * Tufts of grass over the open meadow, thicker where the noise says the grass grows lush.
 * In winter only a few dry stalks poke through the snow.
 */
export function buildGrass(s: GameState, season: Season): THREE.Group {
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
  if (!spots.length) return group;
  const inst = new THREE.InstancedMesh(tuft(), swayMaterial('grass', '#ffffff', 0.35), spots.length);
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
  return group;
}
