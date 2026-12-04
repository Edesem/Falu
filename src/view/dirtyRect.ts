import balance from '../sim/balance.json';
import type { Aabb } from '../sim/geom';

/** One thing the painted ground depends on: what it is, a hash of how it looks now, and the world box it can colour. */
export interface Feature {
  id: string;
  hash: string;
  box: Aabb;
}

/** How far past a feature's box its paint can reach: the soft edge of a path, plus a unit for the ragged borders and the blades. */
export const REPAINT_MARGIN = balance.paths.softEdge + 1;

/**
 * The part of the ground to repaint after the features changed from `prev` to `next`, in world units: the union of
 * the boxes of every feature that appeared, vanished or changed (both where it was and where it is), widened by
 * `REPAINT_MARGIN`. Null when nothing changed.
 */
export function dirtyRect(prev: readonly Feature[], next: readonly Feature[]): Aabb | null {
  const before = new Map(prev.map((f) => [f.id, f]));
  const after = new Map(next.map((f) => [f.id, f]));
  const changed: Aabb[] = [];
  for (const [id, f] of after) {
    const was = before.get(id);
    if (!was) changed.push(f.box);
    else if (was.hash !== f.hash) changed.push(was.box, f.box);
  }
  for (const [id, f] of before) if (!after.has(id)) changed.push(f.box);
  if (!changed.length) return null;
  return {
    minX: Math.min(...changed.map((b) => b.minX)) - REPAINT_MARGIN,
    minY: Math.min(...changed.map((b) => b.minY)) - REPAINT_MARGIN,
    maxX: Math.max(...changed.map((b) => b.maxX)) + REPAINT_MARGIN,
    maxY: Math.max(...changed.map((b) => b.maxY)) + REPAINT_MARGIN,
  };
}
