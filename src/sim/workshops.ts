/**
 * Products and workshops, driven by `balance.json`:
 *
 * - `products.<id>`: a good made by a chain (`name`, `spoilagePerDay`, `shown` in the stock bar, `learnedWith`
 *   the Know-how node that makes it appear). Stocks live in `state.products`; the basic resources stay in `state.resources`.
 * - `workshops.<job>`: what one batch of that job's work eats and makes (`inputs`, `outputs`, ids of resources or products).
 *   How many batches a worker does a day is `jobs.<job>.perDay` (by season) times the worker's output multiplier,
 *   so skill, age and family trade count as for any job. Places come from the workshop building's `jobs` in `buildings`.
 */
import balance from './balance.json';
import { storageCap } from './building';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { calendarOf } from './calendar';
import { fonoCanHeat } from './winter';
import { canWork, JOB_SPECS, workerOutputMultiplier } from './jobs';
import type { GameState, Resource, WorkJob } from './state';

export interface ProductDef {
  name: string;
  spoilagePerDay: number;
  /** Shown in the stock bar once learned; false for intermediates, which only show in the workshop card. */
  shown?: boolean;
  /** The Know-how node that makes the product appear. */
  learnedWith?: string;
}
export interface Recipe {
  inputs: Record<string, number>;
  outputs: Record<string, number>;
}
export interface WorkshopStatus {
  /** Working-age workers in the job. */
  workers: number;
  /** Batches they would make today with all the inputs and room they wish for. */
  wanted: number;
  /** Batches the stores allow today. */
  batches: number;
  /** Why they do less than wanted, in words for the workshop card. */
  reason?: string;
}
export interface WorkshopDay {
  used: Record<string, number>;
  made: Record<string, number>;
  status: Record<string, WorkshopStatus>;
}

// Read live (not copied) so the data stays the single source of truth.
export const productDefs = (): Record<string, ProductDef> => balance.products as Record<string, ProductDef>;
export const recipes = (): Record<string, Recipe> => balance.workshops as Record<string, Recipe>;

export function isProduct(id: string): boolean {
  return Object.hasOwn(productDefs(), id);
}
export function isWorkshopJob(job: string): boolean {
  return Object.hasOwn(recipes(), job);
}
export function goodName(id: string): string {
  return productDefs()[id]?.name ?? id;
}

/** How much of a resource or product the village holds. */
export function stockOf(state: GameState, id: string): number {
  return (isProduct(id) ? state.products[id] : state.resources[id as Resource]) ?? 0;
}
export function addStock(state: GameState, id: string, amount: number): void {
  if (isProduct(id)) state.products[id] = (state.products[id] ?? 0) + amount;
  else state.resources[id as Resource] += amount;
}

/** The products in the stock bar: learned, not intermediates, and no more than `productLimits.shown`. */
export function visibleProducts(state: GameState): string[] {
  return Object.entries(productDefs())
    .filter(([, d]) => d.shown !== false && d.learnedWith !== undefined && state.progression.taken.includes(d.learnedWith))
    .map(([id]) => id)
    .slice(0, balance.productLimits.shown);
}

/** How much faster a region's workshops are: `balance.workshopRegionBonus.<job>.output` where the village's region name contains `region`. */
export function regionBonus(state: GameState, job: string): number {
  const bonus = (balance.workshopRegionBonus as Record<string, { region: string; output: number }>)[job];
  return bonus && state.location.includes(bonus.region) ? bonus.output : 1;
}

/**
 * Plays out the day's workshops against `avail` (stocks including the day's other work; changed in place, so a
 * later workshop takes what an earlier one made). Workshops run in the order of `balance.workshops`.
 */
export function planWorkshops(state: GameState, avail: Record<string, number>): WorkshopDay {
  const { season } = calendarOf(state.day);
  const cap = storageCap(state);
  const out: WorkshopDay = { used: {}, made: {}, status: {} };
  for (const [job, recipe] of Object.entries(recipes())) {
    const workers = state.villagers.filter((v) => v.job === job && canWork(v));
    // Wool is spun at the fonó's fire: in winter only while it can be kept warm.
    const cold = job === 'woolSpinner' && season === 'winter' && workers.length > 0 && !fonoCanHeat(state);
    const perDay = cold ? 0 : (JOB_SPECS[job as WorkJob]?.perDay[season] ?? 0);
    const wanted = workers.reduce((sum, v) => sum + perDay * workerOutputMultiplier(state, v), 0) * regionBonus(state, job);
    let batches = wanted;
    let reason: string | undefined = workers.length > 0 && perDay === 0 ? (cold ? 'the fonó is cold' : 'nothing to do in this season') : undefined;
    for (const [id, per] of Object.entries(recipe.inputs)) {
      const can = (avail[id] ?? 0) / per;
      if (can + 1e-9 < batches) {
        batches = Math.max(0, can);
        reason = `no ${goodName(id).toLowerCase()}`;
      }
    }
    for (const [id, per] of Object.entries(recipe.outputs)) {
      const room = (cap - (avail[id] ?? 0)) / per;
      if (room + 1e-9 < batches) {
        batches = Math.max(0, room);
        reason = `the store is full of ${goodName(id).toLowerCase()}`;
      }
    }
    for (const [id, per] of Object.entries(recipe.inputs)) {
      avail[id] = (avail[id] ?? 0) - per * batches;
      out.used[id] = (out.used[id] ?? 0) + per * batches;
    }
    for (const [id, per] of Object.entries(recipe.outputs)) {
      avail[id] = (avail[id] ?? 0) + per * batches;
      out.made[id] = (out.made[id] ?? 0) + per * batches;
    }
    out.status[job] = { workers: workers.length, wanted, batches, ...(batches + 1e-9 < wanted || (workers.length > 0 && wanted === 0) ? { reason } : {}) };
  }
  return out;
}

/** The workshop jobs a building kind offers places in. */
export function workshopJobsOf(kind: BuildingKind): string[] {
  return Object.keys(BUILDING_SPECS[kind].jobs ?? {}).filter(isWorkshopJob);
}

/** Stocks of everything the workshops touch, plus any extra the day brings in. */
export function workshopStocks(state: GameState, extra: Partial<Record<string, number>> = {}): Record<string, number> {
  const avail: Record<string, number> = {};
  for (const r of Object.values(recipes())) {
    for (const id of [...Object.keys(r.inputs), ...Object.keys(r.outputs)]) avail[id] = stockOf(state, id) + (extra[id] ?? 0);
  }
  return avail;
}

/** Today's work in one workshop as the card shows it, from what the stores hold now. */
export function workshopStatus(state: GameState, job: string): WorkshopStatus {
  return planWorkshops(state, workshopStocks(state)).status[job] ?? { workers: 0, wanted: 0, batches: 0 };
}

/** Runs the day's workshops, taking inputs from the stores and putting outputs into them. */
export function runWorkshops(state: GameState): void {
  const { used, made } = planWorkshops(state, workshopStocks(state));
  for (const [id, n] of Object.entries(used)) addStock(state, id, -n);
  for (const [id, n] of Object.entries(made)) addStock(state, id, n);
}

/** What a day's spoilage takes from each product (the leftover stock times its own rate). */
export function productSpoilage(stock: number, id: string): number {
  return stock * (productDefs()[id]?.spoilagePerDay ?? 0);
}
export function spoilProducts(state: GameState): void {
  for (const id of Object.keys(state.products)) state.products[id] -= productSpoilage(state.products[id], id);
}
