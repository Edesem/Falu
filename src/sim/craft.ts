/**
 * The quality of finished goods (design doc "Specialise or do a bit of everything"): skilled workers, an old workshop
 * and several working the same trade make better work. Like the cellar's wine (`vintage.ts`), stored goods are not told
 * apart: each famous product keeps one average quality, 0 (ordinary) to 1 (masterly), in `GameState.craft`.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { placedWorkers, workerOutputMultiplier } from './jobs';
import { BUILDING_SPECS, type BuildingKind } from './map';
import type { GameState, Villager, WorkJob } from './state';
import { sharedBuilding } from './workShare';

const C = balance.craft;

/** What the quality of a day's work is made of; every part and the whole run 0..1. */
export interface CraftDay {
  quality: number;
  skill: number;
  workshop: number;
  mates: number;
}

/** A building with no build day was there from the start: it counts as old. */
function age(state: GameState, v: Villager, job: WorkJob, kind: BuildingKind): number {
  const built = sharedBuilding(state, v, job, kind)?.built;
  return built ? Math.min(1, (state.day - built.day) / (C.ageYears * YEAR_DAYS)) : 1;
}

/** Today's work in one trade, each placed worker counting by how much they turn out. */
export function craftToday(state: GameState, job: WorkJob): CraftDay {
  const { placed } = placedWorkers(state, job);
  const kind = (Object.keys(BUILDING_SPECS) as BuildingKind[]).find((k) => BUILDING_SPECS[k].jobs?.[job])!;
  const weights = placed.map((v) => workerOutputMultiplier(state, v));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return { quality: 0, skill: 0, workshop: 0, mates: 0 };
  const average = (of: (v: Villager) => number) => placed.reduce((sum, v, i) => sum + of(v) * weights[i], 0) / total;
  const skill = average((v) => Math.min(1, (v.skills[job] ?? 0) / balance.work.maxSkill));
  const workshop = average((v) => age(state, v, job, kind));
  const mates = Math.min(1, (placed.length - 1) / (C.fullMates - 1));
  return { quality: C.skill * skill + C.workshopAge * workshop + C.mates * mates, skill, workshop, mates };
}

export function storedCraft(state: GameState, product: string): number {
  return state.craft?.[product] ?? 0;
}

/** Averages new goods into the stores' quality by amount. Call before they are added to the stores. */
export function blendCraft(state: GameState, product: string, amount: number, quality: number): void {
  if (amount <= 0) return;
  const stock = state.products[product] ?? 0;
  const kept = stock < 1 ? 0 : stock; // less than one says nothing of what comes next
  (state.craft ??= {})[product] = (storedCraft(state, product) * kept + quality * amount) / (kept + amount);
}

/** Call before bought goods are added to the stores: they take the stored quality, or are ordinary if none is left. */
export function blendBought(state: GameState, product: string): void {
  if ((state.products[product] ?? 0) < 1) delete state.craft?.[product];
}

export function craftWord(quality: number): string {
  return C.words[Math.min(C.words.length - 1, Math.floor(quality * C.words.length + 1e-9))];
}
