import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { box, geo, mat, part } from './materials';

export const DARK_WOOD = '#4a3220';
export const SNOW = '#f4f8fb';

/** A '#rrggbb' colour made lighter (k > 1) or darker (k < 1). */
export function tint(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * k);
  c.g = Math.min(1, c.g * k);
  c.b = Math.min(1, c.b * k);
  return '#' + c.getHexString();
}

export function roofMaterial(kind: 'thatch' | 'shingle', season: Season, shade = 1, colour?: string): THREE.Material {
  if (season === 'winter') return mat(SNOW, { map: kind, rough: 0.8 });
  // Round the shade so similar roofs share one material.
  const k = Math.round(shade * 20) / 20;
  return kind === 'thatch' ? mat(tint('#c9a463', k), { map: 'thatch' }) : mat(tint(colour ?? '#7a5236', k), { map: 'shingle' });
}

/** A steep gable roof over a wall box of half-width hw and length len, ridge along z. */
export function gableRoof(
  g: THREE.Object3D,
  hw: number,
  len: number,
  wallTop: number,
  rise: number,
  roof: THREE.Material,
  gableMat: THREE.Material,
  overhang = 0.07,
  cover = 1,
  /** How far the roof reaches past the street gable (the -z end); the other end keeps `overhang`. */
  front = overhang,
): void {
  const slope = Math.hypot(hw + overhang, rise + overhang * (rise / hw));
  const angle = Math.atan2(rise, hw);
  const L = len + overhang + front;
  const shift = (overhang - front) / 2;
  for (const side of [-1, 1]) {
    const w = slope * cover;
    const m = part(g, box(+w.toFixed(3), 0.035, +L.toFixed(3)), roof);
    // Hinge the slope at the ridge and let it fall outwards.
    const cx = side * (Math.cos(angle) * (slope - w / 2));
    const cy = wallTop + rise - Math.sin(angle) * (slope - w / 2) + 0.015;
    m.name = 'roofSlope';
    m.position.set(cx, cy, shift);
    m.rotation.z = -side * angle;
  }
  // Gable triangles (boarded, like Hungarian village gables).
  const tri = geo(`gable${hw},${rise}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-hw, 0);
    s.lineTo(hw, 0);
    s.lineTo(0, rise);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  });
  for (const end of [-1, 1]) {
    const m = part(g, tri, gableMat, 0, wallTop, end * (len / 2 + 0.002));
    m.rotation.y = end > 0 ? 0 : Math.PI;
  }
  // Ridge beam.
  part(g, box(0.04, 0.04, +(L + 0.02).toFixed(3)), mat(DARK_WOOD), 0, wallTop + rise + 0.03, shift);
}

/** How thick a hipped roof's skin is, as thick as a gable roof's slopes. */
const THICKNESS = 0.035;

type Corner = [number, number, number];

/** The roof's skin: the faces given (seen from above), made thick and closed round their open edges. */
function slab(faces: Corner[][], endwise = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const key = (c: Corner) => c.map((n) => n.toFixed(4)).join();
  const triangle = (corners: Corner[], uvs: [number, number][]) => {
    for (const i of [0, 1, 2]) {
      pos.push(...corners[i]);
      uv.push(...uvs[i]);
    }
  };
  const edges = new Map<string, [Corner, Corner]>();
  for (const given of faces) {
    let face = given.filter((c, i) => key(c) !== key(given[(i + 1) % given.length]));
    if (face.length < 3) continue;
    // Wound anticlockwise seen from above, so its top faces up.
    const area = face.reduce((sum, a, i) => sum + a[2] * face[(i + 1) % face.length][0] - a[0] * face[(i + 1) % face.length][2], 0);
    if (area < 0) face = face.reverse();
    // The thatch and shingle pictures run down the slope: u from eave to ridge, v along the eave.
    const [ys, xs, zs] = [face.map((c) => c[1]), face.map((c) => c[0]), face.map((c) => c[2])];
    const [y0, rise] = [Math.min(...ys), Math.max(...ys) - Math.min(...ys)];
    // A side slope falls along x and runs along z; a hip end the other way round.
    const sideways = !endwise && Math.max(...zs) - Math.min(...zs) > 1e-6 && face.every((c) => c[0] >= -1e-6 || Math.max(...xs) <= 1e-6);
    const at = (c: Corner): [number, number] => [(c[1] - y0) / (rise || 1), sideways ? c[2] : c[0]];
    const up = (c: Corner): Corner => [c[0], c[1] + THICKNESS, c[2]];
    for (let i = 1; i + 1 < face.length; i++) {
      const tri = [face[0], face[i], face[i + 1]];
      triangle(tri.map(up), tri.map(at));
      triangle([...tri].reverse(), [...tri].reverse().map(at));
    }
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      // An edge two faces share is walked both ways, and needs no side.
      if (!edges.delete(`${key(b)}>${key(a)}`)) edges.set(`${key(a)}>${key(b)}`, [a, b]);
    });
  }
  for (const [a, b] of edges.values()) {
    const [ua, ub]: Corner[] = [a, b].map((c) => [c[0], c[1] + THICKNESS, c[2]]);
    triangle([a, b, ub], [[0, 0], [0, 1], [0.05, 1]]);
    triangle([a, ub, ua], [[0, 0], [0.05, 1], [0.05, 0]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * A roof like `gableRoof` whose ends slope back: `hip` is the share of the roof's height that does, from 0 (a gable)
 * to 1 (hipped right down to the eaves). The end walls rise to where the slope begins.
 */
export function hippedRoof(
  g: THREE.Object3D,
  hw: number,
  len: number,
  wallTop: number,
  rise: number,
  roof: THREE.Material,
  gableMat: THREE.Material,
  overhang = 0.07,
  cover = 1,
  front = overhang,
  hip = 0,
  /** The street corners that carry their eave round, by side (see below). */
  corners: (-1 | 1)[] = [-1, 1],
): void {
  const eave = (hw + overhang) * cover;
  const top = wallTop + rise;
  const low = top - (hw + overhang) * cover * (rise / hw);
  const pitch = rise / hw;
  // Each end begins to slope at `from`, where the roof is `half` wide each side, and runs that far back to the ridge, at
  // the sides' pitch. No end slopes from below the wall's top where it stops at the wall (`past` is how far past it goes).
  const end = (past: number) => {
    const from = Math.max(top - hip * (top - low), wallTop - past * pitch);
    return { from, half: (top - from) / pitch };
  };
  const [street, yard] = [end(front), end(overhang)];
  const [z0, z1] = [-len / 2 - front, len / 2 + overhang];
  const geometry = geo(`hip${[hw, len, wallTop, rise, overhang, cover, front, hip].join()}`, () => {
    const side = (s: number): Corner[] => [
      [s * eave, low, z0],
      [s * eave, low, z1],
      [s * yard.half, yard.from, z1],
      [0, top, z1 - yard.half],
      [0, top, z0 + street.half],
      [s * street.half, street.from, z0],
    ];
    const cap = (z: number, back: number, at: { from: number; half: number }): Corner[] => [[-at.half, at.from, z], [at.half, at.from, z], [0, top, z + back]];
    return slab([side(1), side(-1), cap(z0, street.half, street), cap(z1, -yard.half, yard)]);
  });
  part(g, geometry, roof).name = 'roofSlope';
  // Where a full hip's street eave stops short of the side eaves (at the wall, say), its corners still carry round them.
  if (hip >= 1 && street.from - low > 1e-4) {
    const back = (street.from - low) / pitch;
    for (const s of corners) {
      const corner = geo(`hipReturn${[s, hw, len, wallTop, rise, overhang, cover, front]}`, () =>
        slab([[[s * eave, low, z0], [s * eave, low, z0 - back], [s * street.half, street.from, z0]]], true),
      );
      part(g, corner, roof).name = 'roofReturn';
    }
  }
  // What is left of the gable under each sloping end.
  for (const [at, { from }] of [[-1, street], [1, yard]] as const) {
    const height = +(from - wallTop).toFixed(3);
    if (height <= 0) continue;
    const half = hw * (1 - height / rise);
    const gable = geo(`hipGable${hw},${height},${half}`, () => new THREE.ShapeGeometry(trapezium(hw, half, height)));
    part(g, gable, gableMat, 0, wallTop, at * (len / 2 + 0.002)).rotation.y = at > 0 ? 0 : Math.PI;
  }
  const ridge = Math.max(0, z1 - z0 - street.half - yard.half);
  part(g, box(0.04, 0.04, +(ridge + 0.02).toFixed(3)), mat(DARK_WOOD), 0, top + 0.03, (z0 + street.half + z1 - yard.half) / 2).name = 'ridge';
}

/** A gable end cut off flat: `hw` half wide at the foot, `half` at the top, `height` tall. */
export function trapezium(hw: number, half: number, height: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(half, height);
  s.lineTo(-half, height);
  s.closePath();
  return s;
}
