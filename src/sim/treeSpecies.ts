import balance from './balance.json';
import type { GameMap } from './map';
import { createPerlin, fractalNoise } from './perlin';
import { naturalHeight } from './terrain';

/** The two kinds of tree: spruce (the conifers) on high ground, oak (broadleaf) low down. Both give the same wood. */
export type Species = 'spruce' | 'oak';

const LINE = balance.map.treeLine;
// Only the current map's noise is kept, so starting many games does not pile up tables.
let lineNoise: { seed: number; noise: ReturnType<typeof createPerlin> } | null = null;

/**
 * The species that grows at a world point: oaks on low ground, spruce above the tree line, never mixed.
 * The line is a height (the region's `GameMap.treeLine`, else `balance.map.treeLine.height`) shifted by
 * low-frequency noise from the map seed, so it is a ragged edge between whole stands, not a scatter. Decided by
 * the land alone (building pads do not move it), so every wild tree, hill wood and planted tree agrees.
 */
export function treeSpeciesAt(map: GameMap, x: number, z: number): Species {
  const seed = map.seed ?? 0;
  if (lineNoise?.seed !== seed) lineNoise = { seed, noise: createPerlin(seed ^ 0x7ee11e) };
  const line = (map.treeLine ?? LINE.height) + fractalNoise(lineNoise.noise, x * LINE.scale, z * LINE.scale, 2) * LINE.wobble;
  return naturalHeight(map, x, z) > line ? 'spruce' : 'oak';
}

/** How a species differs at work: the wood a grown tree holds, how fast it is cut, and how long a sapling takes. */
export interface TreeTraits {
  amount: number;
  chopSpeed: number;
  cuttableYears: number;
}

const OAK: TreeTraits = { amount: balance.nodes.tree.amount, chopSpeed: 1, cuttableYears: balance.nodes.plant.cuttableYears };

/** The traits of the tree at a spot: its species is the land's, so nothing is stored on the tree. */
export function treeTraits(map: GameMap, at: { x: number; y: number }): TreeTraits {
  return treeSpeciesAt(map, at.x, at.y) === 'spruce' ? balance.nodes.tree.spruce : OAK;
}
