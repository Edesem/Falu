import balance from './balance.json';
import { SEASONS, YEAR_DAYS } from './calendar';
import { storageCap } from './building';
import { recoveryBonus } from './cultures';
import { BUILDING_SPECS } from './map';
import { gatherable } from './nodes';
import { dayYield, workerOutputMultiplier } from './jobs';
import type { GameState } from './state';
import { treeTraits } from './treeSpecies';

/** How the forest around the woodcutters' huts is doing. */
export interface ForestOutlook {
  /** Wood in the trees that can be cut now, within reach of a finished hut. */
  stock: number;
  /** Saplings in reach that are not cuttable yet. */
  growing: number;
  /** About what the working woodcutters take in a year. */
  cutPerYear: number;
  /** Seasons the wood in reach lasts at the present pace; Infinity when nobody is cutting. */
  seasonsLeft: number;
}


/** The woodcutter huts' surroundings in numbers; null with no finished hut. Estimates, not promises: the real cut depends on the season and the stores. */
export function forestOutlook(state: GameState, hutId?: number): ForestOutlook | null {
  const all = state.buildings.filter((b) => b.kind === 'woodcutterHut' && b.done);
  const huts = hutId === undefined ? all : all.filter((b) => b.id === hutId);
  if (!huts.length) return null;
  const radius = BUILDING_SPECS.woodcutterHut.radius ?? balance.orders.searchRadius;
  let stock = 0;
  let growing = 0;
  let work = 0; // the stock counted in oak: a faster-cut tree goes sooner
  for (const n of state.nodes) {
    if (n.kind !== 'tree' || !huts.some((b) => Math.hypot(n.x - b.x, n.y - b.y) <= radius)) continue;
    if (!gatherable(state, n)) growing++;
    else {
      stock += n.amount;
      work += n.amount / treeTraits(state.map, n).chopSpeed;
    }
  }
  // Each worker's yearly cut, with skill and hardship, shared out between the huts.
  const perDay = SEASONS.reduce((sum, season) => sum + dayYield(state, 'woodcutter', season), 0) / SEASONS.length;
  const crew = state.villagers.filter((v) => v.job === 'woodcutter').reduce((sum, v) => sum + workerOutputMultiplier(state, v), 0) / (1 + recoveryBonus(state)); // the spring recovery does not last the year
  // Nobody cuts while the wood store is full (see dailyProduction), so the outlook then shows no pressure.
  const storesFull = state.resources.wood >= storageCap(state);
  const speed = work > 0 ? stock / work : 1;
  const cutPerYear = storesFull ? 0 : ((crew * perDay * speed) / all.length) * huts.length * YEAR_DAYS;
  const seasonsLeft = cutPerYear > 0 ? stock / (cutPerYear / 4) : Infinity;
  return { stock, growing, cutPerYear, seasonsLeft };
}

/** A line for the season summary when the woodcutters are close to clearing the forest around a hut; null when all is well (or nobody is cutting). The worst hut speaks. */
export function forestNote(state: GameState): string | null {
  const outlooks = state.buildings
    .filter((b) => b.kind === 'woodcutterHut' && b.done)
    .map((b) => forestOutlook(state, b.id)!)
    .filter((o) => o.cutPerYear > 0);
  if (outlooks.length && outlooks.every((o) => o.stock <= 0)) return 'The woodcutters have run out of trees to cut nearby. Plant saplings, or build a hut by another wood.';
  const worst = outlooks.filter((o) => o.stock > 0 && o.seasonsLeft <= balance.nodes.tree.warnSeasons).sort((a, b) => a.seasonsLeft - b.seasonsLeft)[0];
  // A cleared wood stays cleared, so an empty hut is named as such, never as one with a little time left.
  if (!worst) return outlooks.some((o) => o.stock <= 0) ? 'A woodcutters’ hut has no trees left to cut nearby. Plant saplings there, or move the hut to another wood.' : null;
  const seasons = Math.max(1, Math.round(worst.seasonsLeft));
  return `The wood near the hut will last about ${seasons} ${seasons === 1 ? 'season' : 'seasons'}. Cut trees do not grow back: plant saplings to keep it going.`;
}
