import balance from './balance.json';
import start from './start.json';
import { createRng } from './rng';
import type { TerrainStyle } from './terrain';
import type { WaterPlan } from './water';
import type { Competition, Culture } from './state';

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
  /** Index into `REGIONS`: where the village lies. */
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
  /** How much the neighbours compete; friendly by default. */
  competition?: Competition;
}

/** The regions a village can lie in. */
export const REGIONS: string[] = start.regions;

export const TERRAIN_STYLES = balance.map.styles.terrain as Record<TerrainChoice, TerrainStyle>;
export const WOODS_STYLES = balance.map.styles.woods as Record<WoodsChoice, TerrainStyle>;

const WATER_STYLES = balance.map.styles.water as {
  lake: Record<LakeChoice, string>;
  rivers: Record<RiversChoice, number>;
  creeks: Record<CreeksChoice, number>;
};

/** A region's default land: a partial style, with the lake named by size class (see `map.lake.classes`). */
type RegionPreset = Omit<TerrainStyle, 'water'> & {
  water: { lake: string; rivers: number; creeks: number };
  /** How many patches of vines the view lays on the hills round a small map (`view/vineyardSlopes.ts`). */
  vineSlopes?: number;
};
export const REGION_PRESETS = balance.map.styles.regions as unknown as Record<string, RegionPreset>;

const LAKE_CLASS_NAMES: string[] = balance.map.lake.classes.map((c) => c.name);

/** The regions of the first roll. Later ones each take their share with a draw of their own, so other seeds keep their region. */
const FIRST_REGIONS = 5;
/** One per later region, in the order of `REGIONS`; picked so that low seeds stay where they were. */
const LATER_SALTS = [3331];

/** The index into `REGIONS` where the village lies: the chosen region, or one rolled from the seed. */
export function regionIndexFor(seed: number, region?: number): number {
  if (region !== undefined && REGIONS[region]) return region;
  let index = Math.floor(createRng(seed + 101)() * FIRST_REGIONS);
  LATER_SALTS.forEach((salt, k) => {
    const later = FIRST_REGIONS + k;
    if (createRng(seed + salt)() < 1 / (later + 1)) index = later;
  });
  return index;
}

/** The land of the village's region: its preset, with the lake named by size class turned into the plan's index. */
export function regionStyleFor(seed: number, region?: number): TerrainStyle {
  const name = REGIONS[regionIndexFor(seed, region)];
  const preset = REGION_PRESETS[name];
  if (!preset) throw new Error(`No terrain preset for the region "${name}"`);
  const lakeClass = LAKE_CLASS_NAMES.indexOf(preset.water.lake);
  if (lakeClass < 0) throw new Error(`Unknown lake class "${preset.water.lake}" in the preset for ${name}`);
  return {
    relief: preset.relief ?? 1,
    outerRelief: preset.outerRelief ?? preset.relief ?? 1,
    hillCount: preset.hillCount ?? 1,
    hillHeight: preset.hillHeight ?? 1,
    riseRange: preset.riseRange ?? [0, 1],
    coverRange: preset.coverRange ?? [0, 1],
    treeLine: preset.treeLine,
    water: { lakeClass, rivers: preset.water.rivers, creeks: preset.water.creeks },
    askedWater: {},
  };
}

/**
 * The map style for a new game: the region's land, with each explicit choice replacing its part
 * (land: relief, hills and rolling ground; woods: forest cover; water: the named parts of the plan).
 * A choice left unset (random) follows the location.
 */
export function terrainStyleFor(seed: number, options: NewGameOptions = {}): TerrainStyle {
  const { relief, outerRelief, hillCount, hillHeight, riseRange, coverRange, treeLine, water: regional } = regionStyleFor(seed, options.region);
  const asked: Partial<WaterPlan> = {};
  if (options.lake) asked.lakeClass = LAKE_CLASS_NAMES.indexOf(WATER_STYLES.lake[options.lake]);
  if (options.rivers) asked.rivers = WATER_STYLES.rivers[options.rivers];
  if (options.creeks) asked.creeks = WATER_STYLES.creeks[options.creeks];
  return {
    ...(options.terrain ? TERRAIN_STYLES[options.terrain] : { relief, outerRelief, hillCount, hillHeight, riseRange }),
    ...(options.woods ? WOODS_STYLES[options.woods] : { coverRange }),
    // The trees go by the region even when the player picks the land or the woods.
    treeLine,
    water: { ...regional, ...asked },
    askedWater: asked,
  };
}

/** The map sizes in world units; small is the original map. */
export const MAP_SIZES = balance.map.sizes as Record<MapSize, { width: number; height: number }>;

/** The dimensions for the options' map size (small when unset). */
export function mapDimensionsFor(options: NewGameOptions = {}): { width: number; height: number } {
  return MAP_SIZES[options.mapSize ?? 'small'];
}
