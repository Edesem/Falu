import * as THREE from 'three';
import { hash2 } from './noise';
import { withRim } from './rimLight';

/** Shared geometries and materials, so rebuilding a building allocates nothing new. */

const mats = new Map<string, THREE.Material>();
const geos = new Map<string, THREE.BufferGeometry>();
const texes = new Map<string, THREE.Texture>();
/** Materials made by mat(): plain lit surfaces that may be merged with others of a different colour (see vertexColoured). */
const bakeable = new WeakSet<THREE.Material>();
const vertexMats = new Map<string, THREE.MeshStandardMaterial>();
/** Resources that live as long as the page: disposeScene leaves them alone, so a remounted view can reuse them. */
const shared = new WeakSet<object>();

/** Marks a geometry, material or texture as shared and long-lived, and hands it back. */
export function markShared<T extends object>(r: T): T {
  shared.add(r);
  return r;
}

export const isShared = (r: object): boolean => shared.has(r);

export function mat(color: string, opts: { rough?: number; flat?: boolean; map?: string; side?: THREE.Side; vertex?: boolean; bright?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.rough ?? 0.9}|${opts.flat ? 1 : 0}|${opts.map ?? ''}|${opts.side ?? 0}|${opts.vertex ? 1 : 0}|${opts.bright ?? 1}`;
  let m = mats.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = markShared(withRim(
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts.rough ?? 0.9,
        metalness: 0,
        flatShading: opts.flat ?? false,
        map: opts.map ? texture(opts.map) : null,
        side: opts.side ?? THREE.FrontSide,
        vertexColors: opts.vertex ?? false,
      }),
    ));
    // Over 1 the surface throws back more light than its colour can say, and still goes dark at night.
    if (opts.bright) m.color.multiplyScalar(opts.bright);
    mats.set(key, m);
    if (!opts.vertex) bakeable.add(m);
  }
  return m;
}

/** Whether a material came from mat() without vertex colours, so its colour can be baked into vertex colours. */
export const isBakeable = (m: THREE.Material): m is THREE.MeshStandardMaterial => bakeable.has(m);

/**
 * The shared white material that stands in for every mat() material with the same map, roughness, side and shading,
 * with each part's own colour carried by a 'color' vertex attribute instead.
 */
export function vertexColoured(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const key = [m.map?.uuid ?? '', m.roughness, m.metalness, m.side, m.flatShading ? 1 : 0, m.transparent ? 1 : 0, m.opacity].join('|');
  let v = vertexMats.get(key);
  if (!v) {
    v = markShared(withRim(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: m.map,
        roughness: m.roughness,
        metalness: m.metalness,
        side: m.side,
        flatShading: m.flatShading,
        transparent: m.transparent,
        opacity: m.opacity,
      }),
    ));
    vertexMats.set(key, v);
  }
  return v;
}

export function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key) as T | undefined;
  if (!g) {
    g = markShared(make());
    geos.set(key, g);
  }
  return g;
}

export const box = (w: number, h: number, d: number) => geo(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt: number, rb: number, h: number, seg = 8) =>
  geo(`cyl${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));

/** Adds a shadow-casting mesh to a group. */
export function part(
  g: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rot?: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function canvasTexture(key: string, w: number, h: number, paint: Painter): THREE.Texture {
  let t = texes.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) paint(ctx, w, h);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  markShared(t);
  texes.set(key, t);
  return t;
}

/** Procedural surface textures. Colours come from the material; textures are mostly light patterns. */
export function texture(name: string): THREE.Texture {
  switch (name) {
    case 'plaster':
      return canvasTexture(name, 64, 64, (ctx, w, h) => {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 400; i++) {
          const v = 225 + Math.floor(hash2(i, 1) * 30);
          ctx.fillStyle = `rgb(${v},${v},${v - 4})`;
          ctx.fillRect(hash2(i, 2) * w, hash2(i, 3) * h, 2 + hash2(i, 4) * 4, 2 + hash2(i, 5) * 3);
        }
      });
    case 'thatch':
      // Straw running down the slope (along u), with layered courses (along v... rows across u).
      return canvasTexture(name, 128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#d8d0c0';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          const v = 150 + Math.floor(hash2(i, 7) * 105);
          ctx.strokeStyle = `rgba(${v},${v - 10},${v - 40},0.7)`;
          const x = hash2(i, 8) * w;
          const y = hash2(i, 9) * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 10 + hash2(i, 10) * 14, y + (hash2(i, 11) - 0.5) * 2);
          ctx.stroke();
        }
        for (let x = 0; x < w; x += 32) {
          ctx.fillStyle = 'rgba(60,40,20,0.35)';
          ctx.fillRect(x, 0, 3, h);
        }
      });
    case 'shingle':
      return canvasTexture(name, 128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        const cols = 8;
        const rows = 10;
        const cw = w / cols;
        const rh = h / rows;
        for (let c = 0; c < cols; c++)
          for (let r = 0; r < rows + 1; r++) {
            const y = (r + (c % 2) * 0.5) * rh;
            const v = 170 + Math.floor(hash2(c, r, 3) * 70);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(c * cw + 1, y + 1, cw - 2, rh - 2);
          }
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        for (let c = 0; c < cols; c++) ctx.fillRect(c * cw, 0, 2, h);
      });
    case 'logs':
      return canvasTexture(name, 64, 64, (ctx, w, h) => {
        const n = 6;
        for (let i = 0; i < n; i++) {
          const g = ctx.createLinearGradient(0, (i * h) / n, 0, ((i + 1) * h) / n);
          g.addColorStop(0, '#6a6a6a');
          g.addColorStop(0.35, '#ffffff');
          g.addColorStop(1, '#4a4a4a');
          ctx.fillStyle = g;
          ctx.fillRect(0, (i * h) / n, w, h / n);
        }
      });
    case 'planks':
      return canvasTexture(name, 64, 64, (ctx, w, h) => {
        const n = 8;
        for (let i = 0; i < n; i++) {
          const v = 190 + Math.floor(hash2(i, 4) * 60);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect((i * w) / n, 0, w / n, h);
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect((i * w) / n, 0, 1, h);
        }
      });
    case 'stone':
      return canvasTexture(name, 64, 32, (ctx, w, h) => {
        ctx.fillStyle = '#777';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 4; r++)
          for (let c = 0; c < 6; c++) {
            const v = 170 + Math.floor(hash2(c, r, 9) * 80);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            const off = (r % 2) * 5;
            ctx.beginPath();
            ctx.roundRect(c * 11 + off - 4, r * 8 + 1, 10, 6.5, 2.5);
            ctx.fill();
          }
      });
    case 'soft':
      // Round soft puff for smoke and snow.
      return canvasTexture(name, 64, 64, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
    case 'firelight':
      // Light thrown by a small fire: bright at its middle and gone long before the edge.
      return canvasTexture(name, 128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${((1 - i / 10) ** 2.4).toFixed(3)})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      });
    default:
      throw new Error(`Unknown texture ${name}`);
  }
}
