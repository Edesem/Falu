import balance from './balance.json';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { gatherable, loadFrom, type GameNode, type NodeKind } from './nodes';
import { treesWithin } from './nodeIndex';
import type { GameState, WorkJob } from './state';

/** Jobs that work the nodes around their building instead of producing from nothing. */
export const NODE_JOBS: Partial<Record<WorkJob, { kind: NodeKind; building: BuildingKind }>> = {
  woodcutter: { kind: 'tree', building: 'woodcutterHut' },
  miner: { kind: 'outcrop', building: 'quarry' },
  gatherer: { kind: 'bush', building: 'gatherersHut' },
};

/** Workable nodes within reach of a finished building of the job's kind, nearest first. */
export function nodesInReach(state: GameState, job: WorkJob): GameNode[] {
  const spec = NODE_JOBS[job];
  if (!spec) return [];
  const radius = BUILDING_SPECS[spec.building].radius ?? balance.orders.searchRadius;
  const huts = state.buildings.filter((b) => b.kind === spec.building && b.done);
  const near = (n: GameNode) => {
    let d = Infinity;
    for (const b of huts) d = Math.min(d, Math.hypot(n.x - b.x, n.y - b.y));
    return d;
  };
  // Trees are many: the tree index hands over only those within reach of some hut, instead of every node on the map.
  // The order comes from the sort alone, so which hut found a tree first does not matter.
  const candidates =
    spec.kind === 'tree' && huts.length && radius < Infinity ? [...new Set(huts.flatMap((b) => treesWithin(state.nodes, b.x, b.y, radius)))] : state.nodes;
  return candidates
    .filter((n) => n.kind === spec.kind && gatherable(state, n))
    .map((n) => ({ n, d: huts.length ? near(n) : Infinity }))
    .filter(({ d }) => d <= radius)
    .sort((a, b) => a.d - b.d || a.n.id - b.n.id)
    .map(({ n }) => n);
}

/**
 * Takes up to `want` from the nodes near the job's building, nearest first, and returns what was there.
 * With `apply` the nodes shrink; a used-up outcrop is gone for good, a tree or bush stays as a stump.
 */
export function drawFromNodes(state: GameState, job: WorkJob, want: number, apply: boolean): number {
  let left = want;
  let extra = 0;
  for (const n of nodesInReach(state, job)) {
    if (left <= 1e-9) break;
    const take = loadFrom(n, left);
    // A tree's last scrap comes with the load rather than being stranded.
    extra += Math.max(0, take - left);
    left = Math.max(0, left - take);
    if (apply) n.amount -= take;
  }
  if (apply) state.nodes = state.nodes.filter((n) => !(n.kind === 'outcrop' && n.amount <= 1e-9));
  return want - left + extra;
}
