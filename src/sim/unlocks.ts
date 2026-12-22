import { NODES, UNLOCK_NAMES, deedProgress, isUnlocked, nodeById, nodeGranting, nodeState, unlockedList, type Unlockable } from './progression';
import { isChurch } from './churches';
import type { GameState } from './state';
import { BUILDING_SPECS, type BuildingKind } from './map';

export { isUnlocked, unlockedList, UNLOCK_NAMES, type Unlockable };

/** The notice for a locked building, or null when it may be built. */
export function lockProblem(state: GameState, what: Unlockable): string | null {
  if (what !== 'street' && BUILDING_SPECS[what].founding) return `A village has only one ${UNLOCK_NAMES[what]}`;
  if (isUnlocked(state, what)) return null;
  const node = nodeGranting(what)!;
  const name = UNLOCK_NAMES[what];
  const subject = what === 'street' ? 'Paths are' : `The ${name} is`;
  const missing = node.prerequisites.find((p) => !state.progression.taken.includes(p));
  switch (nodeState(state, node.id)) {
    case 'hidden':
      return `${subject} not yet known: the village must grow first`;
    case 'available':
      return `${subject} ready to learn in Know-how${node.renownCost ? ` (${node.renownCost} Renown)` : ''}`;
    default: {
      if (missing) return `${subject} locked: learn ${nodeById(missing).name} first`;
      const how = deedProgress(state, node.id)
        .map((p) => p.text.charAt(0).toLowerCase() + p.text.slice(1))
        .join(' and ');
      return `${subject} locked: ${how}${node.deed.gathered ? ' by hand' : ''} to learn it`;
    }
  }
}

/** "The village has learned to draw new paths and build a storehouse." */
export function unlockSentence(list: Unlockable[]): string {
  const streets = list.includes('street');
  const churches = list.some((b) => b !== 'street' && isChurch(b));
  const things = list.filter((b) => b !== 'street' && !isChurch(b)).map((b) => `a ${UNLOCK_NAMES[b]}`);
  if (churches) things.push('churches');
  const parts = [streets ? 'draw new paths' : '', things.length ? `build ${things.join(' and ')}` : ''].filter(Boolean);
  return `The village has learned to ${parts.join(' and ')}.`;
}

/** Counts a finished building: it may be the deed of a node. */
export function noteBuilt(state: GameState, kind: BuildingKind): void {
  state.built[kind] = (state.built[kind] ?? 0) + 1;
}

/** Takes every node at once, whatever it costs (for tests and debugging). */
export function unlockAll(state: GameState): void {
  state.progression.taken = NODES.filter((n) => !n.later).map((n) => n.id);
}

/** Takes the node that opens one building (for tests and debugging). */
export function unlockBuilding(state: GameState, what: Unlockable): void {
  const node = nodeGranting(what);
  if (!node) return;
  if (!state.progression.taken.includes(node.id)) state.progression.taken.push(node.id);
}

/** Forgets every node (for tests). */
export function lockAll(state: GameState): void {
  state.progression.taken = [];
}
