import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import { edgesOf, inShape, shapeArea, shapeDistance, type Shape } from '../sim/fieldShape';
import type { Pt } from '../sim/geom';
import type { Building } from '../sim/map';
import { geo, markShared, mat } from './materials';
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
export type Ground = (x: number, z: number) => number;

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

/** An outline's edges as plain numbers (ax, ay, bx, by for each), for the many thousands of looks a field's mesh takes. */
function edgeList(rings: Shape): Float64Array {
  return Float64Array.from([...edgesOf(rings)].flatMap(([a, b]) => [...a, ...b]));
}

/** `shapeDistance` held to `band` either side of the edge, which is all the soil and the plants ask about. */
function edgeSigned(edges: Float64Array, x: number, y: number, band: number): number {
  let inside = false;
  let near = band * band;
  for (let i = 0; i < edges.length; i += 4) {
    const ax = edges[i];
    const ay = edges[i + 1];
    const bx = edges[i + 2];
    const by = edges[i + 3];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    if ((ax < x - band && bx < x - band) || (ax > x + band && bx > x + band) || (ay < y - band && by < y - band) || (ay > y + band && by > y + band)) continue;
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    const ex = x - ax - dx * t;
    const ey = y - ay - dy * t;
    near = Math.min(near, ex * ex + ey * ey);
  }
  const d = Math.sqrt(near);
  // On the edge counts as in the field.
  return inside || d < 1e-9 ? -d : d;
}

/** Past this far from the edge the soil's rim is at its full height. */
const RIM_BAND = 0.2;

/** A drawn field's soil but for what the season and the ground add: where its corners are, how high and how shaded. */
interface SoilLayout {
  x: Float64Array;
  z: Float64Array;
  lift: Float64Array;
  /** Per corner: how much of the dry brown, how far down the furrow, and its own brightness. */
  shade: Float64Array;
  index: number[];
}

/** `soilGeometry` for a drawn field: a lattice along its furrows cut to the outline, with the soft rim at its edges and holes only. */
function soilLayout(frame: Frame): SoilLayout {
  const { rings } = frame;
  const edges = edgeList(rings);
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
    for (let i = i0; i <= i1; i++) outside[(j - j0) * cols + i - i0] = edgeSigned(edges, i * du - frame.u, j * dv - frame.v, RIM_BAND);

  const xAt: number[] = [];
  const zAt: number[] = [];
  const lifts: number[] = [];
  const shade: number[] = [];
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
    xAt.push(x);
    zAt.push(z);
    lifts.push((0.02 + ridge * 0.035 + lump) * rim + 0.005);
    const n = fbm(wx * 1.5, wz * 1.5, 3, 17);
    shade.push(Math.min(1, Math.max(0, (n - 0.3) * 1.8)), (1 - ridge) * 0.5, 0.92 + hash2(i + i0, j + j0, 3) * 0.16);
    return (made[k] = xAt.length - 1);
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
  return { x: Float64Array.from(xAt), z: Float64Array.from(zAt), lift: Float64Array.from(lifts), shade: Float64Array.from(shade), index };
}

