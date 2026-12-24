import balance from './balance.json';
import { isChurch } from './churches';
import { treesWithin } from './nodeIndex';
import { treeStage, type GameNode } from './nodes';
import { distanceToPaths } from './paths';
import { activeFamilies, type GameState } from './state';
import { wornHouses } from './upkeep';
import { towers } from './tower';
import { familyMood } from './winter';

const B = balance.beauty;

export interface BeautyPart {
  id: 'trees' | 'paths' | 'families' | 'churches' | 'repairs' | 'tower';
  /** What the Village panel shows next to the points. */
  label: string;
  points: number;
  /** What the player can do to raise it. */
  hint: string;
}

/**
 * How lovely the village is: one number, built from parts with weights in `balance.json`. Festivals, newcomers and the prettiest-village
 * ambition read it. Decorations, house upgrades and the families' own decorations add parts here as those systems arrive.
 */
const finishedHouses = (state: GameState) => state.buildings.filter((b) => b.kind === 'house' && b.done);

/** Finished houses that a street passes close by. */
export function tidyHouseCount(state: GameState): number {
  return finishedHouses(state).filter((h) => distanceToPaths(state, h.x, h.y) <= B.pathReach).length;
}

/**
 * How many trees count for these houses: each tree for one house only, at most `treesPerHouseMax` to a house. Trees near several
 * houses are dealt out so that as many as possible count, whatever order the houses were built in.
 */
function countedTrees(state: GameState, houses: GameState['buildings']): number {
  const grown = (n: GameNode) => n.kind === 'tree' && ['young', 'mature'].includes(treeStage(state, n));
  const near = houses.map((h) => treesWithin(state.nodes, h.x, h.y, B.treeRadius, grown).map((n) => n.id));
  const takenBy = new Map<number, number>(); // tree id to the house it counts for
  const held = near.map(() => 0);
  // Gives house `h` one more tree: a free one, or one whose house can take another instead.
  const take = (h: number, tried: Set<number>): boolean =>
    near[h].some((id) => {
      const other = takenBy.get(id);
      if (other === h || tried.has(id)) return false;
      tried.add(id);
      if (other !== undefined && !take(other, tried)) return false;
      takenBy.set(id, h);
      return true;
    });
  near.forEach((_, h) => {
    while (held[h] < B.treesPerHouseMax && take(h, new Set())) held[h] += 1;
  });
  return takenBy.size;
}

export function beautyScore(state: GameState): { total: number; parts: BeautyPart[] } {
  const houses = finishedHouses(state);
  const trees = countedTrees(state, houses);
  const content = activeFamilies(state).filter((f) => houses.some((h) => h.familyId === f.id) && familyMood(state, f).mood === 'content').length;
  // One of each denomination counts, so a row of the same church adds nothing more.
  const churches = new Set(state.buildings.filter((b) => b.done && isChurch(b.kind)).map((b) => b.kind)).size;
  const parts: BeautyPart[] = [
    { id: 'trees', label: 'Trees by the houses', points: trees * B.treePoints, hint: 'Plant trees near houses' },
    { id: 'paths', label: 'Tidy streets', points: tidyHouseCount(state) * B.pathPoints, hint: 'Lay a street past every house' },
    { id: 'families', label: 'Content families', points: content * B.contentPoints, hint: 'Keep families warm, fed and housed' },
    { id: 'churches', label: 'Churches', points: churches * B.churchPoints, hint: 'Build one church of each kind' },
  ];
  if (towers(state).length) parts.push({ id: 'tower', label: 'Church tower', points: towers(state).length * balance.tower.beauty, hint: 'Raised by the whole village' });
  // Listed only when there is something to mend.
  const worn = wornHouses(state).length;
  if (worn) parts.push({ id: 'repairs', label: 'Worn houses', points: -worn * balance.upkeep.wornBeauty, hint: 'Repair them from their house cards' });
  return { total: Math.max(0, Math.round(parts.reduce((t, p) => t + p.points, 0))), parts };
}

/** Just the number. */
export function beautyOf(state: GameState): number {
  return beautyScore(state).total;
}

/** The beauty a village needs to draw one more family: a good average for each finished house, and never less than the floor. */
export function newcomerBeauty(state: GameState): number {
  return Math.max(B.newcomerFloor, finishedHouses(state).length * B.newcomerPerHouse);
}

/** How many tidy houses Easter's street asks for: `cleanStreet`, or every house of a smaller village (never none). */
export function cleanStreetNeed(state: GameState): number {
  return Math.min(B.cleanStreet, Math.max(1, finishedHouses(state).length));
}

/** Whether the street is tidy enough for Easter: enough houses stand by a path. */
export function streetIsClean(state: GameState): boolean {
  return tidyHouseCount(state) >= cleanStreetNeed(state);
}
