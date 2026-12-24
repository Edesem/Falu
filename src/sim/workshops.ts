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
import { fonoWarmToday, JOB_SPECS, placedWorkers, workerOutputMultiplier } from './jobs';
import { BUILDING_LABELS } from './buildingLabels';
import { craftBonus } from './cultures';
import { blendCraft, craftToday } from './craft';
import { recordBatch } from './fame';
import { cellarWine, goodBatchForFame, orchardYield } from './vintage';
import { dailyFoodNeed, dailyHeatingNeed } from './needs';
import type { GameState, Resource, WorkJob, Villager } from './state';

export interface ProductDef {
  name: string;
  spoilagePerDay: number;
  /** Shown in the stock bar once learned; false for intermediates, which only show in the workshop card. */
  shown?: boolean;
  /** The Know-how node that makes the product appear. */
  learnedWith?: string;
  /** Food one unit is worth when the village has none left to eat (see `eatProducts`); absent for goods nobody eats. */
  foodValue?: number;
  /** A finished good that can earn fame (see `fame.ts`). */
  famous?: boolean;
  /** The job of the people who make it; families of this trade are drawn to a village famous for it. */
  trade?: string;
  /** Units sold that make one fame point, for goods sold in bulk; `balance.fame.salesPerPoint` otherwise. */
  salesPerPoint?: number;
}
export interface Recipe {
  inputs: Record<string, number>;
  outputs: Record<string, number>;
  /** A building that must stand finished for the work to make anything (the vintners' press house). */
  requires?: BuildingKind;
  /** Region name -> multiplier on the outputs: the land makes this chain cheaper there (design doc "Specialise or do a bit of everything"). */
  regionBonus?: Record<string, number>;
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

/** Whether the village has learned what it takes to make a product. */
export function hasLearned(state: GameState, id: string): boolean {
  const node = productDefs()[id]?.learnedWith;
  return node !== undefined && state.progression.taken.includes(node);
}

/**
 * The products in the stock bar and at the market: learned and not intermediates. Never cut to fit: the balance test
 * keeps the data within `productLimits.shown`, so no learned product is hidden or untradeable.
 */
export function visibleProducts(state: GameState): string[] {
  return Object.entries(productDefs())
    .filter(([id, d]) => d.shown !== false && hasLearned(state, id))
    .map(([id]) => id);
}

/** What one batch of `job` makes in this village: the recipe's outputs, more where the region or the village's craft favours it. */
export function outputsOf(state: GameState, recipe: Recipe, job: WorkJob): Record<string, number> {
  const k = (recipe.regionBonus?.[state.location] ?? 1) * craftBonus(state, job);
  return k === 1 ? recipe.outputs : Object.fromEntries(Object.entries(recipe.outputs).map(([id, n]) => [id, n * k]));
}

/** What the families need today, which no workshop takes: the meals and the fires, with the reason the card gives. */
const HELD_BACK: Partial<Record<string, { need: (state: GameState) => number; reason: string }>> = {
  food: { need: dailyFoodNeed, reason: 'the food is needed for meals' },
  wood: { need: dailyHeatingNeed, reason: 'the wood is needed for the fires' },
};

/**
 * Plays out the day's workshops against `avail` (stocks including the day's other work; changed in place, so a
 * later workshop takes what an earlier one made). Workshops run in the order of `balance.workshops`.
 * `fonoWarm` is the day's answer from `fonoWarmToday`, passed once the day's wood is already in the stores.
 */
export function planWorkshops(state: GameState, avail: Record<string, number>, fonoWarm?: boolean): WorkshopDay {
  const { season } = calendarOf(state.day);
  const cap = storageCap(state);
  const out: WorkshopDay = { used: {}, made: {}, status: {} };
  for (const [job, recipe] of Object.entries(recipes())) {
    const { workers, placed } = placedWorkers(state, job as WorkJob);
    // Wool is spun at the fonó's fire: in winter only while it can be kept warm.
    const cold = job === 'woolSpinner' && season === 'winter' && workers.length > 0 && !(fonoWarm ?? fonoWarmToday(state));
    const perDay = cold ? 0 : (JOB_SPECS[job as WorkJob]?.perDay[season] ?? 0);
    const yieldOf = (v: Villager) => (job === 'fruitGrower' ? orchardYield(state, v) : 1);
    const wanted = placed.reduce((sum, v) => sum + perDay * workerOutputMultiplier(state, v) * yieldOf(v), 0);
    let batches = wanted;
    let reason: string | undefined;
    if (workers.length > 0 && placed.length === 0) reason = 'no workshop';
    else if (workers.length > 0 && perDay === 0) reason = cold ? 'the fonó is cold' : 'nothing to do in this season';
    if (recipe.requires && !state.buildings.some((b) => b.done && b.kind === recipe.requires)) {
      batches = 0;
      if (workers.length > 0) reason = `no ${BUILDING_LABELS[recipe.requires].toLowerCase()}`;
    }
    for (const [id, per] of Object.entries(recipe.inputs)) {
      const held = HELD_BACK[id];
      const stock = avail[id] ?? 0;
      const can = Math.max(0, stock - (held?.need(state) ?? 0)) / per;
      if (can + 1e-9 < batches) {
        // Short outright, or only because the families' share is set aside.
        reason = held && stock / per + 1e-9 >= batches ? held.reason : `no ${goodName(id).toLowerCase()}`;
        batches = Math.max(0, can);
      }
    }
    const outputs = outputsOf(state, recipe, job as WorkJob);
    for (const [id, per] of Object.entries(outputs)) {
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
    for (const [id, per] of Object.entries(outputs)) {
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
export function runWorkshops(state: GameState, fonoWarm?: boolean): void {
  const { used, made, status } = planWorkshops(state, workshopStocks(state), fonoWarm);
  for (const [id, n] of Object.entries(used)) addStock(state, id, -n);
  cellarWine(state, made.wine ?? 0);
  const quality: Record<string, number> = {};
  for (const [job, st] of Object.entries(status)) {
    if (st.batches <= 0) continue;
    const work = craftToday(state, job as WorkJob).quality;
    for (const id of Object.keys(recipes()[job].outputs)) {
      quality[id] = work;
      if (productDefs()[id]?.famous) blendCraft(state, id, made[id], work);
    }
  }
  for (const [id, n] of Object.entries(made)) addStock(state, id, n);
  // Fame: a workshop that worked today made its product (so it is not forgotten); a full batch, with nothing short, earns a point.
  for (const [job, st] of Object.entries(status)) {
    if (st.batches <= 0) continue;
    for (const id of Object.keys(recipes()[job].outputs)) recordBatch(state, id, st.reason === undefined && goodBatchForFame(state, id), quality[id]);
  }
}

/** What a day's spoilage takes from each product (the leftover stock times its own rate). */
export function productSpoilage(stock: number, id: string): number {
  return stock * (productDefs()[id]?.spoilagePerDay ?? 0);
}
/**
 * What a shortfall of food would eat from the products that count as food (`foodValue`, e.g. cheese), once the plain
 * food has run out: units per product, taken from `avail` in the order of `balance.products`, and only from products
 * the village has learned (the ones it can see in the stock bar).
 */
export function productsEaten(state: GameState, shortfall: number, avail: Record<string, number>): Record<string, number> {
  const eaten: Record<string, number> = {};
  let left = shortfall;
  for (const [id, def] of Object.entries(productDefs())) {
    if (left <= 1e-9) break;
    if (!def.foodValue || !(def.learnedWith && state.progression.taken.includes(def.learnedWith))) continue;
    const take = Math.min(Math.max(0, avail[id] ?? 0), left / def.foodValue);
    if (take <= 0) continue;
    eaten[id] = take;
    left -= take * def.foodValue;
  }
  return eaten;
}
/** Less than this of a product is a rounding leftover, not something worth telling the player was eaten. */
export const CRUMB = 1e-6;
/** Feeds the hungry from those products, noting in `ate` which; returns the food-worth eaten. `heatAndFeed` calls it for each family's shortfall, longest hardship first. */
export function eatProducts(state: GameState, shortfall: number, ate?: Set<string>): number {
  let worth = 0;
  for (const [id, n] of Object.entries(productsEaten(state, shortfall, state.products))) {
    addStock(state, id, -n);
    if (n > CRUMB) ate?.add(id);
    worth += n * (productDefs()[id].foodValue ?? 0);
  }
  return worth;
}
export function spoilProducts(state: GameState): void {
  for (const id of Object.keys(state.products)) state.products[id] -= productSpoilage(state.products[id], id);
}
