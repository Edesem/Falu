import balance from './balance.json';
import type { Season } from './calendar';
import type { Culture, WorkJob } from './state';

/**
 * The four folk regions the village lies between (design doc, Setting). Pure data and lookups:
 * the terrain ranges, yield modifiers, heating factor and neighbour culture weights all live in
 * balance.json under `regions`. (`regions.ts` is the unrelated polygon geometry for the lake and clay.)
 */
export const FOLK_REGION_IDS = ['mezoseg', 'kalotaszeg', 'szekelyfold', 'marosKukullo'] as const;
export type FolkRegionId = (typeof FOLK_REGION_IDS)[number];

export interface TerrainRanges {
  /** Share of the map that carries trees, drawn from [min, max]. */
  forestCover: [number, number];
  pondRadius: [number, number];
  clayRadius: [number, number];
  /** How much the ground rises and falls. */
  rise: [number, number];
  /** How high the hills around the map climb. */
  outerHills: [number, number];
}

export interface FolkRegionSpec {
  name: string;
  /** What is easy and hard to make here, for the start screen. */
  easy: string[];
  hard: string[];
  terrain: TerrainRanges;
  /** Output factor per job and season; `'*'` covers every season, a missing entry is 1. A job uses either `'*'` or season entries, never both. */
  yield: Partial<Record<WorkJob, Partial<Record<Season | '*', number>>>>;
  /** Multiplier on the wood houses burn in winter. */
  heating: number;
  /** Share of each culture among the neighbouring villages; read by the neighbours epic. */
  neighbours: Partial<Record<Culture, number>>;
}

export const FOLK_REGIONS = balance.regions as unknown as {
  /** No season's yield factor may fall below this. */
  minYield: number;
  /** Pairs of neighbouring regions a new game's location is blended from (story 2). */
  adjacent: [FolkRegionId, FolkRegionId][];
  table: Record<FolkRegionId, FolkRegionSpec>;
};

export function regionSpec(id: FolkRegionId): FolkRegionSpec {
  return FOLK_REGIONS.table[id];
}
