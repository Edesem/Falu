import balance from './balance.json';
import { SEASONS, YEAR_DAYS } from './calendar';
import { storageCap } from './building';
import { recoveryBonus } from './cultures';
import { BUILDING_SPECS } from './map';
import { gatherable, regrowthPerDay } from './nodes';
import { dayYield, workerOutputMultiplier } from './jobs';
import type { GameState } from './state';

/** How the forest around the woodcutters' huts is doing. */
export interface ForestOutlook {
  /** Wood in the trees that can be cut now, within reach of a finished hut. */
  stock: number;
  /** Stumps and saplings in reach that are not cuttable yet. */
  growing: number;
  /** About what those trees regrow in a year. */
  regrowPerYear: number;
  /** About what the working woodcutters take in a year. */
  cutPerYear: number;
  /** Whether the cutters take more than grows back. */
  shrinking: boolean;
  /** Seasons the wood in reach lasts at the present pace; Infinity when it is not shrinking. */
  seasonsLeft: number;
}


/** The woodcutter huts' surroundings in numbers; null with no finished hut. Estimates, not promises: the real cut depends on the season and the stores. */
export function forestOutlook(state: GameState, hutId?: number): ForestOutlook | null {
  const all = state.buildings.filter((b) => b.kind === 'woodcutterHut' && b.done);
  const huts = hutId === undefined ? all : all.filter((b) => b.id === hutId);
  if (!huts.length) return null;
  const radius = BUILDING_SPECS.woodcutterHut.radius ?? balance.orders.searchRadius;
  const rate = regrowthPerDay(state);
  let stock = 0;
  let growing = 0;
  let regrow = 0;
  for (const n of state.nodes) {
    if (n.kind !== 'tree' || !huts.some((b) => Math.hypot(n.x - b.x, n.y - b.y) <= radius)) continue;
    if (gatherable(state, n)) stock += n.amount;
    else growing++;
    if (n.amount < balance.nodes.tree.amount) regrow += rate(n);
  }
  // Each worker's yearly cut, with skill and hardship, shared out between the huts.
  const perDay = SEASONS.reduce((sum, season) => sum + dayYield(state, 'woodcutter', season), 0) / SEASONS.length;
  const crew = state.villagers.filter((v) => v.job === 'woodcutter').reduce((sum, v) => sum + workerOutputMultiplier(state, v), 0) / (1 + recoveryBonus(state)); // the spring recovery does not last the year
  const regrowPerYear = regrow * YEAR_DAYS;
  // Nobody cuts while the wood store is full (see dailyProduction), so the outlook then shows no pressure.
  const storesFull = state.resources.wood >= storageCap(state);
  const cutPerYear = storesFull ? 0 : ((crew * perDay) / all.length) * huts.length * YEAR_DAYS;
  const shrinking = cutPerYear > regrowPerYear;
  const seasonsLeft = shrinking ? stock / ((cutPerYear - regrowPerYear) / 4) : Infinity;
  return { stock, growing, regrowPerYear, cutPerYear, shrinking, seasonsLeft };
}

/** A line for the season summary when the woodcutters are using up the forest around a hut; null when all is well (or nobody is cutting). The worst hut speaks. */
export function forestNote(state: GameState): string | null {
  const outlooks = state.buildings
    .filter((b) => b.kind === 'woodcutterHut' && b.done)
    .map((b) => forestOutlook(state, b.id)!)
    .filter((o) => o.cutPerYear > 0);
  if (outlooks.length && outlooks.every((o) => o.stock <= 0)) return 'The woodcutters have run out of trees to cut nearby. Plant saplings, or build a hut by another wood.';
  const worst = outlooks.filter((o) => o.shrinking).sort((a, b) => a.seasonsLeft - b.seasonsLeft)[0];
  if (!worst) return null;
  const seasons = Math.max(1, Math.round(worst.seasonsLeft));
  return `The woodcutters take more than the forest grows back: the wood near the hut will last about ${seasons} ${seasons === 1 ? 'season' : 'seasons'}. Planting saplings keeps it going.`;
}
