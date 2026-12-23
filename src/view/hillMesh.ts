import * as THREE from 'three';

/** An axis-aligned rectangle in world units. */
export interface Rect {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface HillOptions {
  /** Height error allowed in a cell that lies `distance` units from the map; defaults to `hillTolerance`. */
  tolerance?: (distance: number) => number;
  /**
   * Where the mesh would have more triangles than this, the tolerance away from the map is loosened until it has not.
   * Cells at the map keep theirs, so the edge fits as before.
   */
  maxTriangles?: number;
  /** Target spacing of the finest lattice, in world units. */
  leaf?: number;
}

/** The lattice the mesh was cut from: sample positions and a memoised height at each. */
export interface HillLattice {
  nx: number;
  nz: number;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  /** Height at lattice point (i, j), sampled once. */
  height: (i: number, j: number) => number;
}

/** Height error allowed in the hills: a little at the map's edge, more the farther away the camera could look. */
export const hillTolerance = (distance: number): number => 0.02 + 0.005 * distance;

/** Leaves per side of a root quadtree cell. Lattice sizes are multiples of it. */
const ROOT = 16;
/** Default spacing of the finest lattice (the old uniform grid had 0.52). */
const LEAF = 0.5;
/** Cells fully inside the map shrunk by this much are skipped: the playable ground covers them. */
const OVERLAP = 1;
/** `sizeAt` value for lattice cells that have no mesh (inside the hole): never forces a neighbour to split. */
const NONE = 255;

/**
 * The land around the map as an indexed mesh that is fine near the map and where the ground is rough,
 * and coarse where it is smooth or far away. A restricted quadtree over a fine lattice: a cell splits while
 * linear interpolation of its corners misses the land by more than the tolerance, and neighbours differ by
 * at most one level. A cell with a finer neighbour is a fan through its edge midpoints, so no cracks open.
 */
export function buildHillGeometry(
  heightAt: (x: number, z: number) => number,
  bounds: Rect,
  map: Rect,
  options: HillOptions = {},
): { geometry: THREE.BufferGeometry; lattice: HillLattice } {
  const tolerance = options.tolerance ?? hillTolerance;
  const leaf = options.leaf ?? LEAF;
  const nx = Math.ceil((bounds.maxX - bounds.minX) / leaf / ROOT) * ROOT;
  const nz = Math.ceil((bounds.maxZ - bounds.minZ) / leaf / ROOT) * ROOT;
  const dx = (bounds.maxX - bounds.minX) / nx;
  const dz = (bounds.maxZ - bounds.minZ) / nz;
  const x0 = bounds.minX;
  const z0 = bounds.minZ;
  const row = nx + 1;

  const heights = new Float32Array(row * (nz + 1)).fill(NaN);
  const H = (i: number, j: number): number => {
    const k = j * row + i;
    if (Number.isNaN(heights[k])) heights[k] = heightAt(x0 + i * dx, z0 + j * dz);
    return heights[k];
  };

  const hole: Rect = { minX: map.minX + OVERLAP, minZ: map.minZ + OVERLAP, maxX: map.maxX - OVERLAP, maxZ: map.maxZ - OVERLAP };
  const inHole = (i: number, j: number, s: number) =>
    x0 + i * dx >= hole.minX && x0 + (i + s) * dx <= hole.maxX && z0 + j * dz >= hole.minZ && z0 + (j + s) * dz <= hole.maxZ;
  /** Distance from a cell to the map rectangle. */
  const distance = (i: number, j: number, s: number) =>
    Math.hypot(
      Math.max(0, map.minX - (x0 + (i + s) * dx), x0 + i * dx - map.maxX),
      Math.max(0, map.minZ - (z0 + (j + s) * dz), z0 + j * dz - map.maxZ),
    );

  /** Whether linear interpolation of the cell's corners (split along its i,j to i+s,j+s diagonal) stays within `tol` of the lattice heights inside. */
  const fits = (i: number, j: number, s: number, tol: number): boolean => {
    const h00 = H(i, j);
    const h10 = H(i + s, j);
    const h01 = H(i, j + s);
    const h11 = H(i + s, j + s);
    for (let b = 0; b <= s; b++)
      for (let a = 0; a <= s; a++) {
        const u = a / s;
        const v = b / s;
        const lin = v >= u ? h00 + v * (h01 - h00) + u * (h11 - h01) : h00 + u * (h10 - h00) + v * (h11 - h10);
        if (Math.abs(H(i + a, j + b) - lin) > tol) return false;
      }
    return true;
  };

  /** Cuts the mesh with the tolerance's growth with distance multiplied by `loosen`. */
  const cut = (loosen: number): THREE.BufferGeometry => {
    const near = tolerance(0);
    // Cells as parallel arrays: lattice corner and size in leaves.
    let ci: number[] = [];
    let cj: number[] = [];
    let cs: number[] = [];
    const visit = (i: number, j: number, s: number) => {
      if (inHole(i, j, s)) return;
      if (s > 1 && !fits(i, j, s, near + (tolerance(distance(i, j, s)) - near) * loosen)) {
        const h = s / 2;
        visit(i, j, h);
        visit(i + h, j, h);
        visit(i, j + h, h);
        visit(i + h, j + h, h);
      } else {
        ci.push(i);
        cj.push(j);
        cs.push(s);
      }
    };
    for (let j = 0; j < nz; j += ROOT) for (let i = 0; i < nx; i += ROOT) visit(i, j, ROOT);

    // Cell size at every finest lattice cell.
    const sizeAt = new Uint8Array(nx * nz);
    const fillSizes = () => {
      sizeAt.fill(NONE);
      for (let c = 0; c < cs.length; c++)
        for (let b = 0; b < cs[c]; b++) sizeAt.fill(cs[c], (cj[c] + b) * nx + ci[c], (cj[c] + b) * nx + ci[c] + cs[c]);
    };
    /** The smallest cell touching a cell's edge from outside: 0 left, 1 top (z+), 2 right, 3 bottom. */
    const neighbour = (i: number, j: number, s: number, edge: number): number => {
      let m = NONE;
      for (let k = 0; k < s; k++) {
        let a: number;
        let b: number;
        if (edge === 0) [a, b] = [i - 1, j + k];
        else if (edge === 1) [a, b] = [i + k, j + s];
        else if (edge === 2) [a, b] = [i + s, j + k];
        else [a, b] = [i + k, j - 1];
        if (a >= 0 && b >= 0 && a < nx && b < nz) m = Math.min(m, sizeAt[b * nx + a]);
      }
      return m;
    };

    // Enforce the 2:1 rule: split any cell that has a neighbour more than one level finer.
    for (let changed = true; changed; ) {
      changed = false;
      fillSizes();
      const ni: number[] = [];
      const nj: number[] = [];
      const ns: number[] = [];
      for (let c = 0; c < cs.length; c++) {
        const [i, j, s] = [ci[c], cj[c], cs[c]];
        if (s > 1 && [0, 1, 2, 3].some((e) => neighbour(i, j, s, e) * 2 < s)) {
          changed = true;
          const h = s / 2;
          for (const [a, b] of [[0, 0], [h, 0], [0, h], [h, h]])
            if (!inHole(i + a, j + b, h)) {
              ni.push(i + a);
              nj.push(j + b);
              ns.push(h);
            }
        } else {
          ni.push(i);
          nj.push(j);
          ns.push(s);
        }
      }
      [ci, cj, cs] = [ni, nj, ns];
    }
    fillSizes();

    // Triangulate. Lattice vertices are shared by index so neighbouring cells meet exactly.
    const pos: number[] = [];
    const index: number[] = [];
    const vertexAt = new Int32Array(row * (nz + 1)).fill(-1);
    const push = (x: number, y: number, z: number) => pos.push(x, y, z) / 3 - 1;
    const lattice = (i: number, j: number): number => {
      const k = j * row + i;
      if (vertexAt[k] < 0) vertexAt[k] = push(x0 + i * dx, H(i, j), z0 + j * dz);
      return vertexAt[k];
    };
    for (let c = 0; c < cs.length; c++) {
      const [i, j, s] = [ci[c], cj[c], cs[c]];
      const finer = [0, 1, 2, 3].map((e) => neighbour(i, j, s, e) < s);
      if (!finer.some(Boolean)) {
        const [v00, v10, v01, v11] = [lattice(i, j), lattice(i + s, j), lattice(i, j + s), lattice(i + s, j + s)];
        index.push(v00, v01, v11, v00, v11, v10);
        continue;
      }
      // Fan from the centre round the corners and the midpoints of the edges that have finer neighbours.
      const h = s / 2;
      const centre = push(x0 + (i + h) * dx, heightAt(x0 + (i + h) * dx, z0 + (j + h) * dz), z0 + (j + h) * dz);
      const ring = [lattice(i, j)];
      if (finer[0]) ring.push(lattice(i, j + h));
      ring.push(lattice(i, j + s));
      if (finer[1]) ring.push(lattice(i + h, j + s));
      ring.push(lattice(i + s, j + s));
      if (finer[2]) ring.push(lattice(i + s, j + h));
      ring.push(lattice(i + s, j));
      if (finer[3]) ring.push(lattice(i + h, j));
      for (let k = 0; k < ring.length; k++) index.push(centre, ring[k], ring[(k + 1) % ring.length]);
    }

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(pos);
    const uv = new Float32Array((positions.length / 3) * 2);
    // World-space UVs: the grain texture repeats every two units.
    for (let v = 0; v < positions.length / 3; v++) {
      uv[v * 2] = positions[v * 3] / 2;
      uv[v * 2 + 1] = positions[v * 3 + 2] / 2;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    geometry.computeVertexNormals();
    return geometry;
  };

  const max = options.maxTriangles ?? Infinity;
  let loosen = 1;
  let geometry = cut(loosen);
  // Triangles fall off about as fast as the tolerance grows. The bound on `loosen` ends it if the cells at the map alone are over.
  while (geometry.index!.count / 3 > max && loosen < 64) {
    loosen *= Math.max(1.5, geometry.index!.count / 3 / max);
    geometry.dispose();
    geometry = cut(loosen);
  }
  return { geometry, lattice: { nx, nz, x0, z0, dx, dz, height: H } };
}
