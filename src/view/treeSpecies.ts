import balance from '../sim/balance.json';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import { createPerlin, fractalNoise } from '../sim/perlin';
import { naturalHeight } from '../sim/terrain';
import type { TreeStage } from '../sim/nodes';
import { createRng } from '../sim/rng';
import { FOLIAGE } from './looks';
import { hash2 } from './noise';

/** The two kinds of tree on screen: conifers are EZ-Tree pines, broadleaf trees are EZ-Tree oaks. */
export type Species = 'pine' | 'oak';

/**
 * Which model a tree is drawn with. `small` serves saplings and young trees, `medium` mature ones, `far` the hill woods
 * (a much thinner model, also used for wild trees far from the camera), `stump` is the cut trunk and `none` a tree that is gone.
 */
export type Tier = 'small' | 'medium' | 'far' | 'stump' | 'none';

/** The model tiers generated from EZ-Tree presets. */
export const TREE_TIERS = ['small', 'medium', 'far'] as const;

/** Variants generated per species and tier, so a forest does not repeat one tree. */
export const VARIANTS = 3;

const LINE = balance.map.treeLine;
// Only the current map's noise is kept, so starting many games does not pile up tables.
let lineNoise: { seed: number; noise: ReturnType<typeof createPerlin> } | null = null;

/**
 * The species that grows at a world point: oaks on low ground, spruce above the tree line, never mixed.
 * The line is a height (`balance.map.treeLine`) shifted by low-frequency noise from the map seed, so it is a ragged
 * edge between whole stands, not a scatter. Decided by the land alone (building pads do not move it), so every
 * wild tree, hill wood and planted tree agrees, and a save needs nothing stored.
 */
export function treeSpeciesAt(map: GameMap, x: number, z: number): Species {
  const seed = map.seed ?? 0;
  if (lineNoise?.seed !== seed) lineNoise = { seed, noise: createPerlin(seed ^ 0x7ee11e) };
  const line = LINE.height + fractalNoise(lineNoise.noise, x * LINE.scale, z * LINE.scale, 2) * LINE.wobble;
  return naturalHeight(map, x, z) > line ? 'pine' : 'oak';
}

/** Wild trees within this many world units of the camera focus use the full models. */
export const NEAR_RADIUS = 40;
/** A tree on the full model keeps it this much further out, so a focus hovering at the edge does not flip trees back and forth. */
export const NEAR_MARGIN = 6;

/** Whether a tree at `distance` from the camera focus is drawn with the full model; `wasNear` adds hysteresis. */
export function isNearTree(wasNear: boolean, distance: number): boolean {
  return distance < NEAR_RADIUS + (wasNear ? NEAR_MARGIN : 0);
}

export function speciesOf(conifer: boolean): Species {
  return conifer ? 'pine' : 'oak';
}

/** Which variant stands at a place: fixed by the position, so a tree never changes shape when the forest is redrawn. */
export function pickVariant(x: number, z: number, count = VARIANTS): number {
  return Math.min(count - 1, Math.floor(hash2(Math.round(x * 100), Math.round(z * 100), 11) * count));
}

export function tierFor(stage: TreeStage | 'gone', hill: boolean, near = true): Tier {
  if (stage === 'gone') return 'none';
  if (stage === 'stump') return 'stump';
  // Trees far from the camera focus use the thin model: the full ones are only worth their vertices up close.
  // The woods on the hills follow the same rule, so the land around the map looks like the map.
  if (!near) return 'far';
  if (hill) return 'medium';
  return stage === 'mature' ? 'medium' : 'small';
}

/** World height of a tree at scale 1 (spots scale it by 0.9 to 1.7), tuned so the forest keeps the proportions it had. */
const HEIGHT: Record<Species, Record<'small' | 'medium' | 'far', number>> = {
  pine: { small: 0.95, medium: 1.5, far: 1.5 },
  oak: { small: 0.85, medium: 1.3, far: 1.3 },
};

export function treeHeight(species: Species, tier: 'small' | 'medium' | 'far'): number {
  return HEIGHT[species][tier];
}

/** The seeds of a species' variants, drawn from the game seed so the same game always grows the same trees. */
export function variantSeeds(gameSeed: number, species: Species, count = VARIANTS): number[] {
  const rnd = createRng((gameSeed ^ (species === 'pine' ? 0x70696e65 : 0x6f616b73)) >>> 0);
  return Array.from({ length: count }, () => Math.floor(rnd() * 65535) + 1);
}

export interface LeafLook {
  /** False for a bare tree: the leaf instances are not drawn. */
  visible: boolean;
  /** Tint multiplied into the leaf texture. */
  color: string;
}

/** How a tree's leaves look in a season: pines stay green (whitened by snow in winter), oaks turn, and are bare in winter. */
export function leafLook(species: Species, season: Season, tint: number, index: number): LeafLook {
  const f = FOLIAGE[season];
  if (species === 'pine') return { visible: true, color: f.conifer };
  if (!f.broad) return { visible: false, color: FOLIAGE.summer.broad![0] };
  // Autumn varies from tree to tree; the other seasons use the same pick rule over their (shorter) lists.
  const i = Math.min(f.broad.length - 1, Math.floor((tint * 0.7 + hash2(index, 5) * 0.3) * f.broad.length));
  return { visible: true, color: f.broad[i] };
}

/** The parts of EZ-Tree's options that are tuned: enough shape to read as the preset, few enough vertices to draw thousands. */
export interface TunableOptions {
  leaves: { count: number; size: number };
  branch: {
    levels: number;
    children: Record<number, number>;
    sections: Record<number, number>;
    segments: Record<number, number>;
  };
}

/**
 * A copy of a preset's options thinned out for instancing: fewer leaves, fewer child branches and coarser branch
 * meshes, and for the far (hill) version far fewer still.
 */
export function tunedOptions<T extends TunableOptions>(preset: T, species: Species, tier: 'small' | 'medium' | 'far'): T {
  const o = JSON.parse(JSON.stringify(preset)) as T;
  const far = tier === 'far';
  const leaves = (species === 'pine' ? (far ? 0.22 : 0.18) : far ? 1.1 : 0.4) * (tier === 'small' ? 0.7 : 1);
  o.leaves.count = Math.max(2, Math.round(o.leaves.count * leaves));
  const cut = (v: number, k: number, min: number) => Math.max(min, Math.ceil(v * k));
  for (const k of [0, 1, 2, 3]) {
    if (o.branch.segments[k] !== undefined) o.branch.segments[k] = far ? Math.min(o.branch.segments[k], 3) : cut(o.branch.segments[k], 0.55, 3);
    if (o.branch.sections[k] !== undefined) o.branch.sections[k] = cut(o.branch.sections[k], far ? 0.3 : 0.6, far ? 2 : 3);
  }
  // The far model has few branch tips (its branches are cut hard), and the leaves grow on the tips, so it takes more
  // leaves per tip than the near one to keep a full crown; the cost is still small beside its branches saved.
  // Fewer leaves must still cover the crown: the ones left are bigger.
  o.leaves.size *= far ? (species === 'pine' ? 2.4 : 1.9) : species === 'pine' ? 2.2 : 1.7;
  if (species === 'pine') o.branch.children[0] = Math.round(o.branch.children[0] * (far ? 0.2 : tier === 'small' ? 0.4 : 0.5));
  else o.branch.levels = far ? Math.min(o.branch.levels, 1) : Math.min(o.branch.levels, 2);
  return o;
}
