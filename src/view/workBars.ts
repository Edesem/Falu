import balance from '../sim/balance.json';
import { openSites } from '../sim/sites';
import { gatherable, type GameNode } from '../sim/nodes';
import type { GameState } from '../sim/state';
import type { GameMap } from '../sim/map';
import { treeTraits } from '../sim/treeSpecies';

/**
 * What a fresh node of this kind holds. Sheep and stones remember it (`full`); a stone from an older save is guessed
 * from what is left: more than a small stone's worth means a boulder. A tree's bar shows how much
 * of a full tree's wood is left in it.
 */
export function nodeFullAmount(n: Pick<GameNode, 'kind' | 'amount' | 'full'> & { x?: number; y?: number }, map?: GameMap): number {
  const N = balance.nodes;
  if (n.kind === 'sheep') return n.full ?? n.amount;
  if (n.kind === 'stone') return n.full ?? (n.amount > N.stone.small ? N.stone.boulder : N.stone.small);
  if (n.kind === 'tree' && map && n.x !== undefined && n.y !== undefined) return treeTraits(map, { x: n.x, y: n.y }).amount;
  return N[n.kind].amount;
}

export interface WorkBar {
  nodeId: number;
  x: number;
  y: number;
  /** How much of the node is left, 0..1. For a construction site: how much is built (the bar fills as the house goes up). */
  left: number;
  /** A construction site rather than a node: its bar is always green and fills from empty. */
  site?: true;
}

/** A bar for each unfinished building, from the moment it is placed, so the player sees at once that it is going up. */
function siteBars(s: GameState): WorkBar[] {
  const bars: WorkBar[] = [];
  for (const b of openSites(s)) {
    bars.push({ nodeId: b.id, x: b.x, y: b.y, left: Math.max(0, Math.min(1, b.progress / b.required)), site: true });
  }
  return bars;
}

/**
 * A bar for each node somebody is working right now: gatherers who have walked out and are at the node, taking from it,
 * and one for each construction site, building up from empty.
 * `walking` says whether the view is still walking a villager over to their spot, who is not there yet.
 */
export function workBars(s: GameState, walking: (villagerId: number) => boolean = () => false): WorkBar[] {
  // The nodes someone stands at now; most frames (and every night) there are none, and the nodes are not looked at.
  const worked = new Set<number>();
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type === 'gather' && t.leg === 'work' && !walking(v.id)) worked.add(t.nodeId);
  }
  const sites = siteBars(s);
  if (worked.size === 0) return sites;
  // One pass over the nodes, however many villagers are at work.
  const found = new Map<number, GameNode>();
  for (const n of s.nodes) {
    if (!worked.has(n.id)) continue;
    found.set(n.id, n);
    if (found.size === worked.size) break;
  }
  const bars: WorkBar[] = [];
  for (const id of worked) {
    const node = found.get(id);
    if (!node || !gatherable(s, node)) continue;
    bars.push({ nodeId: node.id, x: node.x, y: node.y, left: Math.max(0, Math.min(1, node.amount / nodeFullAmount(node, s.map))) });
  }
  return [...bars, ...sites];
}
