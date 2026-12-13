import balance from '../sim/balance.json';
import { dropOffPoint } from '../sim/orders';
import { gatherable, type GameNode } from '../sim/nodes';
import type { GameState } from '../sim/state';
import { standingSpot, villagerPosition } from './positions';

/** How close to their standing spot a villager must be to count as working there, not walking past. */
const AT_SPOT = 0.02;

/** What a fresh node of this kind holds. A stone's size is told from what is left: more than a small stone's worth means a boulder. */
export function nodeFullAmount(n: Pick<GameNode, 'kind' | 'amount'>): number {
  const N = balance.nodes;
  if (n.kind === 'stone') return n.amount > N.stone.small ? N.stone.boulder : N.stone.small;
  return N[n.kind].amount;
}

export interface WorkBar {
  nodeId: number;
  x: number;
  y: number;
  /** How much of the node is left, 0..1. */
  left: number;
}

/**
 * A bar for each node somebody is standing at, working it, at this fraction of the day.
 * `walking` says whether the view is still walking a villager over to their spot, who is not there yet.
 */
export function workBars(s: GameState, dayFraction: number, walking: (villagerId: number) => boolean = () => false): WorkBar[] {
  const bars = new Map<number, WorkBar>();
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'gather' || bars.has(t.nodeId) || walking(v.id)) continue;
    const node = s.nodes.find((n) => n.id === t.nodeId);
    if (!node || !gatherable(s, node)) continue;
    const spot = standingSpot(node, dropOffPoint(s, v), v.id);
    const at = villagerPosition(s, v, dayFraction);
    if (Math.hypot(at[0] - spot[0], at[1] - spot[1]) > AT_SPOT) continue;
    bars.set(node.id, { nodeId: node.id, x: node.x, y: node.y, left: Math.max(0, Math.min(1, node.amount / nodeFullAmount(node))) });
  }
  return [...bars.values()];
}
