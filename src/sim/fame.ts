/**
 * Fame per product (design doc "Specialise or do a bit of everything", decision 4). A village earns fame points for
 * each finished product (`balance.products.<id>.famous`): a day's full batch, every few units sold at market, and a
 * festival prize. Points give a level 0..5 (`balance.fame.levels`), which raises market prices, draws newcomers of
 * that trade and adds festival points. Fame decays slowly once the product is no longer made.
 *
 * From other code: read `fameLevel(state, id)` (0..5) or `fameProgress`; raise it with `addFame(state, id, points)`.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { craftBonus } from './cultures';
import { addLog, type GameState, type WorkJob } from './state';
import { goodName, productDefs } from './workshops';

const F = balance.fame;
const LEVELS = F.levels;
export const MAX_FAME_LEVEL = LEVELS.length;

/** What a product's fame is made of; stored in `GameState.fame`. */
export interface FameRecord {
  points: number;
  /** The highest level the village has reached: fame never falls more than one level below it. */
  peak: number;
  /** The last day the product was made (or, if it never was, fame was first won). */
  lastMade?: number;
  /** Units sold that have not yet made a point. */
  sold: number;
}

/** The products that can be famous: the finished goods, not the intermediates. */
export function fameProducts(): string[] {
  return Object.entries(productDefs())
    .filter(([, d]) => d.famous)
    .map(([id]) => id);
}
const canBeFamous = (id: string) => productDefs()[id]?.famous === true;

/** Points needed in total for a level (0 for level 0). */
const threshold = (level: number) => (level <= 0 ? 0 : LEVELS[Math.min(level, MAX_FAME_LEVEL) - 1]);
const levelOf = (points: number) => LEVELS.filter((t) => points >= t).length;

function record(state: GameState, id: string): FameRecord {
  return ((state.fame ??= {})[id] ??= { points: 0, peak: 0, sold: 0 });
}

export function famePoints(state: GameState, id: string): number {
  return state.fame?.[id]?.points ?? 0;
}
export function fameLevel(state: GameState, id: string): number {
  return levelOf(famePoints(state, id));
}
export function fameName(level: number): string {
  return F.levelNames[Math.min(Math.max(level, 0), MAX_FAME_LEVEL)];
}

/** Level, points, and the points where this level starts and the next begins (`next` is absent at the top level). */
export function fameProgress(state: GameState, id: string): { level: number; points: number; from: number; next?: number } {
  const points = famePoints(state, id);
  const level = levelOf(points);
  return { level, points, from: threshold(level), next: level < MAX_FAME_LEVEL ? threshold(level + 1) : undefined };
}

/** Gives a product fame points. A level reached for the first time is told in the chronicle. */
export function addFame(state: GameState, id: string, points: number): void {
  if (!canBeFamous(id) || points <= 0) return;
  const r = record(state, id);
  const before = levelOf(r.points);
  // A village known for this craft wins its name faster, however the points are won.
  const trade = productDefs()[id].trade as WorkJob | undefined;
  r.points += points * (1 + (trade && craftBonus(state, trade) > 1 ? balance.cultures.village.fameBoost : 0));
  r.lastMade = Math.max(r.lastMade ?? 0, state.day); // fame won today (a sale, a prize) starts a new year of grace
  const level = levelOf(r.points);
  if (level > before) {
    r.peak = Math.max(r.peak, level);
    addLog(state, 'fame', `The village's ${goodName(id).toLowerCase()} is now ${fameName(level)} (fame ${level}).`, { chronicle: true });
  }
}

/** A day's work in a workshop: it was made today (resetting decay), and a full batch earns a point, up to double for fine work. */
export function recordBatch(state: GameState, id: string, full: boolean, quality = 0): void {
  if (!canBeFamous(id)) return;
  record(state, id).lastMade = state.day;
  if (full) addFame(state, id, F.batchPoints * (1 + quality));
}

/** Units sold at market: a point for every `salesPerPoint` (the product's own, or `balance.fame`'s), the rest carried towards the next. */
export function recordSale(state: GameState, id: string, qty: number): void {
  if (!canBeFamous(id) || qty <= 0) return;
  const r = record(state, id);
  const total = r.sold + qty;
  const per = productDefs()[id].salesPerPoint ?? F.salesPerPoint;
  r.sold = total % per;
  addFame(state, id, Math.floor(total / per));
}

/** A festival prize: the product was on the table at a festival of great score or better. */
export function recordPrize(state: GameState, id: string): void {
  addFame(state, id, F.prizePoints);
}

/** The slow loss: 5 points a season (call at each season's start) for a product not made for over a year, never below a level under the peak. */
export function decayFame(state: GameState): void {
  for (const r of Object.values(state.fame ?? {})) {
    if (r.points <= 0 || state.day - (r.lastMade ?? 0) <= F.decayAfterYears * YEAR_DAYS) continue;
    r.points = Math.max(threshold(Math.max(0, r.peak - 1)), r.points - F.decayPerSeason);
  }
}

/** Sell-price multiplier from a product's fame. */
export function fameSellFactor(state: GameState, id: string): number {
  return 1 + F.priceBonusPerLevel * fameLevel(state, id);
}

/** The finished products whose fame is at least `level`. */
export function famousTrades(state: GameState, level: number): string[] {
  return fameProducts().filter((id) => fameLevel(state, id) >= level);
}

/** The best fame level any product has: what the "most famous product" ambition reads. */
export function bestFameLevel(state: GameState): number {
  return Math.max(0, ...fameProducts().map((id) => fameLevel(state, id)));
}