/** The soil laid on the ground as it is now, in the season's colours. */
function drawnSoil({ x, z, lift, shade, index }: SoilLayout, season: Season, ground: Ground): THREE.BufferGeometry {
  const { wet, dry, furrow } = soilColours(season);
  const c = new THREE.Color();
  const at = new Float32Array(x.length * 3);
  const colour = new Float32Array(x.length * 3);
  for (let i = 0; i < x.length; i++) {
    at[i * 3] = x[i];
    at[i * 3 + 1] = ground(x[i], z[i]) + lift[i];
    at[i * 3 + 2] = z[i];
    c.copy(wet).lerp(dry, shade[i * 3]);
    c.lerp(furrow, shade[i * 3 + 1]);
    c.multiplyScalar(shade[i * 3 + 2]);
    c.toArray(colour, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Where a plant stands, and the numbers that make it unlike the next. */
export interface Plant {
  x: number;
  z: number;
  /** World coordinates along and across the furrows, for patches of growth. */
  wx: number;
  wz: number;
  rand: (n: number) => number;
}

/** Ever looser ways of fitting a lattice in: a shape too narrow for the first is tried finer and nearer its edges. */
const FITS = [[1, 1], [0.5, 0.3], [0.25, 0]] as const;

/**
 * Spots for planting a drawn plot, in rows along its furrows `dv` apart and `du` apart in a row, `margin` in from the
 * edge; at most about `max`, a larger plot being planted thinner. Seeded from the shared frame (`wx`, `wz`), so what
 * stands stays put when the plot is extended or cut.
 */
export function plotSpots(b: Building, du: number, dv: number, margin: number, max: number): Plant[] {
  const frame = layoutOf(b).frame;
  const edges = edgeList(frame.rings);
  const xs = frame.rings[0].map((p) => p[0]);
  const zs = frame.rings[0].map((p) => p[1]);
  const thin = Math.max(1, Math.sqrt(shapeArea(frame.rings) / (du * dv * max)));
  const out: Plant[] = [];
  for (const [finer, inner] of FITS) {
    const [su, sv, m] = [du * thin * finer, dv * thin * finer, margin * inner];
    for (let j = Math.floor((Math.min(...zs) + frame.v) / sv); j * sv <= Math.max(...zs) + frame.v; j++)
      for (let i = Math.floor((Math.min(...xs) + frame.u) / su); i * su <= Math.max(...xs) + frame.u; i++) {
        const wx = (i + 0.5) * su;
        const wz = (j + 0.5) * sv;
        const x = wx - frame.u;
        const z = wz - frame.v;
        if (edgeSigned(edges, x, z, margin + 0.01) <= -m) out.push({ x, z, wx, wz, rand: (n) => hash2(i, j, n) });
      }
    if (out.length) break;
  }
  return out;
}

/** The ground of a drawn plot in one colour, laid and ridged as a field's soil is. */
export function plotGround(b: Building, colour: string, ground: Ground): THREE.Mesh {
  const layout = layoutOf(b);
  const soil = drawnSoil((layout.soil ??= soilLayout(layout.frame)), 'summer', ground);
  const c = new THREE.Color(colour);
  const at = soil.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, c.r, c.g, c.b);
  const mesh = new THREE.Mesh(soil, mat('#ffffff', { vertex: true }));
  mesh.receiveShadow = true;
  mesh.userData.ownGeometry = true;
  return mesh;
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

/** Every plant a drawn field can grow, row by row, and the row each is in. */
function drawnPlants(frame: Frame, spacing: number): { plants: Plant[]; rows: number[]; first: number; last: number } {
  const { rings } = frame;
  const edges = edgeList(rings);
  const xs = rings[0].map((p) => p[0]);
  const zs = rings[0].map((p) => p[1]);
  const first = Math.floor((Math.min(...zs) + frame.v) * 6);
  const last = Math.ceil((Math.max(...zs) + frame.v) * 6);
  const keep = Math.min(1, (MAX_PLANTS * 0.97 * spacing) / (shapeArea(rings) * 12));
  const plants: Plant[] = [];
  const rows: number[] = [];
  for (let r = first; r < last; r++)
    for (let i = Math.floor((Math.min(...xs) + frame.u) / spacing); i * spacing <= Math.max(...xs) + frame.u; i++)
      for (let a = 0; a < 2; a++) {
        const j = i * 2 + a;
        if (hash2(j, r, 11) >= keep) continue;
        const wx = (i + hash2(j, r, 1)) * spacing;
        const wz = (r + 0.5) / 6 + (a - 0.5) * 0.045 + (hash2(j, r, 2) - 0.5) * 0.03;
        const x = wx - frame.u;
        const z = wz - frame.v;
        if (plants.length < MAX_PLANTS && edgeSigned(edges, x, z, 0.05) < -0.04) {
          plants.push({ x, z, wx, wz, rand: (n) => hash2(j, r, n) });
          rows.push(r);
        }
      }
  return { plants, rows, first, last };
}

/**
 * What of a drawn field's look depends on its outline alone, worked out once however often it is drawn again: as it is
 * sown and as the seasons turn. Shapes are never edited in place, so a changed field has a new one.
 */
interface Layout {
  /** The pose the frame was made from: the same outline turned another way is laid out afresh. */
  pose: string;
  frame: Frame;
  soil?: SoilLayout;
  plants: Map<number, ReturnType<typeof drawnPlants>>;
  flowers?: Bloom[];
  stooks?: Stook[];
}

const layouts = new WeakMap<Shape, Layout>();

function layoutOf(b: Building): Layout {
  const pose = `${b.x},${b.y},${b.rot}`;
  let known = layouts.get(b.shape!);
  if (known?.pose !== pose) layouts.set(b.shape!, (known = { pose, frame: frameOf(b), plants: new Map() }));
  return known;
}

/** The plants as far across the field as has been sown. */
function sownPlants(layout: Layout, spacing: number, fill: number): Plant[] {
  let all = layout.plants.get(spacing);
  if (!all) layout.plants.set(spacing, (all = drawnPlants(layout.frame, spacing)));
  if (fill >= 1) return all.plants;
  const end = all.first + Math.ceil((all.last - all.first) * fill);
  const sown = all.rows.findIndex((r) => r >= end);
  return sown < 0 ? all.plants : all.plants.slice(0, sown);
}

/**
 * A field of grain: ridged soil and, by season, green shoots, tall swaying wheat with
 * poppies and cornflowers along the edges, stubble with stooks of sheaves, or snow.
 * `fill` (0..1) is how much of it has been sown so far.
 */
export function field(g: THREE.Group, b: Building, season: Season, fill: number, ground: Ground = level): void {
  const w = b.w - 0.1;
  const d = b.h - 0.1;
  const layout = b.shape ? layoutOf(b) : undefined;
  const soil = new THREE.Mesh(layout ? drawnSoil((layout.soil ??= soilLayout(layout.frame)), season, ground) : soilGeometry(b, w, d, season, ground), mat('#ffffff', { vertex: true }));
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
  const plants = layout ? sownPlants(layout, 1 / density, fill) : squarePlants(b, w, d, Math.round(w * density), fill);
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
  if (summer) flowers(g, layout ? (layout.flowers ??= drawnFlowers(layout.frame)) : squareFlowers(b, w, d), ground);
  if (season === 'autumn') stooks(g, layout ? (layout.stooks ??= drawnStooks(layout.frame)) : squareStooks(b, w, d), ground);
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

/** One stook: five sheaves leaning together under a cap, as one shape, so a field of them is one draw and no merging. */
function stookStraw(): THREE.BufferGeometry {
  return geo('stookStraw', () => {
    const sheaf = new THREE.CylinderGeometry(0.018, 0.028, 0.17, 6).translate(0, 0.085, 0);
    const lean = new THREE.Euler();
    const parts = Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2;
      lean.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
      return sheaf.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(lean).setPosition(Math.cos(a) * 0.025, 0, Math.sin(a) * 0.025));
    });
    parts.push(new THREE.ConeGeometry(0.05, 0.07, 6).translate(0, 0.19, 0));
    return mergeGeometries(parts)!;
  });
}

/** After the harvest: sheaves stood together in stooks, in loose rows. */
function stooks(g: THREE.Group, at: Stook[], ground: Ground): void {
  const tie = geo('stookTie', () => new THREE.TorusGeometry(0.026, 0.006, 4, 8).rotateX(Math.PI / 2).translate(0, 0.13, 0));
  const meshes = [new THREE.InstancedMesh(stookStraw(), mat('#d6b867', { map: 'thatch' }), at.length), new THREE.InstancedMesh(tie, mat('#9a7a3a'), at.length)];
  const m = new THREE.Matrix4();
  at.forEach(({ x, z, turn }, i) => {
    m.makeRotationY(turn).setPosition(x, ground(x, z) + 0.04, z);
    for (const inst of meshes) inst.setMatrixAt(i, m);
  });
  for (const inst of meshes) {
    inst.name = 'stooks';
    inst.castShadow = true;
    inst.receiveShadow = true;
    g.add(inst);
  }
}
