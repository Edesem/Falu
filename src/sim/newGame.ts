import balance from './balance.json';
import start from './start.json';
import { createRng } from './rng';
import type { TerrainStyle } from './terrain';
import type { WaterPlan } from './water';
import type { Culture } from './state';

export type TerrainChoice = 'flat' | 'rolling' | 'hilly';
export type WoodsChoice = 'sparse' | 'normal' | 'thick';
export type LakeChoice = 'none' | 'small' | 'large';
export type RiversChoice = 'none' | 'one' | 'two';
export type CreeksChoice = 'none' | 'few' | 'many';
export type MapSize = 'small' | 'medium' | 'large';

/** What a player picks when founding a village. A missing field is left to the seed (random). */
export interface NewGameOptions {
  /** The founding family's culture. */
  culture?: Culture;
  /** Index into `REGIONS`: the ethnographic region the village lies in. Unset, the seed rolls a spot between two regions. */
  region?: number;
  terrain?: TerrainChoice;
  woods?: WoodsChoice;
  /** The lake: none, small or large. Unset leaves it to the seed. */
  lake?: LakeChoice;
  rivers?: RiversChoice;
  creeks?: CreeksChoice;
  /** How big the map is; small (the default) is the original 100 x 75. */
  mapSize?: MapSize;
  /** Cozy mode: shortages slow things down but nobody leaves. */
  cozy?: boolean;
}

/** The ethnographic regions a player can pick for the village (one pin each on the New Game map). */
export const REGIONS: string[] = start.regions;

/** The spots a village the seed places lies at when no region is picked ("Between A and B"). */
export const PAIR_LABELS: string[] = start.regionPairs.map(([a, b]) => `Between ${a} and ${b}`);

export const TERRAIN_STYLES = balance.map.styles.terrain as Record<TerrainChoice, TerrainStyle>;
export const WOODS_STYLES = balance.map.styles.woods as Record<WoodsChoice, TerrainStyle>;

const WATER_STYLES = balance.map.styles.water as {
  lake: Record<LakeChoice, string>;
  rivers: Record<RiversChoice, number>;
  creeks: Record<CreeksChoice, number>;
};

/** A region's default land: a partial style, with the lake named by size class (see `map.lake.classes`). */
type RegionPreset = Omit<TerrainStyle, 'water'> & { water: { lake: string; rivers: number; creeks: number } };
export const REGION_PRESETS = balance.map.styles.regions as unknown as Record<string, RegionPreset>;

const LAKE_CLASS_NAMES: string[] = balance.map.lake.classes.map((c) => c.name);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRange = (a: [number, number] = [0, 1], b: [number, number] = [0, 1], t: number): [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/**
 * The land between two regions, `t` of the way from the first to the second (0 is the first preset, 1 the second).
 * Relief, hills and forest cover blend smoothly; counts of rivers and creeks are rounded up or down at random so their
 * average follows the blend, and the lake's size class is the first region's or the second's, the second with chance `t`.
 */
export function blendStyles(first: string, second: string, t: number, rng: () => number): TerrainStyle {
  const a = REGION_PRESETS[first];
  const b = REGION_PRESETS[second];
  const count = (x: number, y: number) => Math.floor(lerp(x, y, t) + rng());
  const lakeName = rng() < t ? b.water.lake : a.water.lake;
  const lakeClass = LAKE_CLASS_NAMES.indexOf(lakeName);
  if (lakeClass < 0) throw new Error(`Unknown lake class "${lakeName}" in the region presets`);
  const rivers = count(a.water.rivers, b.water.rivers);
  let creeks = count(a.water.creeks, b.water.creeks);
  // A blend never leaves the land dry: the water explicitly asked for in New Game may, a region's own does not.
  if (lakeClass === 0 && rivers === 0 && creeks === 0) creeks = 1;
  return {
    relief: lerp(a.relief ?? 1, b.relief ?? 1, t),
    hillCount: lerp(a.hillCount ?? 1, b.hillCount ?? 1, t),
    hillHeight: lerp(a.hillHeight ?? 1, b.hillHeight ?? 1, t),
    riseRange: lerpRange(a.riseRange, b.riseRange, t),
    coverRange: lerpRange(a.coverRange, b.coverRange, t),
    water: { lakeClass, rivers, creeks },
  };
}

/**
 * Where the seed places the village when no region is picked: an index into `PAIR_LABELS` (`start.regionPairs`) and
 * how far from the first region of the pair to the second the spot is. The label and the land both come from this,
 * so they always agree. (Kept as it was so a map seed shared earlier still gives the same map.)
 */
export function pairPlacement(seed: number, pair?: number): { index: number; t: number } {
  const index = pair !== undefined && PAIR_LABELS[pair] ? pair : Math.floor(createRng(seed + 101)() * start.regionPairs.length);
  return { index, t: createRng(seed + 102)() };
}

/** The land of "Between A and B", blended from the two regions' presets at the seed's random point between them. */
export function pairStyleFor(seed: number, pair?: number): TerrainStyle {
  const { index, t } = pairPlacement(seed, pair);
  const [a, b] = start.regionPairs[index];
  return blendStyles(a, b, t, createRng(seed + 103));
}

/** The land of one picked region: its own preset (whole counts of water, never dry). */
export function regionPresetStyle(name: string, rng: () => number): TerrainStyle {
  return blendStyles(name, name, 0, rng);
}

/** The land of a picked region (an index into `REGIONS`), or, when none is picked, of the spot the seed places. */
export function regionStyleFor(seed: number, region?: number): TerrainStyle {
  return region !== undefined && REGIONS[region] ? regionPresetStyle(REGIONS[region], createRng(seed + 103)) : pairStyleFor(seed);
}

/**
 * The map style for a new game: the location's land, with each explicit choice replacing its part
 * (land: relief, hills and rolling ground; woods: forest cover; water: the named parts of the plan).
 * A choice left unset (random) follows the location.
 */
export function terrainStyleFor(options: NewGameOptions, seed: number): TerrainStyle {
  const { relief, hillCount, hillHeight, riseRange, coverRange, water: regional } = regionStyleFor(seed, options.region);
  const asked: Partial<WaterPlan> = {};
  if (options.lake) asked.lakeClass = LAKE_CLASS_NAMES.indexOf(WATER_STYLES.lake[options.lake]);
  if (options.rivers) asked.rivers = WATER_STYLES.rivers[options.rivers];
  if (options.creeks) asked.creeks = WATER_STYLES.creeks[options.creeks];
  return {
    ...(options.terrain ? TERRAIN_STYLES[options.terrain] : { relief, hillCount, hillHeight, riseRange }),
    ...(options.woods ? WOODS_STYLES[options.woods] : { coverRange }),
    water: { ...regional, ...asked },
  };
}

/** The map sizes in world units; small is the original map. */
export const MAP_SIZES = balance.map.sizes as Record<MapSize, { width: number; height: number }>;

/** The dimensions for the options' map size (small when unset). */
export function mapDimensionsFor(options: NewGameOptions = {}): { width: number; height: number } {
  return MAP_SIZES[options.mapSize ?? 'small'];
}
