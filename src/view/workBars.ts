import balance from '../sim/balance.json';
import { gatherable, type GameNode } from '../sim/nodes';
import type { GameState } from '../sim/state';

/** What a fresh node of this kind holds. A stone's size is told from what is left: more than a small stone's worth means a boulder. */
export function nodeFullAmount(n: Pick<GameNode, 'kind' | 'amount' | 'full'>): number {
  const N = balance.nodes;
  if (n.kind === 'sheep') return n.full ?? n.amount;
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
 * A bar for each node somebody is working right now: gatherers who have walked out and are at the node, taking from it.
 * `walking` says whether the view is still walking a villager over to their spot, who is not there yet.
 */
export function workBars(s: GameState, walking: (villagerId: number) => boolean = () => false): WorkBar[] {
  const bars = new Map<number, WorkBar>();
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'gather' || t.leg !== 'work' || bars.has(t.nodeId) || walking(v.id)) continue;
    const node = s.nodes.find((n) => n.id === t.nodeId);
    if (!node || !gatherable(s, node)) continue;
    bars.set(node.id, { nodeId: node.id, x: node.x, y: node.y, left: Math.max(0, Math.min(1, node.amount / nodeFullAmount(node))) });
  }
  return [...bars.values()];
}
