// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import type { GameMap } from '../sim/map';
import { buildHillGeometry, hillTolerance } from './hillMesh';
import { buildSurroundings, hillHeight } from './ground';
import { hillColor } from './groundColor';

// jsdom has no 2D canvas: the grain texture falls back to a plain one.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

const PAD = 60;
/** The 8 first seeds' maps; the hilliest of them is the worst case for the mesh. */
const maps = Array.from({ length: 8 }, (_, i) => createInitialState(i + 1).map);
const hilliest = maps.reduce((best, m) => {
  const relief = (map: GameMap) => Math.max(...map.heights!) - Math.min(...map.heights!);
  return relief(m) > relief(best) ? m : best;
});
const mapRect = (m: GameMap) => ({ minX: 0, minZ: 0, maxX: m.width, maxZ: m.height });
const boundsOf = (m: GameMap) => ({ minX: -PAD, minZ: -PAD, maxX: m.width + PAD, maxZ: m.height + PAD });
const build = (m: GameMap, tolerance?: (d: number) => number) =>
  buildHillGeometry((x, z) => hillHeight(m, x, z), boundsOf(m), mapRect(m), { tolerance }).geometry;
const distToMap = (m: GameMap, x: number, z: number) => Math.hypot(Math.max(0, -x, x - m.width), Math.max(0, -z, z - m.height));

/** Height of a mesh at (x, z), or null where no triangle covers it. Bins the triangles into 1-unit cells. */
function surface(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const idx = geo.index!.array;
  const bins = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 1000) * 4000 + (cz + 1000);
  for (let t = 0; t < idx.length; t += 3) {
    const xs = [0, 1, 2].map((k) => p.getX(idx[t + k]));
    const zs = [0, 1, 2].map((k) => p.getZ(idx[t + k]));
    for (let cx = Math.floor(Math.min(...xs)); cx <= Math.floor(Math.max(...xs)); cx++)
      for (let cz = Math.floor(Math.min(...zs)); cz <= Math.floor(Math.max(...zs)); cz++) {
        const k = key(cx, cz);
        (bins.get(k) ?? bins.set(k, []).get(k)!).push(t);
      }
  }
  return (x: number, z: number): number | null => {
    for (const t of bins.get(key(Math.floor(x), Math.floor(z))) ?? []) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      const d = (p.getZ(b) - p.getZ(c)) * (p.getX(a) - p.getX(c)) + (p.getX(c) - p.getX(b)) * (p.getZ(a) - p.getZ(c));
      const l1 = ((p.getZ(b) - p.getZ(c)) * (x - p.getX(c)) + (p.getX(c) - p.getX(b)) * (z - p.getZ(c))) / d;
      const l2 = ((p.getZ(c) - p.getZ(a)) * (x - p.getX(c)) + (p.getX(a) - p.getX(c)) * (z - p.getZ(c))) / d;
      const l3 = 1 - l1 - l2;
      const e = -1e-9;
      if (l1 >= e && l2 >= e && l3 >= e) return l1 * p.getY(a) + l2 * p.getY(b) + l3 * p.getY(c);
    }
    return null;
  };
}

