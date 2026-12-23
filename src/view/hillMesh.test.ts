// @vitest-environment jsdom
import { WITH_LAKE } from '../sim/testing/lakeGame';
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
const maps = Array.from({ length: 8 }, (_, i) => createInitialState(i + 1, 'T', 'bare', { ...WITH_LAKE, terrain: 'rolling' }).map);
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

/**
 * Edges used by one triangle only. Each is fine on the outer bounds, or when its open side lies in the hole
 * under the playable ground and no triangle covers it; anything else is a crack. Edges used more than twice are problems too.
 */
function openEdgeProblems(geo: THREE.BufferGeometry, m: GameMap): { open: number; problems: string[] } {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const idx = geo.index!.array;
  const at = surface(geo);
  const N = p.count;
  const edges = new Map<number, { n: number; third: number }>();
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [idx[t + k], idx[t + ((k + 1) % 3)], idx[t + ((k + 2) % 3)]];
      const key = Math.min(a, b) * N + Math.max(a, b);
      const e = edges.get(key) ?? { n: 0, third: c };
      e.n++;
      e.third = c;
      edges.set(key, e);
    }
  const problems: string[] = [];
  let open = 0;
  const near = (u: number, v: number) => Math.abs(u - v) < 1e-4;
  for (const [key, { n, third }] of edges) {
    const a = Math.floor(key / N);
    const b = key % N;
    const [ax, az, bx, bz] = [p.getX(a), p.getZ(a), p.getX(b), p.getZ(b)];
    const label = `edge (${ax.toFixed(2)},${az.toFixed(2)})-(${bx.toFixed(2)},${bz.toFixed(2)})`;
    if (n > 2) problems.push(`${label} used ${n} times`);
    if (n !== 1) continue;
    open++;
    const onBounds = [
      [ax, bx, -PAD],
      [ax, bx, m.width + PAD],
      [az, bz, -PAD],
      [az, bz, m.height + PAD],
    ].some(([u, v, line]) => near(u, line) && near(v, line));
    if (onBounds) continue;
    // A point just across the edge, away from the triangle that owns it.
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, bz - az);
    let nx = -(bz - az) / len;
    let nz = (bx - ax) / len;
    if (nx * (p.getX(third) - mx) + nz * (p.getZ(third) - mz) > 0) [nx, nz] = [-nx, -nz];
    const [ox, oz] = [mx + nx * 0.01, mz + nz * 0.01];
    const inHole = ox > 1 && ox < m.width - 1 && oz > 1 && oz < m.height - 1;
    if (!inHole || at(ox, oz) !== null) problems.push(label);
  }
  return { open, problems };
}

describe('the hills mesh', () => {
  it('uses at most two fifths of the triangles the old uniform grid did (the distinct hills of the land add real detail)', () => {
    for (const m of [maps[0], hilliest]) {
      const tris = build(m).index!.count / 3;
      expect(tris).toBeLessThanOrEqual((168000 * 2) / 5);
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

  it('leaves no cracks: every open edge runs along the bounds or has the hole, not mesh, on its open side', () => {
    for (const m of [maps[0], hilliest]) {
      const { open, problems } = openEdgeProblems(build(m), m);
      expect(open).toBeGreaterThan(0);
      expect(problems).toEqual([]);
    }
  });

  it('catches a missing triangle and an unwelded vertex', () => {
    const m = maps[0];
    const geo = build(m);
    const at = surface(geo);
    const idx = geo.index!.array as Uint32Array;
    const p = geo.attributes.position as THREE.BufferAttribute;
    // A triangle far from the map, found by its centroid.
    let t = 0;
    for (; t < idx.length; t += 3) {
      const cx = ([0, 1, 2].reduce((sum, k) => sum + p.getX(idx[t + k]), 0)) / 3;
      const cz = ([0, 1, 2].reduce((sum, k) => sum + p.getZ(idx[t + k]), 0)) / 3;
      if (cx < -20 && cz < -20) break;
    }
    expect(at(-30, -30)).not.toBeNull();
    const dropped = build(m);
    dropped.setIndex(Array.from(idx.slice(0, t)).concat(Array.from(idx.slice(t + 3))));
    expect(openEdgeProblems(dropped, m).problems.length).toBeGreaterThan(0);
    // Give one triangle its own copy of a vertex: the seam it shared with its neighbours opens.
    const welded = build(m);
    const wp = welded.attributes.position as THREE.BufferAttribute;
    const copy = wp.count;
    welded.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...wp.array, wp.getX(idx[t]), wp.getY(idx[t]), wp.getZ(idx[t])]), 3));
    const split = Array.from(idx);
    split[t] = copy;
    welded.setIndex(split);
    expect(openEdgeProblems(welded, m).problems.length).toBeGreaterThan(0);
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

describe('the hills on very hilly land', () => {
  // The two of the first 8 seeds with the most detail to cover.
  const steep = [5, 6].map((seed) => createInitialState(seed, 'T', 'bare', { ...WITH_LAKE, terrain: 'hilly' }).map);

  it('stays within the triangle budget', () => {
    for (const m of steep) expect(buildSurroundings(m).hills.geometry.index!.count / 3).toBeLessThanOrEqual((168000 * 2) / 5);
  });

  it('lies under the playable ground along the map edge', () => {
    for (const m of steep) {
      const at = surface(buildSurroundings(m).hills.geometry);
      let below = 0;
      let found = 0;
      for (let x = 0.1; x < m.width; x += 0.37)
        for (let z = 0.1; z < m.height; z += 0.37) {
          const c = at(x, z);
          if (c === null) continue;
          found++;
          if (c < terrainHeight(m, x, z)) below++;
        }
      expect(found).toBeGreaterThan(100);
      expect(below / found).toBeGreaterThan(0.95);
    }
  });
});

describe('the hills colour map', () => {
  const m = maps[0];
  const { hills, recolor, hillColors } = buildSurroundings(m);
  const info = hillColors!;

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

  it('carries no per-vertex colours and casts shadows', () => {
    expect(hills.geometry.getAttribute('color')).toBeUndefined();
    expect(hills.receiveShadow).toBe(true);
    expect(hills.castShadow).toBe(true);
  });

  it('keeps the far ridges, which lie outside every shadow box, out of the shadow pass', () => {
    const { mountains } = buildSurroundings(hilliest);
    expect(mountains.castShadow).toBe(false);
    expect(mountains.receiveShadow).toBe(true);
  });
});
