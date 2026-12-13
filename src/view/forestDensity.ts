/**
 * How thickly trees stand: every tree node adds a Gaussian bump into a coarse buffer, which the ground painter reads
 * bilinearly for the forest floor, litter and shade. The edge of a wood
 * follows its trees, not a grid.
 */

/** Distance between the buffer's samples, in world units (a quarter of a unit). */
export const DENSITY_STEP = 0.25;
/** Spread of one tree's bump, in world units. */
export const TREE_SIGMA = 0.7;
/** Height of one tree's bump: about one tree per unit square sums to roughly 1 in the heart of a wood. */
const PEAK = 0.35;
/** Bumps are cut off beyond this many sigmas. */
const REACH = 3 * TREE_SIGMA;

export interface DensityGrid {
  /** Samples across and down: the world point (x, y) lies at (x / step, y / step). */
  nx: number;
  ny: number;
  step: number;
  data: Float32Array;
}

/**
 * The trees that make a forest: wild tree nodes, standing or cut to stumps. Planted trees are left out: a grove of
 * saplings is drawn as small models and should not shade the ground or the hills as a wood.
 */
export function wildTrees<N extends { kind: string; plantedOn?: number }>(nodes: readonly N[]): N[] {
  return nodes.filter((n) => n.kind === 'tree' && n.plantedOn === undefined);
}

/** The density buffer of a set of trees over a map of the given size. */
export function forestDensity(trees: readonly { x: number; y: number }[], width: number, height: number): DensityGrid {
  const step = DENSITY_STEP;
  const nx = Math.ceil(width / step) + 1;
  const ny = Math.ceil(height / step) + 1;
  const data = new Float32Array(nx * ny);
  const k = 1 / (2 * TREE_SIGMA * TREE_SIGMA);
  for (const t of trees) {
    const x0 = Math.max(0, Math.ceil((t.x - REACH) / step));
    const x1 = Math.min(nx - 1, Math.floor((t.x + REACH) / step));
    const y0 = Math.max(0, Math.ceil((t.y - REACH) / step));
    const y1 = Math.min(ny - 1, Math.floor((t.y + REACH) / step));
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const d2 = (i * step - t.x) ** 2 + (j * step - t.y) ** 2;
        if (d2 <= REACH * REACH) data[j * nx + i] += PEAK * Math.exp(-d2 * k);
      }
  }
  return { nx, ny, step, data };
}

/** The density at a world point, read bilinearly (0 off the buffer). */
export function densityAt(grid: DensityGrid, x: number, y: number): number {
  const gx = x / grid.step;
  const gy = y / grid.step;
  if (gx < 0 || gy < 0 || gx > grid.nx - 1 || gy > grid.ny - 1) return 0;
  const i = Math.min(grid.nx - 2, Math.floor(gx));
  const j = Math.min(grid.ny - 2, Math.floor(gy));
  const fx = gx - i;
  const fy = gy - j;
  const o = j * grid.nx + i;
  const d = grid.data;
  return (d[o] * (1 - fx) + d[o + 1] * fx) * (1 - fy) + (d[o + grid.nx] * (1 - fx) + d[o + grid.nx + 1] * fx) * fy;
}