describe('the hills mesh', () => {
  it('uses at most a third of the triangles the old uniform grid did', () => {
    for (const m of [maps[0], hilliest]) {
      const tris = build(m).index!.count / 3;
      expect(tris).toBeLessThanOrEqual(168000 / 3);
      expect(tris).toBeGreaterThan(1000);
    }
  });

  it('covers the whole bounds and faces up', () => {
    const m = hilliest;
    const geo = build(m);
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.x).toBeCloseTo(-PAD);
    expect(geo.boundingBox!.max.x).toBeCloseTo(m.width + PAD);
    expect(geo.boundingBox!.min.z).toBeCloseTo(-PAD);
    expect(geo.boundingBox!.max.z).toBeCloseTo(m.height + PAD);
    const n = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const p = geo.attributes.position as THREE.BufferAttribute;
    expect(uv.getX(5)).toBeCloseTo(p.getX(5) / 2);
    expect(uv.getY(5)).toBeCloseTo(p.getZ(5) / 2);
  });

  it('stays within the tolerance of the land, band by band, beyond what the full lattice already misses', () => {
    for (const m of [maps[0], hilliest]) {
      const coarse = surface(build(m));
      const full = surface(build(m, () => 0));
      const bands = [1, 4, 14, Infinity];
      const worstCoarse = bands.map(() => 0);
      const worstFull = bands.map(() => 0);
      for (let x = -PAD + 0.1; x < m.width + PAD; x += 0.25)
        for (let z = -PAD + 0.1; z < m.height + PAD; z += 0.25) {
          const d = distToMap(m, x, z);
          if (d <= 0) continue;
          const band = bands.findIndex((b) => d < b);
          const truth = hillHeight(m, x, z);
          const c = coarse(x, z);
          const f = full(x, z);
          expect(c).not.toBeNull();
          worstCoarse[band] = Math.max(worstCoarse[band], Math.abs(c! - truth));
          worstFull[band] = Math.max(worstFull[band], Math.abs(f! - truth));
        }
      bands.forEach((outer, b) => {
        // The farthest a point in the band can be is the band's outer edge (use the sampled maximum for the open band).
        const reach = Number.isFinite(outer) ? outer : 120;
        expect(worstCoarse[b]).toBeLessThanOrEqual(worstFull[b] + hillTolerance(reach) + 1e-6);
      });
    }
  }, 60000);

  it('leaves no cracks: each edge is shared by two triangles unless it lies on the bounds or the hole border', () => {
    for (const m of [maps[0], hilliest]) {
      const geo = build(m);
      const p = geo.attributes.position as THREE.BufferAttribute;
      const idx = geo.index!.array;
      const counts = new Map<number, number>();
      const N = p.count;
      for (let t = 0; t < idx.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const a = idx[t + k];
          const b = idx[t + ((k + 1) % 3)];
          const key = Math.min(a, b) * N + Math.max(a, b);
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      let open = 0;
      for (const [key, n] of counts) {
        expect(n).toBeLessThanOrEqual(2);
        if (n === 2) continue;
        open++;
        const a = Math.floor(key / N);
        const b = key % N;
        const [ax, az, bx, bz] = [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b)];
        const onBounds =
          (ax === bx && Math.abs(Math.abs(ax - (m.width / 2)) - (m.width / 2 + PAD)) < 1e-4) ||
          (az === bz && Math.abs(Math.abs(az - (m.height / 2)) - (m.height / 2 + PAD)) < 1e-4);
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        const onHole = mx >= 1 - 1e-4 && mx <= m.width - 1 + 1e-4 && mz >= 1 - 1e-4 && mz <= m.height - 1 + 1e-4;
        expect(onBounds || onHole).toBe(true);
      }
      expect(open).toBeGreaterThan(0);
    }
  });

  it('lies under the playable ground inside the map, as far as the full lattice itself does', () => {
    // Pads and the map's edge step the land faster than any lattice follows, so the full lattice pokes through
    // by a little in places (as the old grid did). The coarse mesh may add at most the tolerance to that.
    for (const m of [maps[0], hilliest]) {
      const coarse = surface(build(m));
      const full = surface(build(m, () => 0));
      let worstCoarse = -Infinity;
      let worstFull = -Infinity;
      let below = 0;
      let found = 0;
      for (let x = 0.1; x < m.width; x += 0.37)
        for (let z = 0.1; z < m.height; z += 0.37) {
          const c = coarse(x, z);
          if (c === null) continue;
          found++;
          const ground = terrainHeight(m, x, z);
          worstCoarse = Math.max(worstCoarse, c - ground);
          worstFull = Math.max(worstFull, full(x, z)! - ground);
          if (c < ground) below++;
        }
      expect(found).toBeGreaterThan(100);
      expect(worstCoarse).toBeLessThanOrEqual(worstFull + hillTolerance(0) + 1e-6);
      expect(below / found).toBeGreaterThan(0.95);
    }
  });
});

describe('the hills colour map', () => {
  const m = maps[0];
  const { hills, recolor } = buildSurroundings(m);
  const info = hills.userData.colorMap as {
    texture: THREE.DataTexture;
    origin: [number, number];
    size: [number, number];
  };

  it('holds hillColor at the texel centres, per season', () => {
    const { width: tw, height: th, data } = info.texture.image as { width: number; height: number; data: Uint8Array };
    let first: number[] = [];
    for (const season of ['summer', 'winter'] as const) {
      recolor(season);
      for (const [fx, fz] of [[3, 5], [150, 20], [310, 290], [40, 120]]) {
        const ix = Math.min(tw - 1, fx);
        const iz = Math.min(th - 1, fz);
        const x = info.origin[0] + ((ix + 0.5) / tw) * info.size[0];
        const z = info.origin[1] + ((iz + 0.5) / th) * info.size[1];
        const [r, g, b] = hillColor(x, z, hillHeight(m, x, z), season, m.width, m.height);
        const o = (iz * tw + ix) * 4;
        expect(Math.abs(data[o] - r * 255)).toBeLessThanOrEqual(1);
        expect(Math.abs(data[o + 1] - g * 255)).toBeLessThanOrEqual(1);
        expect(Math.abs(data[o + 2] - b * 255)).toBeLessThanOrEqual(1);
        expect(data[o + 3]).toBe(255);
      }
      if (!first.length) first = Array.from(data.slice(0, 4000));
      else expect(Array.from(data.slice(0, 4000))).not.toEqual(first);
    }
    expect(info.texture.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it('carries no per-vertex colours', () => {
    expect(hills.geometry.getAttribute('color')).toBeUndefined();
    expect(hills.receiveShadow).toBe(true);
    expect(hills.castShadow).toBe(false);
  });
});
