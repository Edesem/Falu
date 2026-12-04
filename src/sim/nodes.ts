import balance from './balance.json';
import { calendarOf } from './calendar';
import { storageCap } from './building';
import type { GameMap } from './map';
import { createRng } from './rng';
import type { GameState, Resource } from './state';

export type NodeKind = 'tree' | 'stone' | 'bush' | 'outcrop';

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
export const NODE_YIELD: Record<NodeKind, Resource> = { tree: 'wood', stone: 'stone', bush: 'food', outcrop: 'stone' };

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

  // Berry bushes grow in thickets, mostly where the meadow meets the forest.
  const nearForest = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.tiles[ny * map.width + nx].terrain === 'forest')
          return true;
      }
    return false;
  };
  const meadow: [number, number][] = [];
  map.tiles.forEach((_, i) => {
    const x = i % map.width;
    const y = Math.floor(i / map.width);
    if (isOpenMeadow(map, x, y)) meadow.push([x, y]);
  });
  const edge = meadow.filter(([x, y]) => nearForest(x, y));
  for (let c = 0; c < N.bush.clusters; c++) {
    const pool = edge.length && rng() < N.bush.edgeChance ? edge : meadow;
    if (!pool.length) break;
    const [cx, cy] = pool[Math.floor(rng() * pool.length)];
    const [lo, hi] = N.bush.perCluster;
    const count = lo + Math.floor(rng() * (hi - lo + 1));
    for (let k = 0; k < count; k++) {
      const x = cx + Math.round((rng() * 2 - 1) * N.bush.spread);
      const y = cy + Math.round((rng() * 2 - 1) * N.bush.spread);
      if (free(x, y)) add('bush', x, y, N.bush.amount);
    }
  }
  addOutcrops(map, seed, nodes);
  return nodes;
}

/** Adds the map's large rock outcrops (for quarries) to `nodes`, from the seed alone; ids continue after the existing ones. */
export function addOutcrops(map: GameMap, seed: number, nodes: GameNode[]): void {
  const rng = createRng(seed ^ 0x0c47);
  let nextId = nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
  const taken = new Set(nodes.map((n) => n.y * map.width + n.x));
  for (let placed = 0, tries = 0; placed < N.outcrop.count && tries < 500; tries++) {
    const x = Math.floor(rng() * map.width);
    const y = Math.floor(rng() * map.height);
    if (!isOpenMeadow(map, x, y) || taken.has(y * map.width + x)) continue;
    nodes.push({ id: nextId++, kind: 'outcrop', x, y, amount: N.outcrop.amount });
    taken.add(y * map.width + x);
    placed++;
  }
}

/** Whether bushes carry berries on this day: summer and autumn only. */
export function bearsBerries(day: number): boolean {
  const { season } = calendarOf(day);
  return season === 'summer' || season === 'autumn';
}

/** Whether there is anything to gather from a node right now. */
export function gatherable(state: Pick<GameState, 'day'>, n: GameNode): boolean {
  return n.amount > 0 && (n.kind !== 'bush' || bearsBerries(state.day));
}

/** Every bush fruits again: run at the start of summer. */
export function refillBushes(state: Pick<GameState, 'nodes'>): void {
  for (const n of state.nodes) if (n.kind === 'bush') n.amount = N.bush.amount;
}

/** A stone or rock outcrop on the tile: something that blocks building. */
export function rockAt(state: Pick<GameState, 'nodes'>, x: number, y: number): GameNode | undefined {
  return state.nodes.find((n) => (n.kind === 'stone' || n.kind === 'outcrop') && n.x === x && n.y === y);
}

export function stoneAt(state: Pick<GameState, 'nodes'>, x: number, y: number): GameNode | undefined {
  return state.nodes.find((n) => n.kind === 'stone' && n.x === x && n.y === y);
}

/**
 * Takes up to `want` from a node into the stores and returns what was taken; what the stores cannot hold stays on the node.
 * A used-up stone or outcrop is gone for good; a tree or bush is left at 0 (a stump) for regrowth to bring back.
 */
export function harvestNode(state: GameState, id: number, want: number): number {
  const node = state.nodes.find((n) => n.id === id);
  if (!node || !(want > 0)) return 0;
  const room = Math.max(0, storageCap(state) - state.resources[NODE_YIELD[node.kind]]);
  const got = Math.min(node.amount, want, room);
  node.amount -= got;
  state.resources[NODE_YIELD[node.kind]] += got;
  if ((node.kind === 'stone' || node.kind === 'outcrop') && node.amount <= 0) state.nodes = state.nodes.filter((n) => n.id !== id);
  return got;
}
