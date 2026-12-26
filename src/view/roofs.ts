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
