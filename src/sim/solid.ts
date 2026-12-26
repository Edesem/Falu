import balance from './balance.json';
import { porchSetback } from './doors';
import { inShape, shapeDistance } from './fieldShape';
import { pointInObb, type Obb } from './geom';
import { stageBox } from './greenLayout';
import type { Building, BuildingKind } from './map';

/**
 * What of a building nobody can walk through or stand in.
 */

type Point = [number, number];

/** Open ground that people may cross: the green, the clay pit, the drawn plots and a bridge are not in the way. */
export const WALK_OVER: readonly BuildingKind[] = ['green', 'clayPit', 'field', 'vineyard', 'orchard', 'reedBed', 'bridge'];

/** Of those, the ones people may also be sent to stand on. Nobody is sent into the crops, vines, trees or reeds. */
const STAND_OVER: readonly BuildingKind[] = ['green', 'clayPit', 'bridge'];

/** Open ground whose workers stand in among their work: there are no walls to clip through. */
export const WORKED_INSIDE: readonly BuildingKind[] = ['field', 'reedBed', 'clayPit', 'green', 'vineyard', 'orchard'];

const O = balance.orders.collision;

/**
 * The box of a building that is walls: its footprint, except that a house is drawn bigger than its footprint and runs
 * back into its plot (its front stays where it is).
 */
export function solidBox(b: Pick<Building, 'x' | 'y' | 'rot' | 'w' | 'h'> & Partial<Pick<Building, 'kind' | 'house'>>): Obb {
  if (b.kind !== 'house') return { x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h };
  const back = Math.max(b.h / 2, (b.house?.size === 'large' ? balance.house.drawnBack.large : balance.house.drawnBack.small) + porchSetback(b.house));
  const front = -b.h / 2;
  const mid = (front + back) / 2;
  return { x: b.x - Math.sin(b.rot) * mid, y: b.y + Math.cos(b.rot) * mid, rot: b.rot, w: b.w, h: back - front };
}

/** Whether a point is on the ground a building takes: a field's own shape, else its walls. */
export function covers(b: Pick<Building, 'x' | 'y' | 'rot' | 'w' | 'h' | 'shape'> & Partial<Pick<Building, 'kind' | 'house'>>, p: Point): boolean {
  return b.shape ? inShape(p, b.shape) : pointInObb(p, solidBox(b));
}

/** Whether a point is inside the walls of any building or in a field's crops, or within `margin` of them. */
export function inSolid(buildings: readonly Building[], x: number, y: number, margin = 0): boolean {
  return buildings.some((b) => {
    if (STAND_OVER.includes(b.kind)) return false;
    if (b.shape) return shapeDistance([x, y], b.shape) <= margin;
    const box = solidBox(b);
    return pointInObb([x, y], { ...box, w: box.w + 2 * margin, h: box.h + 2 * margin });
  });
}

/** How far a point is from the nearest wall, or the edge of the green's stage (0 inside one). */
function toWalls(buildings: readonly Building[], x: number, y: number): number {
  let best = Infinity;
  for (const b of buildings) {
    const stage = b.kind === 'green' && b.done;
    if (STAND_OVER.includes(b.kind) && !stage) continue;
    if (b.shape) {
      best = Math.min(best, Math.max(0, shapeDistance([x, y], b.shape)));
      continue;
    }
    const box = stage ? stageBox(b) : solidBox(b);
    const [c, s] = [Math.cos(box.rot), Math.sin(box.rot)];
    const [dx, dy] = [x - box.x, y - box.y];
    best = Math.min(best, Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - box.w / 2), Math.max(0, Math.abs(dy * c - dx * s) - box.h / 2)));
  }
  return best;
}

/**
 * A villager's spot nudged by `by` so they do not stand on top of each other. Near a wall the nudge shrinks, down to
 * nothing within `room` of it (a body's, unless said), so it never puts anyone in a wall and never jumps as they walk past.
 */
export function aside(buildings: readonly Building[], [x, y]: Point, [dx, dy]: Point, room = O.bodyRadius): Point {
  const length = Math.hypot(dx, dy);
  if (length === 0) return [x, y];
  const k = Math.max(0, Math.min(1, (toWalls(buildings, x, y) - room) / length));
  return [x + dx * k, y + dy * k];
}
