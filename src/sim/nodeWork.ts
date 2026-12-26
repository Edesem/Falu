import balance from './balance.json';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { gatherable, isUsedUp, loadFrom, type GameNode, type NodeKind } from './nodes';
import { treesWithin } from './nodeIndex';
import type { GameState, WorkJob } from './state';
import { treeTraits } from './treeSpecies';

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
 * Does up to `want` work on the nodes near the job's building, nearest first, and returns what came off (at most `room`).
 * With `apply` the nodes shrink; a used-up tree or outcrop is gone for good.
 */
export function drawFromNodes(state: GameState, job: WorkJob, want: number, apply: boolean, room = Infinity): number {
  // `left` is the work still to do, counted in oak: a faster-cut tree gives more wood for the same work.
  let left = want;
  let got = 0;
  for (const n of nodesInReach(state, job)) {
    if (left <= 1e-9 || room - got <= 1e-9) break;
    const speed = n.kind === 'tree' ? treeTraits(state.map, n).chopSpeed : 1;
    // A tree's last scrap comes with the load rather than being stranded.
    const take = loadFrom(n, Math.min(left * speed, room - got));
    got += take;
    left = Math.max(0, left - take / speed);
    if (apply) n.amount -= take;
  }
  if (apply && state.nodes.some(isUsedUp)) state.nodes = state.nodes.filter((n) => !isUsedUp(n));
  return got;
}
