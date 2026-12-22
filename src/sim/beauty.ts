import balance from './balance.json';
import { isChurch } from './churches';
import { treesWithin } from './nodeIndex';
import { treeStage } from './nodes';
import { distanceToPaths } from './paths';
import { activeFamilies, type GameState } from './state';
import { familyMood } from './winter';

const B = balance.beauty;

export interface BeautyPart {
  id: 'trees' | 'paths' | 'families' | 'churches';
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
export function beautyScore(state: GameState): { total: number; parts: BeautyPart[]; tidyHouses: number } {
  const houses = state.buildings.filter((b) => b.kind === 'house' && b.done);
  const young = (n: { amount: number; id: number; kind: string }) => n.kind === 'tree' && ['young', 'mature'].includes(treeStage(state, n as never));
  let trees = 0;
  let tidyHouses = 0;
  for (const h of houses) {
    trees += Math.min(treesWithin(state.nodes, h.x, h.y, B.treeRadius, young).length, B.treesPerHouseMax);
    if (distanceToPaths(state, h.x, h.y) <= B.pathReach) tidyHouses += 1;
  }
  const content = activeFamilies(state).filter((f) => houses.some((h) => h.familyId === f.id) && familyMood(state, f).mood === 'content').length;
  // One of each denomination counts, so a row of the same church adds nothing more.
  const churches = new Set(state.buildings.filter((b) => b.done && isChurch(b.kind)).map((b) => b.kind)).size;
  const parts: BeautyPart[] = [
    { id: 'trees', label: 'Trees by the houses', points: trees * B.treePoints, hint: 'Plant trees near houses' },
    { id: 'paths', label: 'Tidy streets', points: tidyHouses * B.pathPoints, hint: 'Lay a street past every house' },
    { id: 'families', label: 'Content families', points: content * B.contentPoints, hint: 'Keep families warm, fed and housed' },
    { id: 'churches', label: 'Churches', points: churches * B.churchPoints, hint: 'Build a church; each denomination counts once' },
  ];
  return { total: Math.round(parts.reduce((t, p) => t + p.points, 0)), parts, tidyHouses };
}

/** Just the number. */
export function beautyOf(state: GameState): number {
  return beautyScore(state).total;
}

/** Whether the street is tidy enough for Easter: enough houses stand by a path. */
export function streetIsClean(state: GameState): boolean {
  return beautyScore(state).tidyHouses >= B.cleanStreet;
}
