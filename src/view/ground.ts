import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { hillColor, meadowColor, mix, rgb, type RGB } from './groundColor';
import { fbm, hash2, noise2 } from './noise';

/** Pixels per map tile in the painted ground texture. */
const PX = 40;

interface NoiseCache {
  W: number;
  H: number;
  /** Domain-warped coordinates: tile borders wander instead of running straight. */
  wu: Float32Array;
  wv: Float32Array;
  /** Fine clumps of grass and soil, a few per tile. */
  clump: Float32Array;
  /** Per-pixel grain. */
  fine: Float32Array;
  /** Medium detail for ruts, rows and litter. */
  mid: Float32Array;
  crack: Uint8Array;
}
let cache: NoiseCache | null = null;
const meadowCache = new Map<string, Float32Array>();

/** Noise fields that never change for a map size, computed once. */
function noiseFor(W: number, H: number): NoiseCache {
  if (cache && cache.W === W && cache.H === H) return cache;
  const N = W * H;
  const c: NoiseCache = {
    W, H,
    wu: new Float32Array(N), wv: new Float32Array(N), clump: new Float32Array(N),
    fine: new Float32Array(N), mid: new Float32Array(N), crack: new Uint8Array(N),
  };
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const i = py * W + px;
      const u = px / PX;
      const v = py / PX;
      // Two octaves of warp: broad wobble plus a ragged fringe.
      c.wu[i] = u + (noise2(u * 1.6, v * 1.6, 3) - 0.5) * 0.42 + (noise2(u * 7, v * 7, 13) - 0.5) * 0.16;
      c.wv[i] = v + (noise2(u * 1.6, v * 1.6, 9) - 0.5) * 0.42 + (noise2(u * 7, v * 7, 19) - 0.5) * 0.16;
      c.clump[i] = fbm(u * 5, v * 5, 3, 61);
      c.mid[i] = noise2(u * 14, v * 14, 62);
      c.fine[i] = hash2(px, py, 5);
      const cr = Math.abs(noise2(u * 5, v * 5, 4) - 0.5);
      const cr2 = Math.abs(noise2(u * 11, v * 11, 14) - 0.5);
      c.crack[i] = cr < 0.02 || cr2 < 0.012 ? 1 : 0;
    }
  cache = c;
  return c;
}

/** The meadow colour of every pixel for a season (it never changes within a season). */
function meadowFor(W: number, H: number, season: Season): Float32Array {
  const key = `${W}x${H}${season}`;
  let m = meadowCache.get(key);
  if (m) return m;
  m = new Float32Array(W * H * 3);
  // Sample every 4 pixels and interpolate: the field is smooth at that scale.
  const S = 4;
  const gw = Math.ceil(W / S) + 1;
  const gh = Math.ceil(H / S) + 1;
  const grid = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      const c = meadowColor((gx * S) / PX, (gy * S) / PX, season);
      grid.set(c, (gy * gw + gx) * 3);
    }
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const gx = px / S;
      const gy = py / S;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      const o = (py * W + px) * 3;
      for (let k = 0; k < 3; k++) {
        const a = grid[(y0 * gw + x0) * 3 + k];
        const b = grid[(y0 * gw + x0 + 1) * 3 + k];
        const cc = grid[((y0 + 1) * gw + x0) * 3 + k];
        const d = grid[((y0 + 1) * gw + x0 + 1) * 3 + k];
        m[o + k] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy;
      }
    }
  meadowCache.set(key, m);
  return m;
}

