import * as THREE from 'three';
import type { SignStyle } from '../sim/progression';
import { PALETTE } from '../ui/mapPixels';
import { box, geo, markShared, mat, part } from './materials';

const WOOD = '#8a5a34';
const DARK_WOOD = '#5a3a20';
/** The menus' pixel type (digits come from their own face, see `pixelFonts.css`). */
const FONT = "600 18px 'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', monospace";

/** What makes one village's sign look different from another's: the name on it and the tier's style. */
export interface SignLook {
  name: string;
  tier: number;
}

/** One art pixel of the board in world units, and the board's height in art pixels. */
const ART = 0.2 / 24;
const ROWS = 24;

/** The art width of a board: at least the style's, and wider for a long name, so the letters are never squeezed. */
const artWidth = (name: string, wide: number) => Math.max(Math.round(wide / ART), name.length * 10 + 12);

/** Draws the board like the menus: flat colour, a notched one-pixel ink frame and hard-edged pixel lettering. */
function drawFace(c: HTMLCanvasElement, name: string, painted: boolean): void {
  const layer = document.createElement('canvas');
  layer.width = c.width;
  layer.height = c.height;
  const ctx = c.getContext('2d')!;
  const text = layer.getContext('2d')!;
  const { width: w, height: h } = c;
  const fill = (colour: string, x: number, y: number, dw: number, dh: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, dw, dh);
  };
  fill(PALETTE.ink, 0, 0, w, h);
  fill(painted ? PALETTE.parchment : PALETTE.foothill, 1, 1, w - 2, h - 2);
  fill(painted ? PALETTE.parchmentShadow : PALETTE.peakLight, 1, h - 3, w - 2, 2);
  // Notched corners.
  for (const [x, y] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) fill(PALETTE.ink, x, y, 1, 1);
  text.fillStyle = painted ? PALETTE.red : PALETTE.ink;
  text.font = FONT;
  text.textAlign = 'center';
  text.textBaseline = 'middle';
  text.fillText(name, Math.floor(w / 2), h / 2, w - 6);
  // The canvas smooths letters; keep each pixel either wholly inked or empty.
  const image = text.getImageData(0, 0, w, h);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 110 ? 255 : 0;
  text.putImageData?.(image, 0, 0);
  ctx.drawImage(layer, 0, 0);
}

const faces = new Map<string, THREE.MeshStandardMaterial>();

/** The lettered face for a name, made once, or null where there is no canvas (tests, servers). */
function faceMaterial(name: string, painted: boolean, width: number): THREE.MeshStandardMaterial | null {
  if (typeof document === 'undefined') return null;
  const key = `${width}|${painted}|${name}`;
  const known = faces.get(key);
  if (known) return known;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = ROWS;
  if (!c.getContext('2d')) return null;
  drawFace(c, name, painted);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  // The pixel font may still be on its way (accented letters come in their own file): letter the board again once it is here.
  void document.fonts?.load(FONT, name).then(() => {
    drawFace(c, name, painted);
    map.needsUpdate = true;
  });
  const material = markShared(new THREE.MeshStandardMaterial({ map: markShared(map), roughness: 0.9 }));
  faces.set(key, material);
  return material;
}

/**
 * A small wooden name board `width` wide and at most `maxHeight` high, lettered like the village sign and facing -z (the
 * street side of a house's gate). A plain dark bar where there is no canvas to letter.
 */
export function buildNameBoard(text: string, width: number, maxHeight: number): THREE.Mesh {
  const columns = Math.max(Math.ceil((width * ROWS) / maxHeight), text.length * 10 + 12);
  const height = (width * ROWS) / columns;
  const face = faceMaterial(text, false, columns);
  const board = face
    ? new THREE.Mesh(geo(`nameBoard${width},${height}`, () => new THREE.PlaneGeometry(width, height)), face)
    : new THREE.Mesh(box(width, height, 0.012), mat(DARK_WOOD));
  board.rotation.y = Math.PI;
  return board;
}

/** The village name sign in the look of the tier: a wooden board on posts, a carved sign, a painted sign with a roof, a market town's grander one. */
export function buildVillageSign(name: string, style: SignStyle): THREE.Group {
  const g = new THREE.Group();
  g.name = 'village-sign';
  const paint = style === 'painted' || style === 'market';
  const columns = artWidth(name, style === 'market' ? 0.75 : style === 'board' ? 0.5 : 0.6);
  const face = faceMaterial(name, paint, columns);
  const wide = columns * ART + 0.04;
  const high = style === 'board' ? 0.5 : 0.62;
  const boardY = high + 0.12;
  for (const side of [-1, 1]) part(g, box(0.05, high + 0.25, 0.05), mat(DARK_WOOD), side * (wide / 2 + 0.02), (high + 0.25) / 2, 0);
  part(g, box(wide, 0.22, 0.04), mat(paint ? '#f1e4c4' : WOOD, { map: face ? undefined : 'planks' }), 0, boardY, 0);
  if (face) {
    const plane = geo(`sign-face:${columns}`, () => new THREE.PlaneGeometry(columns * ART, ROWS * ART));
    // Lettered on both sides: a sign may be set down anywhere and seen from behind.
    for (const side of [1, -1]) {
      const mesh = new THREE.Mesh(plane, face);
      mesh.name = 'sign-face';
      mesh.position.set(0, boardY, side * 0.021);
      mesh.rotation.y = side === 1 ? 0 : Math.PI;
      g.add(mesh);
    }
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
