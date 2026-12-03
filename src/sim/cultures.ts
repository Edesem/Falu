import balance from './balance.json';
import { buildingCost } from './building';
import type { BuildingKind, HouseOptions } from './map';
import { activeFamilies, familyOf, type Culture, type GameState, type Resources } from './state';

const C = balance.cultures;
export const CULTURES: Culture[] = ['hungarian', 'romanian', 'roma', 'saxon'];

export function cultureMix(state: GameState): Record<Culture, number> {
  const mix = { hungarian: 0, romanian: 0, roma: 0, saxon: 0 };
  for (const v of state.villagers) mix[familyOf(state, v).culture] += 1;
  const n = state.villagers.length || 1;
  for (const c of CULTURES) mix[c] /= n;
  return mix;
}

export function canClaim(state: GameState, culture: Culture): boolean {
  return cultureMix(state)[culture] >= C.identityShare - 1e-9;
}

export function claimIdentity(state: GameState, culture: Culture): string | null {
  if (!canClaim(state, culture)) return `At least ${C.identityShare * 100}% of villagers must share this culture`;
  state.identity = culture;
  return null;
}

export interface Perks {
  /** Fraction off building costs (Saxon neighbourhood help). */
  saxonBuild: number;
  /** 0 = no spoilage (Saxon church store), 1 = normal. */
  spoilageFactor: number;
  /** A Roma clay digger makes bricks: houses need less clay. */
  romaBricks: boolean;
}

export function activePerks(state: GameState): Perks {
  const saxons = activeFamilies(state).filter((f) => f.culture === 'saxon').length;
  const saxonStrength = state.identity === 'saxon' || saxons >= C.saxonFamiliesForPerks ? 1 : saxons > 0 ? 0.5 : 0;
  // A single Saxon family gives the build discount at half strength but cannot keep a church store.
  return {
    saxonBuild: saxonStrength === 1 ? C.saxonBuildDiscount : 0,
    spoilageFactor: saxonStrength === 1 ? 0 : 1,
    romaBricks: state.villagers.some((v) => v.job === 'clayDigger' && familyOf(state, v).culture === 'roma'),
  };
}

export function effectiveBuildingCost(state: GameState, kind: BuildingKind, house?: HouseOptions): Partial<Resources> {
  const cost = buildingCost(kind, house);
  const perks = activePerks(state);
  if (kind === 'house' && perks.romaBricks && cost.clay) cost.clay = Math.round(cost.clay * (1 - C.romaBrickClayDiscount));
  if (perks.saxonBuild) {
    for (const r of Object.keys(cost) as (keyof Resources)[]) cost[r] = Math.round(cost[r]! * (1 - perks.saxonBuild));
  }
  return cost;
}
