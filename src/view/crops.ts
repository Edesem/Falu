import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import type { Building } from '../sim/map';
import { geo, mat, part } from './materials';
import { fbm, hash2, noise2 } from './noise';
import { withRim } from './rimLight';

/** Seconds of wind, shared by every swaying plant; the view advances it each frame. */
export const wind = { value: 0 };

const swayMats = new Map<string, THREE.Material>();

/** Bends the vertex shader in the wind: the higher a vertex, the more it sways, neighbours together in gusts. */
function patchSway(m: THREE.Material, strength: number): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 base = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
        #else
          vec2 base = vec2(0.0);
        #endif
        float gust = sin(uWind * 1.3 + base.x * 0.9 + base.y * 0.6) * 0.6 + sin(uWind * 2.9 + base.x * 2.3 - base.y * 1.7) * 0.4;
        float bend = position.y * position.y * ${strength.toFixed(3)};
        transformed.x += gust * bend;
        transformed.z += gust * bend * 0.4;`,
      );
  };
  m.customProgramCacheKey = () => `sway${strength}`;
}

/** A new (uncached) material for plants that bend in the wind, with the sunlit rim. */
export function makeSwayMaterial(color: string, strength: number, vertexColors = true): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, vertexColors, side: THREE.DoubleSide });
  patchSway(m, strength);
  withRim(m);
  // The ambient occlusion pass draws the scene with its own material, which cannot bend in the wind.
  m.userData.noAo = true;
  return m;
}

/** A shared material for plants that bend in the wind. */
export function swayMaterial(key: string, color: string, strength: number): THREE.MeshStandardMaterial {
  let m = swayMats.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = makeSwayMaterial(color, strength);
  swayMats.set(key, m);
  return m;
}

/** The shadow-pass twin of a sway material, so shadows move with the plants. */
export function swayDepthMaterial(strength: number): THREE.MeshDepthMaterial {
  const key = `depth${strength}`;
  let m = swayMats.get(key) as THREE.MeshDepthMaterial | undefined;
  if (m) return m;
  m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patchSway(m, strength);
  swayMats.set(key, m);
  return m;
}

function paint(g: THREE.BufferGeometry, bottom: THREE.Color, top: THREE.Color, h: number): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(bottom).lerp(top, Math.min(1, Math.max(0, pos.getY(i) / h)));
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** One wheat stalk of unit height: a thin stem, an ear of grain and a couple of leaves. */
function wheatStalk(): THREE.BufferGeometry {
  return geo('wheatStalk', () => {
    const stem = new THREE.CylinderGeometry(0.012, 0.018, 0.78, 3, 1, true).translate(0, 0.39, 0);
    paint(stem, new THREE.Color('#7d8a3a'), new THREE.Color('#d8c27a'), 0.78);
    const ear = new THREE.CylinderGeometry(0.045, 0.03, 0.22, 4, 1).translate(0, 0.86, 0);
    paint(ear, new THREE.Color('#f0d68a'), new THREE.Color('#e2bf62'), 1);
    const leaf = new THREE.PlaneGeometry(0.035, 0.32).translate(0, 0.16, 0).rotateZ(0.5).translate(0.02, 0.2, 0);
    paint(leaf, new THREE.Color('#8a9442'), new THREE.Color('#c9b46a'), 0.5);
    const leaf2 = leaf.clone().rotateY(2.4);
    const merged = mergeGeometries([stem.toNonIndexed(), ear.toNonIndexed(), leaf.toNonIndexed(), leaf2.toNonIndexed()])!;
    merged.computeVertexNormals();
    return merged;
  });
}

/** A young shoot or a stubble stalk: a few narrow blades fanning out. */
function shoot(): THREE.BufferGeometry {
  return geo('cropShoot', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.PlaneGeometry(0.06, 1).translate(0, 0.5, 0).rotateZ((i - 1.5) * 0.28).rotateY(i * 1.4);
      parts.push(paint(b, new THREE.Color('#5d7d2e'), new THREE.Color('#b9d77a'), 1).toNonIndexed());
    }
    const g = mergeGeometries(parts)!;
    g.computeVertexNormals();
    return g;
  });
}

/** Ploughed soil: ridged furrows with a soft, uneven rim, coloured by noise. */
function soilGeometry(b: Building, w: number, d: number, season: Season): THREE.BufferGeometry {
  const sx = Math.round(w * 22);
  const sz = Math.round(d * 22);
  const g = new THREE.PlaneGeometry(w, d, sx, sz).rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const winter = season === 'winter';
  const wet = new THREE.Color(winter ? '#e9eff3' : '#5a3f26');
  const dry = new THREE.Color(winter ? '#f6f9fb' : '#8a6a44');
  const furrow = new THREE.Color(winter ? '#cdd8e0' : '#46301c');
  const c = new THREE.Color();
  const rows = Math.round(d * 6);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const wx = b.x + x;
    const wz = b.y + z;
    // Furrows run along x and wobble a little.
    const along = (z / d + 0.5) * rows + (noise2(wx * 0.8, wz * 0.8, b.id) - 0.5) * 0.25;
    const ridge = 0.5 + 0.5 * Math.cos(along * Math.PI * 2);
    const edge = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z));
    const rim = Math.min(1, Math.max(0, edge / 0.12 + (noise2(wx * 6, wz * 6, 7) - 0.5) * 0.8));
    const lump = (fbm(wx * 3, wz * 3, 2, b.id + 3) - 0.5) * 0.02;
    pos.setY(i, (0.02 + ridge * 0.035 + lump) * rim + 0.005);
    const n = fbm(wx * 1.5, wz * 1.5, 3, 17);
    c.copy(wet).lerp(dry, Math.min(1, Math.max(0, (n - 0.3) * 1.8)));
    c.lerp(furrow, (1 - ridge) * 0.5);
    c.multiplyScalar(0.92 + hash2(i, b.id, 3) * 0.16);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A field of grain: ridged soil and, by season, green shoots, tall swaying wheat with
 * poppies and cornflowers along the edges, stubble with stooks of sheaves, or snow.
 * `fill` (0..1) is how much of it has been sown so far.
 */
export function field(g: THREE.Group, b: Building, season: Season, fill: number): void {
  const w = b.w - 0.1;
  const d = b.h - 0.1;
  const soil = new THREE.Mesh(soilGeometry(b, w, d, season), mat('#ffffff', { vertex: true }));
  soil.receiveShadow = true;
  soil.userData.ownGeometry = true;
  g.add(soil);
  if (season === 'winter' || fill <= 0) return;
  const rows = Math.round(d * 6);
  const shown = Math.ceil(rows * fill);
  const per = Math.round(w * (season === 'summer' ? 40 : 20));
  const summer = season === 'summer';
  const spring = season === 'spring';
  const geometry = summer ? wheatStalk() : shoot();
  const strength = summer ? 0.09 : 0.05;
  const material = summer ? swayMaterial('wheat', '#ffffff', strength) : swayMaterial(spring ? 'shoot' : 'stubble', spring ? '#ffffff' : '#e8d9a0', strength);
  // Two or three plants side by side in every row, so the rows look full.
  const across = 2;
  const n = shown * per * across;
  const inst = new THREE.InstancedMesh(geometry, material, n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let k = 0;
  for (let r = 0; r < shown; r++)
    for (let i = 0; i < per; i++)
      for (let a = 0; a < across; a++) {
        const j = (r * per + i) * across + a;
        const x = -w / 2 + 0.05 + ((i + hash2(j, 1, b.id)) / per) * (w - 0.1);
        const z = -d / 2 + ((r + 0.5) / rows) * d + (a - (across - 1) / 2) * 0.045 + (hash2(j, 2, b.id) - 0.5) * 0.03;
        const wx = b.x + x;
        const wz = b.y + z;
        // Patchy growth: some parts of the field are taller and riper than others.
        const patch = fbm(wx * 0.9, wz * 0.9, 3, 23);
        const base = summer ? 0.34 : spring ? 0.09 : 0.05;
        const h = base * (0.7 + patch * 0.55 + hash2(j, 3) * 0.2);
        const lean = (noise2(wx * 1.4, wz * 1.4, 29) - 0.5) * 0.5;
        q.setFromEuler(e.set(lean * 0.6 + (hash2(j, 4) - 0.5) * 0.2, hash2(j, 5) * 6.28, lean + (hash2(j, 6) - 0.5) * 0.2));
        const thick = summer ? 0.55 + hash2(j, 7) * 0.2 : 0.035;
        m.compose(v.set(x, 0.05, z), q, sc.set(summer ? h * thick : thick, h, summer ? h * thick : thick));
        inst.setMatrixAt(k, m);
        if (summer) col.setHSL(0.11 + (patch - 0.5) * 0.04 + (hash2(j, 8) - 0.5) * 0.015, 0.55, 0.78 + (hash2(j, 9) - 0.5) * 0.2);
        else if (spring) col.setHSL(0.24 + (patch - 0.5) * 0.06, 0.45, 0.72 + hash2(j, 9) * 0.15);
        else col.setHSL(0.12, 0.35, 0.8 + hash2(j, 9) * 0.15);
        inst.setColorAt(k++, col);
      }
  inst.castShadow = true;
  inst.receiveShadow = true;
  inst.customDepthMaterial = swayDepthMaterial(strength);
  g.add(inst);

  if (summer && fill >= 1) edgeFlowers(g, b, w, d);
  if (season === 'autumn' && fill >= 1) stooks(g, b, w, d);
}

/** Red poppies and blue cornflowers among the wheat at the field's edge. */
function edgeFlowers(g: THREE.Group, b: Building, w: number, d: number): void {
  const n = 46;
  const head = geo('poppy', () => new THREE.SphereGeometry(0.018, 5, 3));
  const inst = new THREE.InstancedMesh(head, mat('#ffffff'), n);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t = hash2(i, 1, b.id);
    const side = Math.floor(hash2(i, 2, b.id) * 4);
    const inset = hash2(i, 3, b.id) * 0.12;
    const x = side < 2 ? -w / 2 + t * w : (side === 2 ? -1 : 1) * (w / 2 - inset);
    const z = side < 2 ? (side === 0 ? -1 : 1) * (d / 2 - inset) : -d / 2 + t * d;
    m.makeTranslation(x, 0.2 + hash2(i, 4) * 0.12, z);
    inst.setMatrixAt(i, m);
    inst.setColorAt(i, col.set(hash2(i, 5, b.id) < 0.65 ? '#d0301f' : '#4a6fd8'));
  }
  g.add(inst);
}

/** After the harvest: sheaves stood together in stooks, in loose rows. */
function stooks(g: THREE.Group, b: Building, w: number, d: number): void {
  const sheaf = geo('sheaf', () => new THREE.CylinderGeometry(0.018, 0.028, 0.17, 6).translate(0, 0.085, 0));
  const straw = mat('#d6b867', { map: 'thatch' });
  const tie = mat('#9a7a3a');
  const count = Math.round(w * d * 1.4);
  for (let s = 0; s < count; s++) {
    const x = -w / 2 + 0.3 + hash2(s, 1, b.id) * (w - 0.6);
    const z = -d / 2 + 0.3 + hash2(s, 2, b.id) * (d - 0.6);
    const stook = new THREE.Group();
    stook.position.set(x, 0.04, z);
    stook.rotation.y = hash2(s, 3) * 6;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const m = part(stook, sheaf, straw, Math.cos(a) * 0.025, 0, Math.sin(a) * 0.025);
      m.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
    }
    part(stook, geo('stookCap', () => new THREE.ConeGeometry(0.05, 0.07, 6)), straw, 0, 0.19, 0);
    part(stook, geo('stookTie', () => new THREE.TorusGeometry(0.026, 0.006, 4, 8)), tie, 0, 0.13, 0, [Math.PI / 2, 0, 0]);
    g.add(stook);
  }
}
