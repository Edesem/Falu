import start from './start.json';
import type { TerrainStyle } from './terrain';
import type { Culture } from './state';

export type TerrainChoice = 'flat' | 'rolling' | 'hilly';
export type WoodsChoice = 'sparse' | 'normal' | 'thick';

/** What a player picks when founding a village. A missing field is left to the seed (random). */
export interface NewGameOptions {
  /** The founding family's culture. */
  culture?: Culture;
  /** Index into `REGIONS`: where the village lies. */
  region?: number;
  terrain?: TerrainChoice;
  woods?: WoodsChoice;
  /** Cozy mode: shortages slow things down but nobody leaves. */
  cozy?: boolean;
}

/** The places a village can lie between ("Between A and B"). */
export const REGIONS: string[] = start.regionPairs.map(([a, b]) => `Between ${a} and ${b}`);

export const TERRAIN_STYLES: Record<TerrainChoice, TerrainStyle> = {
  flat: { relief: 0.3, hillCount: 0 },
  rolling: {},
  hilly: { relief: 1.5, hillCount: 1.8 },
};

export const WOODS_STYLES: Record<WoodsChoice, TerrainStyle> = {
  sparse: { coverRange: [0, 0.3] },
  normal: {},
  thick: { coverRange: [0.6, 1] },
};

/** The map style for the options' terrain and woods; empty when neither is chosen. */
export function terrainStyleFor(options: NewGameOptions = {}): TerrainStyle {
  return { ...TERRAIN_STYLES[options.terrain ?? 'rolling'], ...WOODS_STYLES[options.woods ?? 'normal'] };
}
