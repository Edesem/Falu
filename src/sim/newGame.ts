import balance from './balance.json';
import start from './start.json';
import type { TerrainStyle } from './terrain';
import type { Culture } from './state';

export type TerrainChoice = 'flat' | 'rolling' | 'hilly';
export type WoodsChoice = 'sparse' | 'normal' | 'thick';
export type MapSize = 'small' | 'medium' | 'large';

/** What a player picks when founding a village. A missing field is left to the seed (random). */
export interface NewGameOptions {
  /** The founding family's culture. */
  culture?: Culture;
  /** Index into `REGIONS`: where the village lies. */
  region?: number;
  terrain?: TerrainChoice;
  woods?: WoodsChoice;
  /** How big the map is; small (the default) is the original 100 x 75. */
  mapSize?: MapSize;
  /** Cozy mode: shortages slow things down but nobody leaves. */
  cozy?: boolean;
}

/** The places a village can lie between ("Between A and B"). */
export const REGIONS: string[] = start.regionPairs.map(([a, b]) => `Between ${a} and ${b}`);

export const TERRAIN_STYLES = balance.map.styles.terrain as Record<TerrainChoice, TerrainStyle>;
export const WOODS_STYLES = balance.map.styles.woods as Record<WoodsChoice, TerrainStyle>;

/** The map style for the options' terrain and woods; a choice left unset (random) leaves the seed's own roll. */
export function terrainStyleFor(options: NewGameOptions = {}): TerrainStyle {
  return {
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
