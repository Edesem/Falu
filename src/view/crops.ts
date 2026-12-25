import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import { edgesOf, inShape, shapeArea, shapeDistance, type Shape } from '../sim/fieldShape';
import type { Pt } from '../sim/geom';
import type { Building } from '../sim/map';
import { geo, markShared, mat, part } from './materials';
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
  return m;
}

/** A shared material for plants that bend in the wind. */
export function swayMaterial(key: string, color: string, strength: number): THREE.MeshStandardMaterial {
  let m = swayMats.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = markShared(makeSwayMaterial(color, strength));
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
  markShared(m);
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

/** How high the ground is at a point of the field's own frame, above the field's own height. */
type Ground = (x: number, z: number) => number;

const level: Ground = () => 0;

/** The browns of ploughed land, or its snow. */
function soilColours(season: Season) {
  const winter = season === 'winter';
  return {
    wet: new THREE.Color(winter ? '#e9eff3' : '#5a3f26'),
    dry: new THREE.Color(winter ? '#f6f9fb' : '#8a6a44'),
    furrow: new THREE.Color(winter ? '#cdd8e0' : '#46301c'),
  };
}

/** Ploughed soil: ridged furrows with a soft, uneven rim, coloured by noise. */
function soilGeometry(b: Building, w: number, d: number, season: Season, ground: Ground): THREE.BufferGeometry {
  const sx = Math.round(w * 22);
  const sz = Math.round(d * 22);
  const g = new THREE.PlaneGeometry(w, d, sx, sz).rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const { wet, dry, furrow } = soilColours(season);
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
    pos.setY(i, ground(x, z) + (0.02 + ridge * 0.035 + lump) * rim + 0.005);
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

/** Spacing of the soil's points along and across the furrows of a drawn field, and the largest field drawn that finely. */
const SOIL_STEP = { u: 0.1, v: 1 / 24, fine: 300 };

/** The most plants one field grows; a larger field grows them thinner. */
const MAX_PLANTS = 24000;

/** A drawn field's outline in the model's frame, and the offset that takes a point of it to coordinates shared with the world. */
interface Frame {
  rings: Shape;
  u: number;
  v: number;
}

/**
 * The model is turned to its furrows, so its frame is only shifted from a world frame turned the same way. Seeding soil and
 * plants from that shared frame keeps them where they are when the field is extended or cut.
 */
function frameOf(b: Building): Frame {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  const u = b.x * c + b.y * s;
  const v = b.y * c - b.x * s;
  return { u, v, rings: b.shape!.map((ring) => ring.map(([x, y]) => [x * c + y * s - u, y * c - x * s - v] as Pt)) };
}

/** The nearest point of the outline. */
function onEdge(p: Pt, rings: Shape): Pt {
  let best: Pt = p;
  let near = Infinity;
  for (const [a, b] of edgesOf(rings)) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
    const q: Pt = [a[0] + dx * t, a[1] + dy * t];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < near) [best, near] = [q, d];
  }
  return best;
}

