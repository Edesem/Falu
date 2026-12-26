import balance from './balance.json';
import { BUILDING_SPECS } from './map';
import { gatherable, type GameNode } from './nodes';
import { NODE_JOBS, nodesInReach } from './nodeWork';
import { createRng } from './rng';
import { createFullVillage, type GameState, type WorkJob } from './state';

/** The plain scan over every node, kept here as the reference `nodesInReach` must match exactly. */
function reference(state: GameState, job: WorkJob): GameNode[] {
  const spec = NODE_JOBS[job]!;
  const radius = BUILDING_SPECS[spec.building].radius ?? balance.orders.searchRadius;
  const huts = state.buildings.filter((b) => b.kind === spec.building && b.done);
  const near = (n: GameNode) => Math.min(...huts.map((b) => Math.hypot(n.x - b.x, n.y - b.y)));
  return state.nodes
    .filter((n) => spec.kinds.includes(n.kind) && gatherable(state, n))
    .map((n) => ({ n, d: huts.length ? near(n) : Infinity }))
    .filter(({ d }) => d <= radius)
    .sort((a, b) => a.d - b.d || a.n.id - b.n.id)
    .map(({ n }) => n);
}

describe('nodesInReach', () => {
  it('gives exactly the plain scan: same nodes, nearest first, with one hut, several huts or none', () => {
    for (const seed of [1, 3, 6]) {
      const s = createFullVillage(seed);
      const rng = createRng(seed);
      // Stumps, saplings and part-cut trees, so `gatherable` has something to say.
      for (const n of s.nodes) if (n.kind === 'tree' && rng() < 0.3) n.amount = rng() < 0.5 ? 0.2 : n.amount / 2;
      for (const job of ['woodcutter', 'gatherer', 'miner'] as const) expect(nodesInReach(s, job)).toEqual(reference(s, job));

      // More huts, scattered: the reach is the union of their circles, nearest hut deciding the order.
      const hut = s.buildings.find((b) => b.kind === 'woodcutterHut')!;
      for (let k = 0; k < 3; k++) s.buildings.push({ ...hut, id: 9000 + k, x: rng() * s.map.width, y: rng() * s.map.height });
      expect(nodesInReach(s, 'woodcutter')).toEqual(reference(s, 'woodcutter'));

      // A hut still being built does not count.
      s.buildings.push({ ...hut, id: 9100, x: 5, y: 5, done: false });
      expect(nodesInReach(s, 'woodcutter')).toEqual(reference(s, 'woodcutter'));

      s.buildings = s.buildings.filter((b) => b.kind !== 'woodcutterHut');
      expect(nodesInReach(s, 'woodcutter')).toEqual([]);
    }
  });

  it('is empty for a job that works no nodes', () => {
    expect(nodesInReach(createFullVillage(), 'farmer' as WorkJob)).toEqual([]);
  });
});
