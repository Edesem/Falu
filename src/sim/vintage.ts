/**
 * The age of the vines (design doc "Changing direction is allowed, it just takes time"): wine from a new vineyard is
 * poor for `balance.vineyard.matureYears` years. Poor wine sells for `youngPrice` of the price and earns no fame.
 * Stored wine is not told apart: it is judged by the vines being worked today.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { placedWorkers } from './jobs';
import type { Building } from './map';
import type { GameState } from './state';
import { sharedPlace } from './workShare';

const V = balance.vineyard;

/** A vineyard the village started with has no build day: its vines are old. */
export function isMature(state: GameState, b: Building): boolean {
  return b.done && (b.built === undefined || state.day - b.built.day >= V.matureYears * YEAR_DAYS);
}

/** Days until this vineyard's vines are mature; 0 once they are. */
export function daysToMature(state: GameState, b: Building): number {
  return isMature(state, b) ? 0 : b.built!.day + V.matureYears * YEAR_DAYS - state.day;
}

/** The share (0..1) of the vintners standing among mature vines; with no vintners, whether the village has any. */
export function wineQuality(state: GameState): number {
  const { placed } = placedWorkers(state, 'vintner');
  const worked = placed.map((v) => sharedPlace(state, v, 'vintner', 'vineyard')?.building).filter((b) => b !== undefined);
  if (worked.length === 0) return state.buildings.some((b) => b.kind === 'vineyard' && isMature(state, b)) ? 1 : 0;
  return worked.filter((b) => isMature(state, b)).length / worked.length;
}

/** Whether what the village makes of this product today is good enough to be talked of (and to win prizes). */
export function goodEnoughForFame(state: GameState, product: string): boolean {
  return product !== 'wine' || wineQuality(state) >= V.fameQuality;
}

/** Sell-price multiplier for the quality of a product. */
export function qualitySellFactor(state: GameState, product: string): number {
  return product === 'wine' ? V.youngPrice + (1 - V.youngPrice) * wineQuality(state) : 1;
}