export { LOOKS, type SeasonLook } from './looks';
import { LOOKS } from './looks';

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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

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
  const forest = rgb(look.forestFloor);
  const litter = rgb(winter ? '#cfd8de' : season === 'autumn' ? '#9a6a34' : '#4a5a30');
  const shore = rgb(look.shore);
  const clay = rgb(look.clay);
  const street = rgb(look.street);
  const streetDark = mix(street, [0.36, 0.3, 0.24], 0.45);
  const pebble = rgb(winter ? '#d8d6d2' : '#cfc6b4');
  const garden = rgb(look.garden);
  const soil = rgb(winter ? '#e8eef2' : '#6e5236');
  const nc = noiseFor(W, H);
  const meadow = meadowFor(W, H, season);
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
  const kindAt = (u: number, v: number, fallback: Kind): Kind => {
    const x = Math.floor(u);
    const y = Math.floor(v);
    return x >= 0 && y >= 0 && x < width && y < height ? kinds[y * width + x] : fallback;
  };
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
      // Streets and gardens wander less than meadow and forest, but none are straight squares.
      const warped = kindAt(nc.wu[i], nc.wv[i], exact);
      const soft = kindAt(u + (nc.wu[i] - u) * 0.35, v + (nc.wv[i] - v) * 0.35, exact);
      let kind: Kind = warped;
      if (exact === 'street' || exact === 'plot' || warped === 'street' || warped === 'plot') kind = soft;
      const fine = nc.fine[i];
      const clump = nc.clump[i];
      const mid = nc.mid[i];
      let c: RGB;
      if (kind === 'meadow') {
        const o = i * 3;
        c = [meadow[o], meadow[o + 1], meadow[o + 2]];
        // Clumps of taller, darker grass and lighter bare spots a few to a tile.
        const k = 1 + (clump - 0.5) * 0.3 + (mid - 0.5) * 0.08;
        c = [c[0] * k, c[1] * k, c[2] * k];
      } else if (kind === 'forest') {
        c = mix(forest, litter, clamp01((clump - 0.45) * 2.5) * 0.6);
        c = mix(c, [0.2, 0.22, 0.12], mid > 0.75 ? 0.25 : 0);
      } else if (kind === 'pond') {
        c = mix(shore, [0.35, 0.32, 0.22], clamp01((mid - 0.5) * 2) * 0.4);
      } else if (kind === 'clay') {
        c = mix(clay, [0.55, 0.38, 0.24], clamp01((clump - 0.4) * 2) * 0.5);
        if (nc.crack[i]) c = [c[0] * 0.75, c[1] * 0.73, c[2] * 0.72];
      } else if (kind === 'street') {
        // Packed earth: two wobbling wheel ruts, a grassy hump between them, pebbles and puddle stains.
        const dir = dirs[ty * width + tx];
        const across = dir === 'h' ? v - ty : u - tx;
        const along = dir === 'h' ? u : v;
        const wob = (noise2(along * 2.2, 0.5, 71) - 0.5) * 0.08;
        const a = across + wob;
        const rut = Math.exp(-((a - 0.33) ** 2) / 0.0025) + Math.exp(-((a - 0.67) ** 2) / 0.0025);
        c = mix(street, streetDark, clamp01((clump - 0.5) * 1.6) * 0.35 + rut * (winter ? 0.2 : 0.4));
        const hump = Math.exp(-((a - 0.5) ** 2) / 0.004) * clamp01((noise2(along * 3, 1, 72) - 0.35) * 2.5);
        if (!winter) c = mix(c, [meadow[i * 3], meadow[i * 3 + 1], meadow[i * 3 + 2]], hump * 0.7);
        const edge = Math.min(a, 1 - a);
        if (!winter && edge < 0.14) c = mix(c, [meadow[i * 3] * 0.95, meadow[i * 3 + 1] * 0.95, meadow[i * 3 + 2] * 0.95], clamp01((0.14 - edge) / 0.14) * (0.3 + mid * 0.6));
        if (mid > 0.82 && fine > 0.55) c = mix(c, pebble, 0.6);
        if (!winter && clump > 0.68) c = mix(c, [0.32, 0.3, 0.28], (clump - 0.68) * 2.2);
      } else {
        // Kitchen gardens: dark soil in rows with greens on the ridges.
        const r = rows[ty * width + tx];
        c = mix(garden, soil, 0.35);
        if (!winter && r) {
          const along = r === 2 ? u : v;
          const row = Math.sin((along + (mid - 0.5) * 0.05) * Math.PI * 9);
          c = row > 0.25 ? mix(soil, garden, clamp01(clump * 1.3) * (0.6 + fine * 0.4)) : mix(soil, [0.3, 0.22, 0.15], 0.3);
        } else c = mix(c, soil, clamp01(clump - 0.3));
      }
      const shade = 1 + (fine - 0.5) * (winter ? 0.04 : 0.1);
      const o = i * 4;
      d[o] = Math.min(255, c[0] * 255 * shade);
      d[o + 1] = Math.min(255, c[1] * 255 * shade);
      d[o + 2] = Math.min(255, c[2] * 255 * shade);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Blades of grass, clover and wildflowers on the meadow, denser where the clumps are.
  let seed = 1;
  // As many light blades as dark ones, so the meadow keeps the same average colour as the hills.
  const blades = winter ? [] : ['rgba(46,78,24,0.3)', 'rgba(190,205,120,0.3)', 'rgba(170,190,95,0.28)', 'rgba(40,66,20,0.28)'];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = tileKind(s, x, y);
      if (k !== 'meadow' && k !== 'forest') continue;
      const n = k === 'meadow' ? 70 : 25;
      for (let j = 0; j < n; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        const pick = hash2(x, y, seed++);
        if (blades.length) {
          ctx.strokeStyle = blades[Math.floor(pick * blades.length)];
          ctx.lineWidth = 0.8;
          const lean = (noise2(fx * 0.02, fy * 0.02, 81) - 0.5) * 3;
          const len = 2 + pick * 3;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + lean, fy - len);
          ctx.stroke();
        }
      }
      if (k !== 'meadow' || !look.flowers.length) continue;
      // Flowers grow in drifts, not evenly.
      const drift = fbm(x * 0.35, y * 0.35, 2, 91);
      const count = Math.floor(Math.max(0, drift - 0.42) * 30);
      for (let j = 0; j < count; j++) {
        const fx = (x + hash2(x, y, seed++)) * PX;
        const fy = (y + hash2(x, y, seed++)) * PX;
        ctx.fillStyle = look.flowers[Math.floor(hash2(x, y, seed++) * look.flowers.length)];
        ctx.beginPath();
        ctx.arc(fx, fy, 0.7 + hash2(x, y, seed++) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

  // Dappled shade under the forest canopy.
  ctx.fillStyle = winter ? 'rgba(120,140,160,0.10)' : 'rgba(20,35,10,0.16)';
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (tileKind(s, x, y) === 'forest')
        for (let j = 0; j < 3; j++) {
          ctx.beginPath();
          ctx.arc((x + hash2(x, y, 300 + j)) * PX, (y + hash2(y, x, 300 + j)) * PX, PX * (0.25 + hash2(x, y, 310 + j) * 0.3), 0, Math.PI * 2);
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

/** Value noise that repeats every `period` units, for seamless tiling textures. */
function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const sm = (t: number) => t * t * (3 - 2 * t);
  const fx = sm(x - xi);
  const fy = sm(y - yi);
  const h = (a: number, b: number) => hash2(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * A tiling grey grain of grass blades and soil specks, like the painted map's detail, so the
 * hills just past the edge have the same texture as the meadow inside. Returns its mean in linear light.
 */
function grainTexture(): { texture: THREE.CanvasTexture; mean: number } {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  let mean = 1;
  if (ctx) {
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const n = (tileNoise((x / S) * 8, (y / S) * 8, 8, 5) + tileNoise((x / S) * 16, (y / S) * 16, 16, 6)) / 2;
        const v = 205 + (n - 0.5) * 50 + (hash2(x, y, 9) - 0.5) * 24;
        const o = (y * S + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 260; i++) {
      const x = hash2(i, 1, 12) * S;
      const y = hash2(i, 2, 12) * S;
      ctx.strokeStyle = i % 2 ? 'rgba(150,150,150,0.5)' : 'rgba(250,250,250,0.5)';
      // Keep blades off the border so the tile has no seam.
      if (x < 4 || y < 8 || x > S - 4) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (hash2(i, 3, 12) - 0.5) * 3, y - 2 - hash2(i, 4, 12) * 3);
      ctx.stroke();
    }
    const data = ctx.getImageData(0, 0, S, S).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += new THREE.Color().setRGB(data[i] / 255, 0, 0, THREE.SRGBColorSpace).r;
    mean = sum / (S * S);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return { texture, mean: mean || 1 };
}

/** The hills ringing the village and the far Carpathian ridges. */
export function buildSurroundings(width: number, height: number): {
  hills: THREE.Mesh;
  mountains: THREE.Mesh;
  recolor: (season: Season) => void;
} {
  const pad = 60;
  const geo = new THREE.PlaneGeometry(width + pad * 2, height + pad * 2, 300, 280);
  geo.rotateX(-Math.PI / 2);
  geo.translate(width / 2, 0, height / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, outerHeight(pos.getX(i), pos.getZ(i), width, height));
    // World-space UVs: the grain texture repeats every two units.
    uv.setXY(i, pos.getX(i) / 2, pos.getZ(i) / 2);
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const detail = grainTexture();
  const hills = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detail.texture }));
  hills.receiveShadow = true;

  // Far ridges: a ring of jagged peaks.
  const ring = new THREE.CylinderGeometry(115, 115, 1, 240, 24, true);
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
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const [r, g, b] = hillColor(pos.getX(i), pos.getZ(i), pos.getY(i), season, width, height);
      // Divide out the grain's average so the hills keep the meadow's colour on average.
      c.setRGB(r, g, b, THREE.SRGBColorSpace).multiplyScalar(1 / detail.mean);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.attributes.color.needsUpdate = true;
    const rock = new THREE.Color(look.mountains);
    const snow = new THREE.Color(season === 'winter' ? '#f4f7fa' : '#e8eef4');
    // Forest clothes the lower slopes, a little bluer with distance; bare rock and snow above.
    const woods = new THREE.Color(season === 'winter' ? '#c9d3dc' : season === 'autumn' ? '#7d7550' : '#5d7a5a').lerp(rock, 0.35);
    const snowLine = season === 'winter' ? 10 : season === 'summer' ? 36 : 28;
    for (let i = 0; i < rp.count; i++) {
      const y = rp.getY(i);
      const a = Math.atan2(rp.getZ(i), rp.getX(i));
      const n = fbm(Math.cos(a) * 9 + 3, Math.sin(a) * 9 + y * 0.15, 3, 41);
      const treeLine = 12 + n * 10;
      c.copy(woods).lerp(rock, Math.min(1, Math.max(0, (y - treeLine) / 6)));
      c.multiplyScalar(0.9 + n * 0.2);
      c.lerp(snow, Math.min(0.9, Math.max(0, (y - snowLine - (n - 0.5) * 8) / 5)));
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
