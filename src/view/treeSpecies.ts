import balance from '../sim/balance.json';
import type { Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import { createPerlin, fractalNoise } from '../sim/perlin';
import { naturalHeight } from '../sim/terrain';
import type { TreeStage } from '../sim/nodes';
import { createRng } from '../sim/rng';
import { FOLIAGE } from './looks';
import { hash2 } from './noise';

/** The two kinds of tree on screen: conifers are EZ-Tree spruces, broadleaf trees are EZ-Tree oaks. */
export type Species = 'spruce' | 'oak';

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
  return naturalHeight(map, x, z) > line ? 'spruce' : 'oak';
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
  return conifer ? 'spruce' : 'oak';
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

/** World height of a tree at scale 1 (spots scale it by 0.9 to 1.7), a grown-up is 0.345 units (1 unit is 5 m), so a mature oak is 8 to 15 m and a spruce 9 to 18 m. */
const HEIGHT: Record<Species, Record<'small' | 'medium' | 'far', number>> = {
  spruce: { small: 1.35, medium: 2.1, far: 2.1 },
  oak: { small: 1.2, medium: 1.82, far: 1.82 },
};

export function treeHeight(species: Species, tier: 'small' | 'medium' | 'far'): number {
  return HEIGHT[species][tier];
}

/** The seeds of a species' variants, drawn from the game seed so the same game always grows the same trees. */
export function variantSeeds(gameSeed: number, species: Species, count = VARIANTS): number[] {
  const rnd = createRng((gameSeed ^ (species === 'spruce' ? 0x70696e65 : 0x6f616b73)) >>> 0);
  return Array.from({ length: count }, () => Math.floor(rnd() * 65535) + 1);
}

export interface LeafLook {
  /** False for a bare tree: the leaf instances are not drawn. */
  visible: boolean;
  /** Tint multiplied into the leaf texture. */
  color: string;
}

/** How a tree's leaves look in a season: spruces stay green (whitened by snow in winter), oaks turn, and are bare in winter. */
export function leafLook(species: Species, season: Season, tint: number, index: number): LeafLook {
  return { visible: species === 'spruce' || !!FOLIAGE[season].broad, color: leafColor(species, season, tint, index) };
}

/** The colour of `leafLook` alone, for painting a whole forest without an object per tree. */
export function leafColor(species: Species, season: Season, tint: number, index: number): string {
  const f = FOLIAGE[season];
  if (species === 'spruce') return f.conifer;
  if (!f.broad) return FOLIAGE.summer.broad![0];
  // Autumn varies from tree to tree; the other seasons use the same pick rule over their (shorter) lists.
  const i = Math.min(f.broad.length - 1, Math.floor((tint * 0.7 + hash2(index, 5) * 0.3) * f.broad.length));
  return f.broad[i];
}

/** The parts of EZ-Tree's options that are tuned: enough shape to read as the species, few enough vertices to draw thousands. */
export interface TunableOptions {
  leaves: { count: number; size: number; start?: number; angle?: number };
  branch: {
    levels: number;
    children: Record<number, number>;
    sections: Record<number, number>;
    segments: Record<number, number>;
    start: Record<number, number>;
    angle: Record<number, number>;
    length: Record<number, number>;
    radius: Record<number, number>;
    force: { strength: number };
  };
}

/** How wide a crown is against how tall the tree is, on top of the shape the generator made: broad oak domes, narrow spruce cones. */
const CROWN_SPREAD: Record<Species, number> = { spruce: 1, oak: 1.5 };

/**
 * Which branches of a model are kept as mesh: `[sections, segments, count]` runs in EZ-Tree's build order, or null for
 * all of them. The spruce's twigs are dropped (the needle cards hide them, and they cost a third of its vertices).
 */
export function keptBranches(options: TunableOptions, species: Species): Array<[number, number, number]> | null {
  if (species !== 'spruce') return null;
  const b = options.branch;
  return [
    [b.sections[0], b.segments[0], 1],
    [b.sections[1], b.segments[1], b.children[0]],
  ];
}

export function crownSpread(species: Species): number {
  return CROWN_SPREAD[species];
}

/**
 * How far up the trunk, as a fraction of the tree's height, no leaf reaches: the bare trunk under the crown. The
 * branches are shaped to start above it, and the few leaf cards that still hang lower are lifted to it (`liftLeafCards`).
 */
const BARE_TRUNK: Record<Species, number> = { spruce: 0.1, oak: 0.18 };

export function bareTrunk(species: Species): number {
  return BARE_TRUNK[species];
}

/** Radius of the invisible pick cylinder round a tree, as a fraction of its height: it must cover the crown, gaps between leaf cards included. */
const PICK_RADIUS: Record<Species, number> = { spruce: 0.2, oak: 0.42 };

export function pickRadius(species: Species): number {
  return PICK_RADIUS[species];
}

/**
 * The Norway spruce, built on EZ-Tree's evergreen generator: a cone widest at the base, with drooping spokes that carry
 * side twigs (`levels: 2`; the stock pine has one level of bare spokes), so the needle cards, many and small, hide the
 * trunk above its foot. The spokes start a fifth of the way up and droop gently, so the lowest ones end above the
 * ground and a stretch of bare trunk shows under the cone (spokes from near the ground hung below the trunk's foot). Spokes grow shorter towards the top because EZ-Tree scales evergreen branch
 * length by what is left of the trunk above them.
 */
const SPRUCE = {
  levels: 2,
  length: { 1: 24, 2: 9 } as Record<number, number>,
  radius: { 1: 0.3, 2: 0.7 } as Record<number, number>,
  angle: { 1: 106, 2: 58 } as Record<number, number>,
  start: { 1: 0.2, 2: 0.2 } as Record<number, number>,
  sections: { 0: 6, 1: 4, 2: 1 } as Record<number, number>,
  segments: { 0: 5, 1: 3, 2: 3 } as Record<number, number>,
  children: { 1: 3, 2: 0 } as Record<number, number>,
  spokes: 64,
  force: -0.012,
  leaves: { count: 2, size: 6.5, start: 0.25, angle: 20 },
};

/**
 * How the far model is cut down from the medium one: leaves first, branches last. Only a trunk stub stays of the
 * branches; of the leaf cards, one in `keepEvery` stays, each `grow` times bigger, so the crown outline survives.
 */
export const FAR_LEAVES: Record<Species, { keepEvery: number; grow: number; trunkSections: number }> = {
  spruce: { keepEvery: 13, grow: 3.5, trunkSections: 2 },
  oak: { keepEvery: 9, grow: 4, trunkSections: 3 },
};

/** The oak's limbs and twigs, kept few: the branch levels stay as the preset has them (see `tunedOptions`). */
const OAK = {
  children: { 0: 6, 1: 3, 2: 3 } as Record<number, number>,
  leaves: { count: 2, size: 3.1 },
  // A short trunk, and limbs that leave it at a wide angle: a dome wider than it is tall, not a tall leader with a few branches.
  // The limbs start halfway up and their side branches and twigs do not sag, so the crown sits on a bare trunk instead
  // of hanging to the ground like a big bush.
  length: { 0: 30, 1: 26 } as Record<number, number>,
  angle: { 1: 60, 2: 40 } as Record<number, number>,
  start: { 1: 0.5 } as Record<number, number>,
  force: 0,
};

/**
 * A copy of a preset's options made for instancing, by species:
 * - Spruce: the stock pine's trunk with the spruce shape above laid over it.
 * - Oak: the preset's own shape (start from Oak Large), thinned by fewer limbs and twigs and by fewer, bigger leaf
 *   cards, never by dropping a branch level: EZ-Tree divides a deciduous branch's length by `levels - 1`, so fewer
 *   levels make a longer, thinner tree, not a simpler one.
 * The `far` tier has the same options as `medium`: the far model is cut down from the medium one afterwards (see
 * `buildTreeLibrary`), so it keeps the crown outline and drops branches before leaves.
 */
export function tunedOptions<T extends TunableOptions>(preset: T, species: Species, tier: 'small' | 'medium' | 'far'): T {
  const o = JSON.parse(JSON.stringify(preset)) as T;
  const young = tier === 'small';
  const cut = (v: number, k: number, min: number) => Math.max(min, Math.ceil(v * k));
  if (species === 'spruce') {
    const b = o.branch;
    b.levels = SPRUCE.levels;
    Object.assign(b.length, SPRUCE.length);
    Object.assign(b.radius, SPRUCE.radius);
    Object.assign(b.angle, SPRUCE.angle);
    Object.assign(b.start, SPRUCE.start);
    Object.assign(b.sections, SPRUCE.sections);
    Object.assign(b.segments, SPRUCE.segments);
    b.children[0] = young ? Math.round(SPRUCE.spokes * 0.6) : SPRUCE.spokes;
    b.children[1] = SPRUCE.children[1];
    b.children[2] = SPRUCE.children[2];
    b.force.strength = SPRUCE.force;
    Object.assign(o.leaves, SPRUCE.leaves);
    return o;
  }
  for (const k of [0, 1, 2, 3]) {
    // The trunk keeps a round section; limbs and twigs are thin enough for three sides.
    if (o.branch.segments[k] !== undefined) o.branch.segments[k] = k === 0 ? cut(o.branch.segments[k], 0.55, 3) : 3;
    if (o.branch.sections[k] !== undefined) o.branch.sections[k] = cut(o.branch.sections[k], k === 0 ? 0.4 : 0.3, 2);
  }
  Object.assign(o.branch.length, OAK.length);
  Object.assign(o.branch.angle, OAK.angle);
  Object.assign(o.branch.start, OAK.start);
  o.branch.force.strength = OAK.force;
  for (const k of [0, 1, 2]) o.branch.children[k] = Math.min(o.branch.children[k] ?? OAK.children[k], young ? Math.max(2, Math.round(OAK.children[k] * 0.7)) : OAK.children[k]);
  o.leaves.count = young ? Math.max(2, OAK.leaves.count - 1) : Math.min(o.leaves.count, OAK.leaves.count);
  // Fewer leaves must still cover the crown: the ones left are bigger.
  o.leaves.size *= OAK.leaves.size;
  return o;
}
