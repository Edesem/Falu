/**
 * A great tower on a finished church (design doc: "Big projects like a church tower take several seasons and the whole
 * village working together"). Builders do not raise it: it is kaláka, everyone of working age lending a hand each day.
 */
import balance from './balance.json';
import { canAfford, storageCap } from './building';
import { BUILDING_LABELS } from './buildingLabels';
import { isChurch } from './churches';
import type { Building } from './map';
import { grantRenown } from './renown';
import { activeFamilies, addLog, RESOURCES, type GameState, type Resources } from './state';

const T = balance.tower;
export const TOWER_COST = T.cost as Partial<Resources>;

const helpers = (state: Pick<GameState, 'villagers' | 'events'>) =>
  state.villagers.filter((v) => v.age >= balance.work.minWorkingAge && !state.events.away.some((a) => a.villagerId === v.id));

/** How many villagers lend a hand: everyone of working age who is at home. */
export function towerHands(state: Pick<GameState, 'villagers' | 'events'>): number {
  return helpers(state).length;
}

/** A day's help, in points: the cold and hungry give less, as at any other work. */
function dayOfHelp(state: GameState): number {
  const slowed = new Set(state.families.filter((f) => f.cold || f.hungry).map((f) => f.id));
  return helpers(state).reduce((sum, v) => sum + (slowed.has(v.familyId) ? balance.hardship.speed : 1), 0) * T.pointsPerHand;
}

/** Percent raised (whole, never 100 before it stands). */
export const towerPercent = (tower: { progress: number }): number => Math.min(99, Math.floor((tower.progress / T.points) * 100));

/** The finished towers. */
export const towers = (state: Pick<GameState, 'buildings'>): Building[] => state.buildings.filter((b) => b.done && b.tower?.builtOn !== undefined);

/** Why `raiseTower` would refuse, or null. */
export function towerProblem(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b || !isChurch(b.kind)) return 'A tower goes on a church';
  if (!b.done) return 'Wait until the church is finished';
  if (b.tower) return b.tower.builtOn === undefined ? 'The village is already raising it' : 'This church already has its tower';
  if (state.buildings.some((x) => x.tower)) return 'A village raises only one tower';
  if (activeFamilies(state).length < T.minFamilies) return `It takes the whole village: at least ${T.minFamilies} families`;
  return canAfford(state, TOWER_COST) ? null : 'Not enough materials';
}

/** The player calls the kaláka: the materials are paid now, the village raises the tower over the seasons. */
export function raiseTower(state: GameState, buildingId: number): string | null {
  const problem = towerProblem(state, buildingId);
  if (problem) return problem;
  const b = state.buildings.find((x) => x.id === buildingId)!;
  for (const r of RESOURCES) state.resources[r] -= TOWER_COST[r] ?? 0;
  b.tower = { progress: 0 };
  addLog(state, 'house', `The whole village has begun raising a tower on the ${BUILDING_LABELS[b.kind].toLowerCase()} (kaláka).`, { chronicle: true });
  return null;
}

/** Calls off an unfinished tower: the materials come back in full. */
export function cancelTower(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b?.tower || b.tower.builtOn !== undefined) return 'Nothing to call off here';
  // What the stores cannot hold would be lost tonight, and this is too much to lose.
  if (RESOURCES.some((r) => TOWER_COST[r] && state.resources[r] + TOWER_COST[r] > storageCap(state))) return 'The stores are too full to take the materials back: use some first';
  for (const r of RESOURCES) state.resources[r] += TOWER_COST[r] ?? 0;
  delete b.tower;
  addLog(state, 'house', `The village has called off the tower on the ${BUILDING_LABELS[b.kind].toLowerCase()}.`, { chronicle: true });
  return null;
}

/** A day of kaláka on the tower being raised, if any. */
export function workOnTowers(state: GameState): void {
  for (const b of state.buildings) {
    const tower = b.tower;
    if (!tower || tower.builtOn !== undefined) continue;
    tower.progress = Math.min(T.points, tower.progress + dayOfHelp(state));
    if (tower.progress < T.points) continue;
    tower.builtOn = state.day;
    const families = activeFamilies(state).length;
    addLog(state, 'house', `The tower of the ${BUILDING_LABELS[b.kind].toLowerCase()} stands: all ${families} families had a hand in it.`, { chronicle: true });
    grantRenown(state, T.renown, 'the village raised its church tower');
  }
}
