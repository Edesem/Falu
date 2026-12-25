import type { GameNode } from './nodes';

/**
 * A bucket grid over the nodes, so a "what stands near here" question looks at a few buckets instead of every node.
 * Sheep are left out, as they wander; every other node stays where it is.
 * The buckets are an internal lattice for sampling only: the map stays gridless, nothing here is saved, and answers are
 * exactly what scanning every node would give (same nodes, same order).
 *
 * The grid is cached per `nodes` array and kept in step cheaply: nodes appended to the same array are added on the next
 * query, and any other change (an array replaced by `filter`, one that got shorter, or one whose last node is no longer the
 * one last indexed) rebuilds it. The nodes in it never move or change kind. Code that removes nodes should replace the array (`filter`)
 * rather than edit it in place.
 */

/** Side of a bucket in world units. */
export const BUCKET_SIZE = 4.5;

interface Entry {
  node: GameNode;
  /** Position in the nodes array, to give answers in array order. */
  at: number;
}

interface Grid {
  /** How many entries of the nodes array have been looked at so far. */
  seen: number;
  /** The last node looked at, to notice an array edited in place. */
  last?: GameNode;
  buckets: Map<number, Entry[]>;
  /** Cell range holding any node, so a huge radius never loops over empty space. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const grids = new WeakMap<readonly GameNode[], Grid>();

const cellOf = (v: number) => Math.floor(v / BUCKET_SIZE);
/**
 * A number for a pair of whole cells, collision-free for cells within ±2^20 of the origin (negatives included), far beyond any map:
 * a number key spares the hot queries building a string per bucket visited.
 */
const keyOf = (cx: number, cy: number) => (cx + 0x100000) * 0x200000 + (cy + 0x100000);

function gridFor(nodes: readonly GameNode[]): Grid {
  let grid = grids.get(nodes);
  if (!grid || grid.seen > nodes.length || (grid.seen > 0 && nodes[grid.seen - 1] !== grid.last)) {
    grid = { seen: 0, buckets: new Map(), minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    grids.set(nodes, grid);
  }
  for (; grid.seen < nodes.length; grid.seen++) {
    const node = nodes[grid.seen];
    grid.last = node;
    if (node.kind === 'sheep') continue;
    const cx = cellOf(node.x);
    const cy = cellOf(node.y);
    grid.minX = Math.min(grid.minX, cx);
    grid.maxX = Math.max(grid.maxX, cx);
    grid.minY = Math.min(grid.minY, cy);
    grid.maxY = Math.max(grid.maxY, cy);
    const key = keyOf(cx, cy);
    const bucket = grid.buckets.get(key);
    const entry = { node, at: grid.seen };
    if (bucket) bucket.push(entry);
    else grid.buckets.set(key, [entry]);
  }
  return grid;
}

const isTree = (n: GameNode) => n.kind === 'tree';

/** The tree nodes (stumps included) whose centres lie within `r` of a point and that `keep` accepts (all by default), in array order. */
export function treesWithin(nodes: readonly GameNode[], x: number, y: number, r: number, keep?: (n: GameNode) => boolean): GameNode[] {
  return standingWithin(nodes, x, y, r, keep ? (n) => isTree(n) && keep(n) : isTree);
}

/** Every node but the sheep whose centre lies within `r` of a point and that `keep` accepts (all by default), in array order. */
export function standingWithin(nodes: readonly GameNode[], x: number, y: number, r: number, keep?: (n: GameNode) => boolean): GameNode[] {
  const { buckets, minX, maxX, minY, maxY } = gridFor(nodes);
  const found: Entry[] = [];
  // Only cells that can hold a node are visited, so r = Infinity or 1e9 costs no more than the occupied area.
  for (let cy = Math.max(cellOf(y - r), minY); cy <= Math.min(cellOf(y + r), maxY); cy++)
    for (let cx = Math.max(cellOf(x - r), minX); cx <= Math.min(cellOf(x + r), maxX); cx++)
      for (const e of buckets.get(keyOf(cx, cy)) ?? []) if (Math.hypot(e.node.x - x, e.node.y - y) <= r && (!keep || keep(e.node))) found.push(e);
  return found.sort((a, b) => a.at - b.at).map((e) => e.node);
}

/**
 * Whether any tree node (stumps included) that `keep` accepts stands within `r` of a point: `treesWithin(...).length > 0`, but it
 * stops at the first one and builds no list. Ground queries ask it of every cell of the map.
 */
export function anyTreeWithin(nodes: readonly GameNode[], x: number, y: number, r: number, keep?: (n: GameNode) => boolean): boolean {
  return anyStandingWithin(nodes, x, y, r, keep ? (n) => isTree(n) && keep(n) : isTree);
}

/** Whether any node but a sheep that `keep` accepts stands within `r` of a point. Asked many times a frame, so it stops at the first one. */
export function anyStandingWithin(nodes: readonly GameNode[], x: number, y: number, r: number, keep: (n: GameNode) => boolean): boolean {
  const { buckets, minX, maxX, minY, maxY } = gridFor(nodes);
  for (let cy = Math.max(cellOf(y - r), minY); cy <= Math.min(cellOf(y + r), maxY); cy++)
    for (let cx = Math.max(cellOf(x - r), minX); cx <= Math.min(cellOf(x + r), maxX); cx++) {
      const bucket = buckets.get(keyOf(cx, cy));
      if (bucket) for (const e of bucket) if (Math.hypot(e.node.x - x, e.node.y - y) <= r && keep(e.node)) return true;
    }
  return false;
}
