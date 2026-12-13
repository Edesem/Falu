import type { GameNode } from './nodes';

/**
 * A bucket grid over the tree nodes, so a "which trees are near here" question looks at a few buckets instead of every node.
 * The buckets are an internal lattice for sampling only: the map stays gridless, nothing here is saved, and answers are
 * exactly what scanning every node would give (same nodes, same order).
 *
 * The grid is cached per `nodes` array and kept in step cheaply: nodes appended to the same array are added on the next
 * query, and any other change (an array replaced by `filter`, one that got shorter, or one whose last node is no longer the
 * one last indexed) rebuilds it. Nodes never move or change kind. Code that removes nodes should replace the array (`filter`)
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
  buckets: Map<string, Entry[]>;
  /** Cell range holding any tree, so a huge radius never loops over empty space. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const grids = new WeakMap<readonly GameNode[], Grid>();

const cellOf = (v: number) => Math.floor(v / BUCKET_SIZE);
/** Collision-free for any pair of whole cells, negatives included. */
const keyOf = (cx: number, cy: number) => `${cx},${cy}`;

function gridFor(nodes: readonly GameNode[]): Grid {
  let grid = grids.get(nodes);
  if (!grid || grid.seen > nodes.length || (grid.seen > 0 && nodes[grid.seen - 1] !== grid.last)) {
    grid = { seen: 0, buckets: new Map(), minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    grids.set(nodes, grid);
  }
  for (; grid.seen < nodes.length; grid.seen++) {
    const node = nodes[grid.seen];
    grid.last = node;
    if (node.kind !== 'tree') continue;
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

/** The tree nodes (stumps included) whose centres lie within `r` of a point and that `keep` accepts (all by default), in array order. */
export function treesWithin(nodes: readonly GameNode[], x: number, y: number, r: number, keep?: (n: GameNode) => boolean): GameNode[] {
  const { buckets, minX, maxX, minY, maxY } = gridFor(nodes);
  const found: Entry[] = [];
  // Only cells that can hold a tree are visited, so r = Infinity or 1e9 costs no more than the occupied area.
  for (let cy = Math.max(cellOf(y - r), minY); cy <= Math.min(cellOf(y + r), maxY); cy++)
    for (let cx = Math.max(cellOf(x - r), minX); cx <= Math.min(cellOf(x + r), maxX); cx++)
      for (const e of buckets.get(keyOf(cx, cy)) ?? []) if (Math.hypot(e.node.x - x, e.node.y - y) <= r && (!keep || keep(e.node))) found.push(e);
  return found.sort((a, b) => a.at - b.at).map((e) => e.node);
}
