/**
 * What coins buy on market day (design doc "Specialise or do a bit of everything"): better seed (farmers' yield),
 * tools (every worker's speed), and a craftsperson family of a product trade. Numbers in `balance.purchases`.
 */
import balance from './balance.json';
import families from './families.json';
import { generateCandidate, welcomeFamily } from './festival';
import { takenSurnames } from './surnames';
import { fameProducts } from './fame';
import { hiredAway } from './rivals';
import type { GameState, WorkJob } from './state';
import { UPGRADE_IDS, upgradeCost, upgradeLevel, type UpgradeId } from './upgrades';
import { productDefs } from './workshops';

const P = balance.purchases;

const marketOpen = (state: GameState) => !!state.market?.open && state.market.day === state.day;

export function buyUpgrade(state: GameState, id: UpgradeId): string | null {
  if (!marketOpen(state)) return 'The market is not open today';
  if (!UPGRADE_IDS.includes(id)) return 'There is nothing like that to buy';
  if (upgradeLevel(state, id) >= P[id].max) return `There is no better ${id === 'seed' ? 'seed' : 'tools'} to be had`;
  const cost = upgradeCost(state, id);
  if (state.resources.coins + 1e-9 < cost) return 'Not enough coins';
  state.resources.coins -= cost;
  (state.purchases ??= { seed: 0, tools: 0 })[id] += 1;
  return null;
}

/** The trades of the finished products the village has learned: the craftspeople it can hire. */
export function hireableTrades(state: GameState): string[] {
  return fameProducts()
    .filter((p) => {
      const learned = productDefs()[p].learnedWith;
      return !learned || state.progression.taken.includes(learned);
    })
    .map((p) => productDefs()[p].trade)
    .filter((t, i, all): t is string => !!t && all.indexOf(t) === i);
}

/** Whether a family of this trade is to be had: one whose surname is not in `taken`. */
function craftspeopleLeft(taken: Set<string>, trade: string): boolean {
  return Object.values(families.surnames).some((list) => list.some((x) => x.trade.includes(trade) && !taken.has(x.surname)));
}

/** Why a family of this trade cannot be hired now, or null. The market panel asks it too. */
export function hireProblem(state: GameState, trade: string): string | null {
  if (!marketOpen(state)) return 'The market is not open today';
  if (!hireableTrades(state).includes(trade)) return 'The village does not yet know the craft: learn it first';
  if (!state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined)) return 'No empty house for them to live in';
  if (state.resources.coins + 1e-9 < P.hire.cost) return 'Not enough coins';
  if (!craftspeopleLeft(takenSurnames(state), trade)) {
    // Declining a family that waits for an answer frees its name again.
    return craftspeopleLeft(new Set(state.families.map((f) => f.surname)), trade) ? 'Answer the families waiting first' : 'No craftsperson of that trade is left to come';
  }
  const rivalled = hiredAway(state, trade);
  if (rivalled !== undefined) return `${state.neighbours[rivalled].name} has hired them first: try the next market`;
  return null;
}

export function hireCraftsperson(state: GameState, trade: string): string | null {
  const problem = hireProblem(state, trade);
  if (problem) return problem;
  const candidate = generateCandidate(state, [], trade as WorkJob)!; // hireProblem has found a name left
  state.resources.coins -= P.hire.cost;
  welcomeFamily(state, candidate);
  return null;
}
