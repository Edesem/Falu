import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { fbm, hash2, noise2 } from './noise';

/** Pixels per map tile in the painted ground texture. */
const PX = 24;

interface NoiseCache {
  W: number;
  H: number;
  wu: Float32Array;
  wv: Float32Array;
  n: Float32Array;
  fine: Float32Array;
  crack: Uint8Array;
}
let cache: NoiseCache | null = null;

/** Noise fields that never change for a map size, computed once. */
function noiseFor(W: number, H: number): NoiseCache {
  if (cache && cache.W === W && cache.H === H) return cache;
  const N = W * H;
  const c: NoiseCache = { W, H, wu: new Float32Array(N), wv: new Float32Array(N), n: new Float32Array(N), fine: new Float32Array(N), crack: new Uint8Array(N) };
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const u = px / PX;
      const v = py / PX;
      c.wu[i] = u + (noise2(u * 2.3, v * 2.3, 3) - 0.5) * 0.32;
      c.wv[i] = v + (noise2(u * 2.3, v * 2.3, 9) - 0.5) * 0.32;
      c.n[i] = fbm(u * 1.7, v * 1.7, 4, 1);
      c.fine[i] = hash2(px, py, 5);
      c.crack[i] = Math.abs(noise2(u * 6, v * 6, 4) - 0.5) < 0.025 ? 1 : 0;
    }
  cache = c;
  return c;
}

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const c = new THREE.Color(h);
  return [c.r * 255, c.g * 255, c.b * 255].map((v) => Math.round(v)) as RGB;
};

export interface SeasonLook {
  meadow: string;
  meadowDark: string;
  forestFloor: string;
  clay: string;
  street: string;
  garden: string;
  shore: string;
  skyTop: string;
  skyHorizon: string;
  fog: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  hills: string;
  mountains: string;
  flowers: string[];
}

export const LOOKS: Record<Season, SeasonLook> = {
  spring: {
    meadow: '#93b066', meadowDark: '#76974f', forestFloor: '#5a7040', clay: '#b88a57', street: '#b09878',
    garden: '#83a058', shore: '#7d8a55', skyTop: '#5d9bd6', skyHorizon: '#d9ecf5', fog: '#cfe2ea',
    sun: '#fff3dc', sunIntensity: 2.6, hemiSky: '#cfe6ff', hemiGround: '#5d6b3a', hemiIntensity: 1.1,
    hills: '#7c9c55', mountains: '#7d93a6', flowers: ['#ffffff', '#f5e15a', '#c99be0', '#ffd3e6'],
  },
  summer: {
    meadow: '#a0ad5c', meadowDark: '#829248', forestFloor: '#56663a', clay: '#c19256', street: '#b89d78',
    garden: '#8a9a50', shore: '#83864f', skyTop: '#3f88d4', skyHorizon: '#e6f0ef', fog: '#dbe6e2',
    sun: '#fff0cf', sunIntensity: 3.0, hemiSky: '#d6ebff', hemiGround: '#6b6a3a', hemiIntensity: 1.1,
    hills: '#879a4e', mountains: '#8396a8', flowers: ['#f5e15a', '#ffffff', '#e0573f', '#f0a640'],
  },
  autumn: {
    meadow: '#a6a862', meadowDark: '#8c9050', forestFloor: '#7a5e38', clay: '#b4834f', street: '#a89070',
    garden: '#93904e', shore: '#7c7448', skyTop: '#7c9cc0', skyHorizon: '#f0dfc4', fog: '#e3d6c2',
    sun: '#ffd9a8', sunIntensity: 2.4, hemiSky: '#e8dccb', hemiGround: '#6b5530', hemiIntensity: 1.0,
    hills: '#97894a', mountains: '#8c8f9c', flowers: ['#e8b04a', '#c4602e', '#f2e2b0'],
  },
  winter: {
    meadow: '#eef3f6', meadowDark: '#d4dfe7', forestFloor: '#dfe6ea', clay: '#e7e2dc', street: '#b8b0a6',
    garden: '#e6ecf0', shore: '#d9e2e8', skyTop: '#8ea9c2', skyHorizon: '#e9eef2', fog: '#e2e8ed',
    sun: '#e8f0ff', sunIntensity: 2.0, hemiSky: '#e4eeff', hemiGround: '#9aa6b0', hemiIntensity: 1.3,
    hills: '#e9eef2', mountains: '#b4c2cf', flowers: [],
  },
};

type Kind = 'meadow' | 'forest' | 'pond' | 'clay' | 'street' | 'plot';

function tileKind(s: GameState, x: number, y: number): Kind | undefined {
  if (x < 0 || y < 0 || x >= s.map.width || y >= s.map.height) return undefined;
  const t = s.map.tiles[y * s.map.width + x];
  if (t.street) return 'street';
  if (t.plotId !== undefined) return 'plot';
  return t.terrain;
}