/** `soilGeometry` for a drawn field: a lattice along its furrows cut to the outline, with the soft rim at its edges and holes only. */
function drawnSoil(frame: Frame, season: Season, ground: Ground): THREE.BufferGeometry {
  const { rings } = frame;
  const xs = rings[0].map((p) => p[0]);
  const zs = rings[0].map((p) => p[1]);
  const coarse = shapeArea(rings) > SOIL_STEP.fine ? 2 : 1;
  const du = SOIL_STEP.u * coarse;
  const dv = SOIL_STEP.v * coarse;
  const i0 = Math.floor((Math.min(...xs) + frame.u) / du);
  const i1 = Math.ceil((Math.max(...xs) + frame.u) / du);
  const j0 = Math.floor((Math.min(...zs) + frame.v) / dv);
  const j1 = Math.ceil((Math.max(...zs) + frame.v) / dv);
  const cols = i1 - i0 + 1;
  const outside = new Float32Array(cols * (j1 - j0 + 1));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) outside[(j - j0) * cols + i - i0] = shapeDistance([i * du - frame.u, j * dv - frame.v], rings);

  const { wet, dry, furrow } = soilColours(season);
  const c = new THREE.Color();
  const at: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const made = new Int32Array(outside.length).fill(-1);
  const vertex = (i: number, j: number): number => {
    const k = j * cols + i;
    if (made[k] >= 0) return made[k];
    let p: Pt = [(i + i0) * du - frame.u, (j + j0) * dv - frame.v];
    let d = outside[k];
    if (d > 0) {
      p = onEdge(p, rings);
      d = 0;
    }
    const [x, z] = p;
    const wx = x + frame.u;
    const wz = z + frame.v;
    const along = wz * 6 + (noise2(wx * 0.8, wz * 0.8, 41) - 0.5) * 0.25;
    const ridge = 0.5 + 0.5 * Math.cos(along * Math.PI * 2);
    const rim = Math.min(1, Math.max(0, -d / 0.12 + (noise2(wx * 6, wz * 6, 7) - 0.5) * 0.8));
    const lump = (fbm(wx * 3, wz * 3, 2, 44) - 0.5) * 0.02;
    at.push(x, ground(x, z) + (0.02 + ridge * 0.035 + lump) * rim + 0.005, z);
    const n = fbm(wx * 1.5, wz * 1.5, 3, 17);
    c.copy(wet).lerp(dry, Math.min(1, Math.max(0, (n - 0.3) * 1.8)));
    c.lerp(furrow, (1 - ridge) * 0.5);
    c.multiplyScalar(0.92 + hash2(i + i0, j + j0, 3) * 0.16);
    colour.push(c.r, c.g, c.b);
    return (made[k] = at.length / 3 - 1);
  };
  const triangle = (...corners: [number, number][]) => {
    if (corners.every(([i, j]) => outside[j * cols + i] >= 0)) return;
    index.push(...corners.map(([i, j]) => vertex(i, j)));
  };
  for (let j = 0; j < j1 - j0; j++)
    for (let i = 0; i < i1 - i0; i++) {
      triangle([i, j], [i, j + 1], [i + 1, j]);
      triangle([i, j + 1], [i + 1, j + 1], [i + 1, j]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Where a plant stands, and the numbers that make it unlike the next. */
interface Plant {
  x: number;
  z: number;
  /** World coordinates along and across the furrows, for patches of growth. */
  wx: number;
  wz: number;
  rand: (n: number) => number;
}

/** The plants of a square field: two or three side by side in every row, so the rows look full. */
function squarePlants(b: Building, w: number, d: number, per: number, fill: number): Plant[] {
  const rows = Math.round(d * 6);
  const shown = Math.ceil(rows * fill);
  const across = 2;
  const out: Plant[] = [];
  for (let r = 0; r < shown; r++)
    for (let i = 0; i < per; i++)
      for (let a = 0; a < across; a++) {
        const j = (r * per + i) * across + a;
        const x = -w / 2 + 0.05 + ((i + hash2(j, 1, b.id)) / per) * (w - 0.1);
        const z = -d / 2 + ((r + 0.5) / rows) * d + (a - (across - 1) / 2) * 0.045 + (hash2(j, 2, b.id) - 0.5) * 0.03;
        out.push({ x, z, wx: b.x + x, wz: b.y + z, rand: (n) => hash2(j, n) });
      }
  return out;
}

/** The plants of a drawn field, in the same rows, as far across it as has been sown. */
function drawnPlants(frame: Frame, spacing: number, fill: number): Plant[] {
  const { rings } = frame;
  const xs = rings[0].map((p) => p[0]);
  const zs = rings[0].map((p) => p[1]);
  const first = Math.floor((Math.min(...zs) + frame.v) * 6);
  const last = Math.ceil((Math.max(...zs) + frame.v) * 6);
  const rows = Math.ceil((last - first) * fill);
  const keep = Math.min(1, (MAX_PLANTS * 0.97 * spacing) / (shapeArea(rings) * 12));
  const out: Plant[] = [];
  for (let r = first; r < first + rows; r++)
    for (let i = Math.floor((Math.min(...xs) + frame.u) / spacing); i * spacing <= Math.max(...xs) + frame.u; i++)
      for (let a = 0; a < 2; a++) {
        const j = i * 2 + a;
        if (hash2(j, r, 11) >= keep) continue;
        const wx = (i + hash2(j, r, 1)) * spacing;
        const wz = (r + 0.5) / 6 + (a - 0.5) * 0.045 + (hash2(j, r, 2) - 0.5) * 0.03;
        const x = wx - frame.u;
        const z = wz - frame.v;
        if (out.length < MAX_PLANTS && shapeDistance([x, z], rings) < -0.04) out.push({ x, z, wx, wz, rand: (n) => hash2(j, r, n) });
      }
  return out;
}

/**
 * A field of grain: ridged soil and, by season, green shoots, tall swaying wheat with
 * poppies and cornflowers along the edges, stubble with stooks of sheaves, or snow.
 * `fill` (0..1) is how much of it has been sown so far.
 */
export function field(g: THREE.Group, b: Building, season: Season, fill: number, ground: Ground = level): void {
  const w = b.w - 0.1;
  const d = b.h - 0.1;
  const frame = b.shape ? frameOf(b) : undefined;
  const soil = new THREE.Mesh(frame ? drawnSoil(frame, season, ground) : soilGeometry(b, w, d, season, ground), mat('#ffffff', { vertex: true }));
  soil.receiveShadow = true;
  soil.userData.ownGeometry = true;
  g.add(soil);
  if (season === 'winter' || fill <= 0) return;
  const summer = season === 'summer';
  const spring = season === 'spring';
  const geometry = summer ? wheatStalk() : shoot();
  const strength = summer ? 0.09 : 0.05;
  const material = summer ? swayMaterial('wheat', '#ffffff', strength) : swayMaterial(spring ? 'shoot' : 'stubble', spring ? '#ffffff' : '#e8d9a0', strength);
  const density = summer ? 40 : 20;
  const plants = frame ? drawnPlants(frame, 1 / density, fill) : squarePlants(b, w, d, Math.round(w * density), fill);
  const inst = new THREE.InstancedMesh(geometry, material, plants.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  plants.forEach(({ x, z, wx, wz, rand }, k) => {
    // Patchy growth: some parts of the field are taller and riper than others.
    const patch = fbm(wx * 0.9, wz * 0.9, 3, 23);
    const base = summer ? 0.34 : spring ? 0.09 : 0.05;
    const h = base * (0.7 + patch * 0.55 + rand(3) * 0.2);
    const lean = (noise2(wx * 1.4, wz * 1.4, 29) - 0.5) * 0.5;
    q.setFromEuler(e.set(lean * 0.6 + (rand(4) - 0.5) * 0.2, rand(5) * 6.28, lean + (rand(6) - 0.5) * 0.2));
    const thick = summer ? 0.55 + rand(7) * 0.2 : 0.035;
    m.compose(v.set(x, ground(x, z) + 0.05, z), q, sc.set(summer ? h * thick : thick, h, summer ? h * thick : thick));
    inst.setMatrixAt(k, m);
    if (summer) col.setHSL(0.11 + (patch - 0.5) * 0.04 + (rand(8) - 0.5) * 0.015, 0.55, 0.78 + (rand(9) - 0.5) * 0.2);
    else if (spring) col.setHSL(0.24 + (patch - 0.5) * 0.06, 0.45, 0.72 + rand(9) * 0.15);
    else col.setHSL(0.12, 0.35, 0.8 + rand(9) * 0.15);
    inst.setColorAt(k, col);
  });
  inst.castShadow = true;
  inst.receiveShadow = true;
  inst.customDepthMaterial = swayDepthMaterial(strength);
  g.add(inst);

  if (fill < 1) return;
  if (summer) flowers(g, frame ? drawnFlowers(frame) : squareFlowers(b, w, d), ground);
  if (season === 'autumn') stooks(g, frame ? drawnStooks(frame) : squareStooks(b, w, d), ground);
}

interface Bloom {
  x: number;
  z: number;
  lift: number;
  red: boolean;
}

function squareFlowers(b: Building, w: number, d: number): Bloom[] {
  return Array.from({ length: 46 }, (_, i) => {
    const t = hash2(i, 1, b.id);
    const side = Math.floor(hash2(i, 2, b.id) * 4);
    const inset = hash2(i, 3, b.id) * 0.12;
    const x = side < 2 ? -w / 2 + t * w : (side === 2 ? -1 : 1) * (w / 2 - inset);
    const z = side < 2 ? (side === 0 ? -1 : 1) * (d / 2 - inset) : -d / 2 + t * d;
    return { x, z, lift: hash2(i, 4), red: hash2(i, 5, b.id) < 0.65 };
  });
}

/** About four to a unit of edge, just inside it. */
function drawnFlowers(frame: Frame): Bloom[] {
  const out: Bloom[] = [];
  for (const [a, c] of edgesOf(frame.rings)) {
    const length = Math.hypot(c[0] - a[0], c[1] - a[1]);
    for (let k = 0; k < Math.round(length * 4); k++) {
      const t = (k + 0.5) / Math.round(length * 4);
      const x = a[0] + (c[0] - a[0]) * t;
      const z = a[1] + (c[1] - a[1]) * t;
      const key = [Math.round((x + frame.u) * 50), Math.round((z + frame.v) * 50)] as const;
      const inset = 0.02 + hash2(...key, 3) * 0.1;
      const [nx, nz] = [((c[1] - a[1]) / length) * inset, ((a[0] - c[0]) / length) * inset];
      const [px, pz] = inShape([x + nx, z + nz], frame.rings) ? [x + nx, z + nz] : [x - nx, z - nz];
      out.push({ x: px, z: pz, lift: hash2(...key, 4), red: hash2(...key, 5) < 0.65 });
    }
  }
  return out;
}

/** Red poppies and blue cornflowers among the wheat at the field's edge. */
function flowers(g: THREE.Group, blooms: Bloom[], ground: Ground): void {
  const head = geo('poppy', () => new THREE.SphereGeometry(0.018, 5, 3));
  const inst = new THREE.InstancedMesh(head, mat('#ffffff'), blooms.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  blooms.forEach(({ x, z, lift, red }, i) => {
    m.makeTranslation(x, ground(x, z) + 0.2 + lift * 0.12, z);
    inst.setMatrixAt(i, m);
    inst.setColorAt(i, col.set(red ? '#d0301f' : '#4a6fd8'));
  });
  inst.receiveShadow = true;
  g.add(inst);
}

interface Stook {
  x: number;
  z: number;
  turn: number;
}

function squareStooks(b: Building, w: number, d: number): Stook[] {
  return Array.from({ length: Math.round(w * d * 1.4) }, (_, s) => ({
    x: -w / 2 + 0.3 + hash2(s, 1, b.id) * (w - 0.6),
    z: -d / 2 + 0.3 + hash2(s, 2, b.id) * (d - 0.6),
    turn: hash2(s, 3) * 6,
  }));
}

/** One to each cell of a loose grid, away from the edge. */
function drawnStooks(frame: Frame): Stook[] {
  const cell = 0.85;
  const xs = frame.rings[0].map((p) => p[0]);
  const zs = frame.rings[0].map((p) => p[1]);
  const out: Stook[] = [];
  for (let i = Math.floor((Math.min(...xs) + frame.u) / cell); i * cell <= Math.max(...xs) + frame.u; i++)
    for (let j = Math.floor((Math.min(...zs) + frame.v) / cell); j * cell <= Math.max(...zs) + frame.v; j++) {
      const x = (i + 0.2 + hash2(i, j, 1) * 0.6) * cell - frame.u;
      const z = (j + 0.2 + hash2(i, j, 2) * 0.6) * cell - frame.v;
      if (shapeDistance([x, z], frame.rings) < -0.2) out.push({ x, z, turn: hash2(i, j, 3) * 6 });
    }
  return out;
}

/** After the harvest: sheaves stood together in stooks, in loose rows. */
function stooks(g: THREE.Group, at: Stook[], ground: Ground): void {
  const sheaf = geo('sheaf', () => new THREE.CylinderGeometry(0.018, 0.028, 0.17, 6).translate(0, 0.085, 0));
  const straw = mat('#d6b867', { map: 'thatch' });
  const tie = mat('#9a7a3a');
  for (const { x, z, turn } of at) {
    const stook = new THREE.Group();
    stook.position.set(x, ground(x, z) + 0.04, z);
    stook.rotation.y = turn;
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
