import balance from './balance.json';
import { storageCap } from './building';
import type { GameMap } from './map';
import { createRng } from './rng';
import type { GameState, Resource } from './state';

export type NodeKind = 'tree' | 'stone' | 'bush';

/** Something finite on the map that people gather from. */
export interface GameNode {
  id: number;
  kind: NodeKind;
  /** The tile it stands on. */
  x: number;
  y: number;
  /** What is left to gather. */
  amount: number;
}

const N = balance.nodes;

/** What each kind of node yields. */
export const NODE_YIELD: Record<NodeKind, Resource> = { tree: 'wood', stone: 'stone', bush: 'food' };

function isOpenMeadow(map: GameMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const t = map.tiles[y * map.width + x];
  return t.terrain === 'meadow' && !t.street && t.plotId === undefined && t.buildingId === undefined;
}

/** Lays out the map's trees, stones and bushes from the seed alone. */
export function generateNodes(map: GameMap, seed: number): GameNode[] {
  const rng = createRng(seed ^ 0x5a17);
  const nodes: GameNode[] = [];
  const taken = new Set<number>();
  let nextId = 1;
  const add = (kind: NodeKind, x: number, y: number, amount: number) => {
    nodes.push({ id: nextId++, kind, x, y, amount });
    taken.add(y * map.width + x);
  };
  const free = (x: number, y: number) => isOpenMeadow(map, x, y) && !taken.has(y * map.width + x);

  map.tiles.forEach((t, i) => {
    if (t.terrain === 'forest') add('tree', i % map.width, Math.floor(i / map.width), N.tree.amount);
  });

  for (let c = 0; c < N.stone.clusters; c++) {
    const cx = Math.floor(rng() * map.width);
    const cy = Math.floor(rng() * map.height);
    const [lo, hi] = N.stone.perCluster;
    const count = lo + Math.floor(rng() * (hi - lo + 1));
    for (let k = 0; k < count; k++) {
      const x = cx + Math.round((rng() * 2 - 1) * N.stone.spread);
      const y = cy + Math.round((rng() * 2 - 1) * N.stone.spread);
      if (free(x, y)) add('stone', x, y, rng() < N.stone.boulderChance ? N.stone.boulder : N.stone.small);
    }
  }

  for (let b = 0, tries = 0; b < N.bush.count && tries < 500; tries++) {
    const x = Math.floor(rng() * map.width);
    const y = Math.floor(rng() * map.height);
    if (free(x, y)) {
      add('bush', x, y, N.bush.amount);
      b++;
    }
  }
  return nodes;
}

export function stoneAt(state: Pick<GameState, 'nodes'>, x: number, y: number): GameNode | undefined {
  return state.nodes.find((n) => n.kind === 'stone' && n.x === x && n.y === y);
}

/**
 * Takes up to `want` from a node into the stores and returns what was taken; what the stores cannot hold stays on the node.
 * A used-up stone is gone for good; a tree or bush is left at 0 (a stump) for regrowth to bring back.
 */
export function harvestNode(state: GameState, id: number, want: number): number {
  const node = state.nodes.find((n) => n.id === id);
  if (!node || !(want > 0)) return 0;
  const room = Math.max(0, storageCap(state) - state.resources[NODE_YIELD[node.kind]]);
  const got = Math.min(node.amount, want, room);
  node.amount -= got;
  state.resources[NODE_YIELD[node.kind]] += got;
  if (node.kind === 'stone' && node.amount <= 0) state.nodes = state.nodes.filter((n) => n.id !== id);
  return got;
}
