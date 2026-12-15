import balance from './balance.json';
import start from './start.json';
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
}

/** The places a village can lie between ("Between A and B"). */
export const REGIONS: string[] = start.regionPairs.map(([a, b]) => `Between ${a} and ${b}`);

export const TERRAIN_STYLES = balance.map.styles.terrain as Record<TerrainChoice, TerrainStyle>;
export const WOODS_STYLES = balance.map.styles.woods as Record<WoodsChoice, TerrainStyle>;

const WATER_STYLES = balance.map.styles.water as {
  lake: Record<LakeChoice, string>;
  rivers: Record<RiversChoice, number>;
  creeks: Record<CreeksChoice, number>;
};

/** The map style for the options' terrain and woods; a choice left unset (random) leaves the seed's own roll. */
export function terrainStyleFor(options: NewGameOptions = {}): TerrainStyle {
  const water: Partial<WaterPlan> = {};
  if (options.lake) water.lakeClass = balance.map.lake.classes.findIndex((c) => c.name === WATER_STYLES.lake[options.lake!]);
  if (options.rivers) water.rivers = WATER_STYLES.rivers[options.rivers];
  if (options.creeks) water.creeks = WATER_STYLES.creeks[options.creeks];
  return {
    ...(Object.keys(water).length ? { water } : {}),
    ...(options.terrain ? TERRAIN_STYLES[options.terrain] : {}),
    ...(options.woods ? WOODS_STYLES[options.woods] : {}),
  };
}

/** The map sizes in world units; small is the original map. */
export const MAP_SIZES = balance.map.sizes as Record<MapSize, { width: number; height: number }>;

/** The dimensions for the options' map size (small when unset). */
export function mapDimensionsFor(options: NewGameOptions = {}): { width: number; height: number } {
  return MAP_SIZES[options.mapSize ?? 'small'];
}
