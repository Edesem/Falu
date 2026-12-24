/**
 * What the folk region does to the rules (design doc, Setting): how much each job brings in by season and how much
 * wood a winter's fires take. The numbers are `regions` in balance.json; a region or job not listed is unchanged.
 * (`regions.ts` is the unrelated polygon geometry for the lake and clay.)
 */
import balance from './balance.json';
import type { Season } from './calendar';
import type { GameState, WorkJob } from './state';

interface FolkRegionRules {
  /** Output factor per job and season; `'*'` covers every season. A job has either `'*'` or season entries. */
  yield?: Partial<Record<WorkJob, Partial<Record<Season | '*', number>>>>;
  /** Multiplier on the wood a house burns in winter. */
  heating?: number;
}

const TABLE = balance.regions as Record<string, FolkRegionRules>;

const WORK_NAMES: Partial<Record<WorkJob, string>> = {
  farmer: 'Farming',
  fisher: 'Fishing',
  woodcutter: 'Woodcutting',
  miner: 'Stone breaking',
  gatherer: 'Gathering',
};

const rulesOf = (state: GameState) => (state.folkRegion === undefined ? undefined : TABLE[state.folkRegion]);

export function folkRegionYield(state: GameState, job: WorkJob, season: Season): number {
  const bySeason = rulesOf(state)?.yield?.[job];
  return bySeason?.['*'] ?? bySeason?.[season] ?? 1;
}

export function folkRegionHeating(state: GameState): number {
  return rulesOf(state)?.heating ?? 1;
}

const change = (factor: number) => `${Math.round(Math.abs(factor - 1) * 100)}% ${factor > 1 ? 'more' : 'less'}`;

/** What living in a region changes, one line each. Without `land`, only the craft bonuses, which go by the location alone. */
export function folkRegionEffects(name: string, { land = true } = {}): string[] {
  const { yield: jobs = {}, heating = 1 }: FolkRegionRules = (land && TABLE[name]) || {};
  const lines = Object.entries(jobs).map(([job, bySeason]) => {
    const parts = Object.entries(bySeason).map(([season, f]) => (season === '*' ? change(f) : `${change(f)} in ${season}`));
    return `${WORK_NAMES[job as WorkJob] ?? job}: ${parts.join(', ')}`;
  });
  if (heating !== 1) lines.push(`Winter fires: ${change(heating)} wood`);
  const recipes = balance.workshops as Record<string, { outputs: Record<string, number>; regionBonus?: Record<string, number> }>;
  for (const { outputs, regionBonus } of Object.values(recipes)) {
    const k = regionBonus?.[name];
    if (k === undefined || k === 1) continue;
    for (const id of Object.keys(outputs)) {
      const product = (balance.products as Record<string, { name: string }>)[id]?.name ?? id;
      lines.push(`${product.charAt(0).toUpperCase()}${product.slice(1)}: ${change(k)} from each batch`);
    }
  }
  return lines;
}
