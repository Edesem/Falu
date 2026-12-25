/** The ground of a finished village green: trodden to earth where people dance, sit and come in, and grass everywhere else. */
import { fromGreen, GREEN } from '../sim/greenLayout';
import { obbPointDistance, type Obb } from '../sim/geom';
import type { Building } from '../sim/map';
import { noise2 } from './noise';

const { ring, stage, tree, size } = GREEN;
/** Trodden ground is never as bare as a road. */
const MOST = 0.85;
/** How wide the edge between earth and grass is. */
const EDGE = 0.18;

/** How far a green's corners are rounded off, and how far the long grass wanders in from its edge. */
const CORNER = 0.45;
const WANDER = 0.24;

/** How far a world point is outside the green's short grass (0 on it): a green has no wall, so its edge is ragged and its corners round. */
export function beyondLawn(b: Obb, x: number, y: number): number {
  const inner = { ...b, w: b.w - 2 * CORNER, h: b.h - 2 * CORNER };
  return Math.max(0, obbPointDistance(inner, [x, y]) - CORNER + WANDER * noise2(x * 3.1, y * 3.1, 92));
}

/** How much of the ground at a world point is bare earth, 0 to 1. */
export function greenWorn(b: Building, x: number, y: number): number {
  const [px, pz] = fromGreen(b, x, y);
  if (Math.max(Math.abs(px), Math.abs(pz)) > size / 2) return 0;
  const ragged = (noise2(px * 4 + 40, pz * 4 + 40, 91) - 0.5) * 0.22;
  /** All of it inside `reach`, and nothing `EDGE` further out. */
  const within = (distance: number, reach: number) => Math.min(1, Math.max(0, (reach + ragged + EDGE / 2 - distance) / EDGE));
  const way = pz > ring.z ? within(Math.abs(px - ring.x), 0.3) : 0;
  return (
    MOST *
    Math.max(
      within(Math.hypot(px - ring.x, pz - ring.z), ring.r - 0.05),
      within(Math.hypot(px - tree[0], pz - tree[1]), 0.48) * 0.85,
      within(Math.max(Math.abs(px - stage.x) - stage.w / 2, Math.abs(pz - stage.z) - stage.d / 2), 0.08),
      way,
    )
  );
}
