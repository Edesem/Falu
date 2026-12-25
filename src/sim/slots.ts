import balance from './balance.json';
import { obbCorners, type Obb } from './geom';
import type { Building, Plot } from './map';
import { wayOutCheck, type PathWorld } from './pathfinding';
import { inSolid, solidBox } from './solid';
import { inWater } from './world';

type Point = [number, number];

const O = balance.orders.collision;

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
 * The `slot`th standing place at the edge of a building: just outside its walls, spread round it, clear of water and of
 * the neighbouring buildings (and of anything else `inTheWay`), and not shut in a pocket nobody can walk into. The same
 * answer for the same slot until something changes beside it.
 */
export function edgeSpot(world: PathWorld, b: Parameters<typeof solidBox>[0], slot: number, inTheWay: readonly Building[] = []): Point {
  const spots = ring(solidBox(b), O.standGap, O.standSpacing);
  // Golden-ratio steps, so any few slots in a row are far apart.
  const start = Math.floor(((slot * 0.618034) % 1) * spots.length);
  const { width, height } = world.map;
  const wayOut = wayOutCheck(world);
  let shutIn: Point | undefined;
  for (let i = 0; i < spots.length; i++) {
    const [x, y] = spots[(start + i) % spots.length];
    if (x < 0 || y < 0 || x > width || y > height || inWater(world.map, x, y)) continue;
    if (inSolid(world.buildings, x, y, O.bodyRadius) || inSolid(inTheWay, x, y, O.bodyRadius)) continue;
    if (wayOut([x, y])) return [x, y];
    shutIn ??= [x, y];
  }
  return shutIn ?? spots[start];
}

/** A point given in a building's own turned frame (x along its width, y along its depth, from its centre) as a world point. */
export function localToWorld(b: Pick<Building, 'x' | 'y' | 'rot'>, lx: number, ly: number): Point {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/** The `slot`th standing place inside the footprint of open ground (a field, a reed bed), in its own turned frame, as a world point. */
export function slotPoint(b: Building, slot: number): Point {
  const lx = (slot % b.w) - (b.w - 1) / 2;
  const ly = (Math.floor(slot / b.w) % b.h) - (b.h - 1) / 2;
  return localToWorld(b, lx, ly);
}

/** Where this villager stands at a construction site, just outside it: the same spot for the walk, the view and the building work. */
export function buildSpot(world: PathWorld, site: Building | Plot, villagerId: number): Point {
  if ('kind' in site) return edgeSpot(world, site, villagerId);
  // Round a plot, the neighbouring plots are in the way too.
  const others = world.plots.filter((p) => p.id !== site.id);
  return edgeSpot(world, site, villagerId, others as unknown as Building[]);
}
