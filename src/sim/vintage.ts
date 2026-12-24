/**
 * The age of the vines (design doc "Changing direction is allowed, it just takes time"): wine from a new vineyard is
 * poor for `balance.vineyard.matureYears` years. Poor wine sells for `youngPrice` of the price and earns no fame.
 * Stored wine is not told apart: the cellar keeps one average quality (`GameState.wineQuality`), set as wine is made.
 * Bought wine takes the cellar's; an emptied cellar has none left to give.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { storedCraft } from './craft';
import { placedWorkers } from './jobs';
import type { Building } from './map';
import type { GameState, Villager } from './state';
import { sharedPlace } from './workShare';

const V = balance.vineyard;
/** Averaging by amount leaves rounding error, which must not cost a village its fame. */
const ROUNDING = 1e-9;

/** How long after it is built a planting is grown: an orchard's trees sooner than a vineyard's vines. */
const matureDays = (b: Building) => (b.kind === 'orchard' ? balance.orchard.matureYears : V.matureYears) * YEAR_DAYS;

/** A vineyard or orchard the village started with has no build day: it is old. */
export function isMature(state: GameState, b: Building): boolean {
  return b.done && (b.built === undefined || state.day - b.built.day >= matureDays(b));
}

/** Days until this planting is grown; 0 once it is. */
export function daysToMature(state: GameState, b: Building): number {
  return isMature(state, b) ? 0 : b.built!.day + matureDays(b) - state.day;
}

/** The share of a full crop this grower's trees bear: young trees give less, not worse, fruit. */
export function orchardYield(state: GameState, v: Villager): number {
  const orchard = sharedPlace(state, v, 'fruitGrower', 'orchard')?.building;
  return orchard && !isMature(state, orchard) ? balance.orchard.youngYield : 1;
}

/** The share (0..1) of the vintners standing among mature vines; with no vintners, whether the village has any. */
export function vineQuality(state: GameState): number {
  const { placed } = placedWorkers(state, 'vintner');
  const worked = placed.map((v) => sharedPlace(state, v, 'vintner', 'vineyard')?.building).filter((b) => b !== undefined);
  if (worked.length === 0) return state.buildings.some((b) => b.kind === 'vineyard' && isMature(state, b)) ? 1 : 0;
  return worked.filter((b) => isMature(state, b)).length / worked.length;
}

/** The quality (0..1) of the wine in the cellar; until any has been made, that of the vines worked today. */
export function wineQuality(state: GameState): number {
  return state.wineQuality ?? vineQuality(state);
}

/** Averages wine going into the cellar (newly made unless told otherwise) by amount. Call before it is added to the stores. */
export function cellarWine(state: GameState, amount: number, quality = vineQuality(state)): void {
  if (amount <= 0) return;
  const stock = state.products.wine ?? 0;
  state.wineQuality = (wineQuality(state) * stock + quality * amount) / (stock + amount);
}

/** Call before bought wine is added to the stores: it takes the cellar's quality, or if that is empty, the vines' today. */
export function cellarBoughtWine(state: GameState): void {
  if ((state.products.wine ?? 0) < 1) delete state.wineQuality; // less than a barrel says nothing of what comes next
  state.wineQuality = wineQuality(state);
}

/** The cellar quality in whole percent, rounded down so it never reads as good enough for fame when it is not. */
export function winePercent(state: GameState): number {
  return Math.floor((wineQuality(state) + ROUNDING) * 100);
}

/** Whether the village's stock of this product is good enough to be talked of (and to win prizes). */
export function goodEnoughForFame(state: GameState, product: string): boolean {
  return product !== 'wine' || wineQuality(state) >= V.fameQuality - ROUNDING;
}

/** The same for what is made today, which for wine goes by the vines being worked, not by the cellar. */
export function goodBatchForFame(state: GameState, product: string): boolean {
  return product !== 'wine' || vineQuality(state) >= V.fameQuality;
}

/** Sell-price multiplier for the quality of a product. */
export function qualitySellFactor(state: GameState, product: string): number {
  const vines = product === 'wine' ? V.youngPrice + (1 - V.youngPrice) * wineQuality(state) : 1;
  return vines * (1 + balance.craft.priceBonus * storedCraft(state, product));
}
