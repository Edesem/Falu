import { obbCorners, type Pt } from '../sim/geom';
import type { Plot } from '../sim/map';

export type Edge = [Pt, Pt];

/** How far two edges may stray and still count as one shared line, in world units. */
const SHARED = 0.05;
/** Edges that only meet at a point share no fence. */
const MIN_OVERLAP = 0.05;

/** Whether two edges lie along the same line and run alongside each other for some length. */
function sharesLine([a, b]: Edge, [c, d]: Edge): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) return false;
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  // How far each end of the other edge is from this edge's line.
  const off = (p: Pt) => Math.abs((p[0] - a[0]) * -uy + (p[1] - a[1]) * ux);
  if (off(c) > SHARED || off(d) > SHARED) return false;
  const along = (p: Pt) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
  const lo = Math.max(0, Math.min(along(c), along(d)));
  const hi = Math.min(len, Math.max(along(c), along(d)));
  return hi - lo > MIN_OVERLAP;
}

/**
 * The fence runs around the plots: the three sides of each plot box that are not its front (the front is the local -y edge,
 * facing the path). A side two plots have in common is fenced once: the plot with the lower id builds it, the other leaves it out.
 */
export function fenceEdges(plots: readonly Plot[]): Edge[] {
  const edges: Edge[] = [];
  for (const p of plots) {
    const c = obbCorners(p);
    // Corners run -,- +,- +,+ -,+ in the plot's frame: the front is c[0]-c[1].
    const sides: Edge[] = [[c[1], c[2]], [c[2], c[3]], [c[3], c[0]]];
    for (const side of sides) {
      const shared = plots.some((q) => {
        if (q === p || q.id > p.id) return false;
        // Only a side the other plot actually fences counts: its front is never built.
        const k = obbCorners(q);
        return ([[k[1], k[2]], [k[2], k[3]], [k[3], k[0]]] as Edge[]).some((e) => sharesLine(side, e));
      });
      if (!shared) edges.push(side);
    }
  }
  return edges;
}
