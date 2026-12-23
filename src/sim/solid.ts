import balance from './balance.json';
import { obbCorners, pointInObb, type Obb } from './geom';
import type { Building, BuildingKind, GameMap } from './map';
import { inWater } from './world';

/**
 * What of a building nobody can walk through or stand in, and where to stand to work at one.
 */

type Point = [number, number];

/** Flat ground that people may cross: the green and the clay pit are not in the way. */
export const WALK_OVER: readonly BuildingKind[] = ['green', 'clayPit'];

/** Open ground whose workers stand in among their work: there are no walls to clip through. */
export const WORKED_INSIDE: readonly BuildingKind[] = ['field', 'reedBed', 'clayPit', 'green'];

const O = balance.orders.collision;

/**
 * The box of a building that is walls: its footprint, except that a house is drawn bigger than its footprint and runs
 * back into its plot (its front stays where it is).
 */
export function solidBox(b: Pick<Building, 'x' | 'y' | 'rot' | 'w' | 'h'> & Partial<Pick<Building, 'kind' | 'house'>>): Obb {
  if (b.kind !== 'house') return { x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h };
  const back = Math.max(b.h / 2, b.house?.size === 'large' ? balance.house.drawnBack.large : balance.house.drawnBack.small);
  const front = -b.h / 2;
  const mid = (front + back) / 2;
  return { x: b.x - Math.sin(b.rot) * mid, y: b.y + Math.cos(b.rot) * mid, rot: b.rot, w: b.w, h: back - front };
}

/** Whether a point is inside the walls of any building, or within `margin` of them. */
export function inSolid(buildings: readonly Building[], x: number, y: number, margin = 0): boolean {
  return buildings.some((b) => {
    if (WALK_OVER.includes(b.kind)) return false;
    const box = solidBox(b);
    return pointInObb([x, y], { ...box, w: box.w + 2 * margin, h: box.h + 2 * margin });
  });
}

/** The points round the outside of a box, `gap` out from it, `spacing` apart. */
function ring(box: Obb, gap: number, spacing: number): Point[] {
  const c = obbCorners({ ...box, w: box.w + 2 * gap, h: box.h + 2 * gap });
  const sides = c.map((a, i) => [a, c[(i + 1) % c.length]] as const);
  return sides.flatMap(([a, b]) => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing));
    return Array.from({ length: n }, (_, i): Point => [a[0] + ((b[0] - a[0]) * (i + 0.5)) / n, a[1] + ((b[1] - a[1]) * (i + 0.5)) / n]);
  });
}

/**
 * The `slot`th standing place at the edge of a building: just outside its walls, spread round it, and clear of water and
 * of the neighbouring buildings. The same answer for the same slot until something is built beside it.
 */
export function edgeSpot(world: { map: GameMap; buildings: readonly Building[] }, b: Parameters<typeof solidBox>[0], slot: number): Point {
  const spots = ring(solidBox(b), O.standGap, O.standSpacing);
  // Golden-ratio steps, so any few slots in a row are far apart.
  const start = Math.floor(((slot * 0.618034) % 1) * spots.length);
  const { width, height } = world.map;
  for (let i = 0; i < spots.length; i++) {
    const [x, y] = spots[(start + i) % spots.length];
    if (x >= 0 && y >= 0 && x <= width && y <= height && !inWater(world.map, x, y) && !inSolid(world.buildings, x, y, O.bodyRadius)) return [x, y];
  }
  return spots[start];
}

/** How far a point is from the nearest wall (0 inside one). */
function toWalls(buildings: readonly Building[], x: number, y: number): number {
  let best = Infinity;
  for (const b of buildings) {
    if (WALK_OVER.includes(b.kind)) continue;
    const box = solidBox(b);
    const [c, s] = [Math.cos(box.rot), Math.sin(box.rot)];
    const [dx, dy] = [x - box.x, y - box.y];
    best = Math.min(best, Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - box.w / 2), Math.max(0, Math.abs(dy * c - dx * s) - box.h / 2)));
  }
  return best;
}

/**
 * A villager's drawn spot nudged by `by` so they do not stand on top of each other. Near a wall the nudge shrinks, down to
 * nothing within a body's room of it, so it never puts anyone in a wall and never jumps as they walk past.
 */
export function aside(buildings: readonly Building[], [x, y]: Point, [dx, dy]: Point): Point {
  const length = Math.hypot(dx, dy);
  if (length === 0) return [x, y];
  const k = Math.max(0, Math.min(1, (toWalls(buildings, x, y) - O.bodyRadius) / length));
  return [x + dx * k, y + dy * k];
}
