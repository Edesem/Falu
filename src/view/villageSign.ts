import * as THREE from 'three';
import type { Path } from '../sim/map';
import type { SignStyle } from '../sim/progression';
import { box, mat, part } from './materials';

const WOOD = '#8a5a34';
const DARK_WOOD = '#5a3a20';

/** Where the sign stands: beside the street's first end, a little outside it, turned to face people walking in. */
export function signPose(path: Path): { x: number; y: number; rot: number } {
  const [a, b] = path.points;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dx = (b[0] - a[0]) / len;
  const dy = (b[1] - a[1]) / len;
  const side = path.width / 2 + 0.4;
  return { x: a[0] - dx * 0.4 - dy * side, y: a[1] - dy * 0.4 + dx * side, rot: Math.atan2(-dx, -dy) };
}

/** The village name painted on a board, or null where there is no canvas (tests, servers). */
function nameTexture(name: string, ground: string, ink: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = ink;
  ctx.font = 'bold 34px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 34, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The village name sign in the look of the tier: a wooden board on posts, a carved sign, a painted sign with a roof, a market town's grander one. */
export function buildVillageSign(name: string, style: SignStyle): THREE.Group {
  const g = new THREE.Group();
  g.name = 'village-sign';
  const wide = style === 'market' ? 0.75 : style === 'board' ? 0.5 : 0.6;
  const high = style === 'board' ? 0.5 : 0.62;
  const boardY = high + 0.12;
  const paint = style === 'painted' || style === 'market';
  for (const side of [-1, 1]) part(g, box(0.05, high + 0.25, 0.05), mat(DARK_WOOD), side * (wide / 2 + 0.02), (high + 0.25) / 2, 0);
  const faceTex = nameTexture(name, paint ? '#f1e4c4' : '#a8764a', paint ? '#7a1f1f' : '#2a170a');
  part(g, box(wide, 0.22, 0.04), mat(paint ? '#f1e4c4' : WOOD, { map: faceTex ? undefined : 'planks' }), 0, boardY, 0);
  if (faceTex) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(wide - 0.04, 0.18), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.9 }));
    face.position.set(0, boardY, 0.021);
    g.add(face);
  }
  if (style !== 'board') {
    // Carved ends and a scalloped top rail.
    for (const side of [-1, 1]) part(g, box(0.07, 0.28, 0.06), mat(DARK_WOOD), side * (wide / 2 + 0.02), boardY, 0);
    part(g, box(wide + 0.1, 0.03, 0.06), mat(DARK_WOOD), 0, boardY + 0.14, 0);
    part(g, box(wide + 0.1, 0.03, 0.06), mat(DARK_WOOD), 0, boardY - 0.14, 0);
  }
  if (paint) {
    const roof = new THREE.Group();
    roof.name = 'sign-roof';
    roof.position.y = boardY + 0.2;
    g.add(roof);
    for (const side of [-1, 1]) part(roof, box(wide + 0.2, 0.025, 0.2), mat('#7a5236', { map: 'shingle' }), 0, 0.04, side * 0.07, [side * 0.5, 0, 0]);
    part(roof, box(wide + 0.2, 0.03, 0.03), mat(DARK_WOOD), 0, 0.12, 0);
  }
  if (style === 'market') {
    // A lantern on a bracket and a painted band of the village colours.
    part(g, box(0.02, 0.02, 0.18), mat(DARK_WOOD), wide / 2 + 0.12, boardY + 0.05, 0.08);
    part(g, box(0.06, 0.08, 0.06), mat('#ffd98a', { rough: 0.4 }), wide / 2 + 0.12, boardY - 0.02, 0.16);
    part(g, box(wide, 0.03, 0.045), mat('#a63a2a'), 0, boardY - 0.1, 0);
  }
  return g;
}