/** A key that changes whenever the painted ground would look different. */
export function groundSignature(s: GameState, season: Season): string {
  let k = season;
  for (const t of s.map.tiles) k += t.street ? 's' : t.plotId !== undefined ? 'p' : '.';
  return k;
}

/** Paints the whole map (terrain, streets, gardens) into a canvas used as the ground texture. */
export function paintGround(canvas: HTMLCanvasElement, s: GameState, season: Season): void {
  const { width, height } = s.map;
  const W = width * PX;
  const H = height * PX;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const look = LOOKS[season];
  const winter = season === 'winter';
  const col: Record<Kind, RGB> = {
    meadow: hex(look.meadow),
    forest: hex(look.forestFloor),
    pond: hex(look.shore),
    clay: hex(look.clay),
    street: hex(look.street),
    plot: hex(look.garden),
  };
  const dark = hex(look.meadowDark);
  const nc = noiseFor(W, H);
  // Per tile: which way garden rows run (0 none, 1 along x, 2 along y).
  const rows = new Uint8Array(width * height);
  for (const p of s.plots) {
    const alongY = p.tiles.length > 1 && p.tiles[1][1] !== p.tiles[0][1];
    for (const [tx, ty] of p.tiles.slice(1)) rows[ty * width + tx] = alongY ? 2 : 1;
  }
  const kinds: Kind[] = [];
  const dirs: ('h' | 'v')[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      kinds.push(tileKind(s, x, y)!);
      dirs.push(streetDir(s, x, y));
    }
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const u = px / PX;
      const v = py / PX;
      const tx = Math.floor(u);
      const ty = Math.floor(v);
      const exact = kinds[ty * width + tx];
      const wx = Math.floor(nc.wu[i]);
      const wy = Math.floor(nc.wv[i]);
      let kind = wx >= 0 && wy >= 0 && wx < width && wy < height ? kinds[wy * width + wx] : exact;
      // Streets and gardens keep crisp, straight edges.
      if (exact === 'street' || exact === 'plot' || kind === 'street' || kind === 'plot') kind = exact;
      let [r, g, b] = col[kind];
      const n = nc.n[i];
      if (kind === 'meadow' || kind === 'forest') {
        const t = Math.min(1, Math.max(0, (n - 0.35) * 1.6)) * 0.7;
        r += (dark[0] - r) * t;
        g += (dark[1] - g) * t;
        b += (dark[2] - b) * t;
      } else if (kind === 'street') {
        // Two wheel ruts along the street.
        const across = dirs[ty * width + tx] === 'h' ? v % 1 : u % 1;
        const rut = Math.exp(-((across - 0.32) ** 2) / 0.003) + Math.exp(-((across - 0.68) ** 2) / 0.003);
        const k = 1 - rut * (winter ? 0.12 : 0.16);
        r *= k;
        g *= k;
        b *= k;
      } else if (kind === 'plot' && !winter && rows[ty * width + tx]) {
        const along = rows[ty * width + tx] === 2 ? u : v;
        const k = Math.sin(along * Math.PI * 7) > 0.2 ? 0.88 : 1.04;
        r *= k;
        g *= k;
        b *= k * 0.95;
      } else if (kind === 'clay' && nc.crack[i]) {
        r *= 0.82;
        g *= 0.82;
        b *= 0.82;
      }
      const shade = 0.9 + n * 0.16 + (nc.fine[i] - 0.5) * (winter ? 0.04 : 0.1);
      const o = i * 4;
      d[o] = Math.min(255, r * shade);
      d[o + 1] = Math.min(255, g * shade);
      d[o + 2] = Math.min(255, b * shade);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Wildflowers and darker grass tufts on the meadow.
  let seed = 1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = tileKind(s, x, y);
      if (k !== 'meadow') continue;
      for (let j = 0; j < 4; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        if (look.flowers.length && hash2(x, y, seed++) < 0.4) {
          ctx.fillStyle = look.flowers[Math.floor(hash2(x, y, seed++) * look.flowers.length)];
          ctx.beginPath();
          ctx.arc(fx, fy, 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (!winter) {
          ctx.strokeStyle = 'rgba(40,70,20,0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx - 1, fy - 3);
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + 1.5, fy - 3);
          ctx.stroke();
        }
      }
    }

  // Soft shadow of the forest canopy on the forest floor.
  ctx.fillStyle = winter ? 'rgba(120,140,160,0.12)' : 'rgba(20,35,10,0.18)';
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (tileKind(s, x, y) === 'forest') {
        ctx.beginPath();
        ctx.arc((x + 0.5) * PX, (y + 0.55) * PX, PX * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
}

function streetDir(s: GameState, x: number, y: number): 'h' | 'v' {
  const h = tileKind(s, x - 1, y) === 'street' || tileKind(s, x + 1, y) === 'street';
  return h ? 'h' : 'v';
}

/** Height of the land around the playable map: flat inside, rolling hills outside. */
export function outerHeight(x: number, z: number, width: number, height: number): number {
  const dx = Math.max(0, -x, x - width);
  const dz = Math.max(0, -z, z - height);
  const dist = Math.hypot(dx, dz);
  if (dist <= 0) return -0.02;
  const ramp = Math.min(1, dist / 14);
  const hills = fbm(x * 0.05, z * 0.05, 4, 11);
  return ramp * ramp * (1 + hills * 7) + dist * 0.06 - 0.02;
}

/** The hills ringing the village and the far Carpathian ridges. */
export function buildSurroundings(width: number, height: number): {
  hills: THREE.Mesh;
  mountains: THREE.Mesh;
  recolor: (season: Season) => void;
} {
  const pad = 60;
  const geo = new THREE.PlaneGeometry(width + pad * 2, height + pad * 2, 220, 200);
  geo.rotateX(-Math.PI / 2);
  geo.translate(width / 2, 0, height / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, outerHeight(pos.getX(i), pos.getZ(i), width, height));
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const hills = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  hills.receiveShadow = true;

  // Far ridges: a ring of jagged peaks.
  const ring = new THREE.CylinderGeometry(115, 115, 1, 160, 6, true);
  const rp = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const z = rp.getZ(i);
    const a = Math.atan2(z, x);
    const frac = rp.getY(i) + 0.5;
    const peak = 14 + fbm(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 5, 21) * 40;
    rp.setY(i, -2 + (peak + 2) * frac);
  }
  ring.computeVertexNormals();
  const mcol = new Float32Array(rp.count * 3);
  ring.setAttribute('color', new THREE.BufferAttribute(mcol, 3));
  const mountains = new THREE.Mesh(ring, new THREE.MeshLambertMaterial({ side: THREE.BackSide, vertexColors: true }));
  mountains.position.set(width / 2, 0, height / 2);

  const recolor = (season: Season) => {
    const look = LOOKS[season];
    const winter = season === 'winter';
    const meadow = new THREE.Color(look.meadow).lerp(new THREE.Color(look.meadowDark), 0.45);
    const base = new THREE.Color(look.hills).lerp(meadow, 0.4);
    const forest = new THREE.Color(winter ? '#d8e0e6' : '#4a6534');
    // Strip fields on the hillsides, in the colours of the season.
    const strips = winter
      ? ['#eef2f5', '#e6ecf0']
      : season === 'summer'
        ? ['#c9b35a', '#9aa851', '#b59a52', '#7f9a4a']
        : season === 'autumn'
          ? ['#8a6a42', '#a38f4e', '#7a6a3e', '#9a8a50']
          : ['#7d6248', '#92b060', '#7fa257', '#a7b86a'];
    const strip = new THREE.Color();
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const inside = x >= -1 && x <= width + 1 && z >= -1 && z <= height + 1;
      c.copy(base).lerp(meadow, inside ? 1 : Math.max(0, 1 - y / 1.2));
      const f = fbm(x * 0.08, z * 0.08, 3, 4);
      const wooded = !inside && y > 0.6 && (f > 0.55 || x < 0);
      if (wooded) c.lerp(forest, 0.55);
      else if (!inside && y > 0.8 && fbm(x * 0.05, z * 0.05, 2, 31) > 0.45) {
        // Rotated bands a few units wide, each its own crop.
        const a = Math.floor(x * 0.05) + Math.floor(z * 0.05) * 7;
        const u = x * Math.cos(a) + z * Math.sin(a);
        const band = Math.floor(u / 2.2);
        strip.set(strips[Math.floor(hash2(band, a, 2) * strips.length)]);
        c.lerp(strip, 0.75);
      }
      c.multiplyScalar((inside ? 0.9 : 0.8) + fbm(x * 0.3, z * 0.3, 2, 8) * 0.14);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.attributes.color.needsUpdate = true;
    const rock = new THREE.Color(look.mountains);
    const snow = new THREE.Color(season === 'winter' ? '#f4f7fa' : '#e8eef4');
    const snowLine = season === 'winter' ? 10 : season === 'summer' ? 36 : 28;
    for (let i = 0; i < rp.count; i++) {
      const y = rp.getY(i);
      c.copy(rock).lerp(snow, Math.min(0.9, Math.max(0, (y - snowLine) / 5)));
      mcol[i * 3] = c.r;
      mcol[i * 3 + 1] = c.g;
      mcol[i * 3 + 2] = c.b;
    }
    ring.attributes.color.needsUpdate = true;
  };
  return { hills, mountains, recolor };
}

/** A vertical sky gradient for the scene background. */
export function skyTexture(season: Season): THREE.CanvasTexture {
  const look = LOOKS[season];
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, look.skyTop);
  g.addColorStop(0.75, look.skyHorizon);
  g.addColorStop(1, look.fog);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
