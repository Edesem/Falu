import balance from './balance.json';
import { inShape, shapeDistance, shapeSamples, type Shape } from './fieldShape';
import { obbCorners, type Obb } from './geom';
import type { Building, Plot } from './map';
import { wayOutCheck, type PathWorld } from './pathfinding';
import { covers, inSolid, solidBox } from './solid';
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

/** The points `gap` outside a drawn field's edges, its holes' too, `spacing` apart. */
function outline(shape: Shape, gap: number, spacing: number): Point[] {
  const out: Point[] = [];
  for (const points of shape)
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length === 0) return;
      const [nx, ny] = [((b[1] - a[1]) / length) * gap, ((a[0] - b[0]) / length) * gap];
      const n = Math.max(1, Math.round(length / spacing));
      for (let k = 0; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * (k + 0.5)) / n;
        const y = a[1] + ((b[1] - a[1]) * (k + 0.5)) / n;
        const p: Point = inShape([x + nx, y + ny], shape) ? [x - nx, y - ny] : [x + nx, y + ny];
        // Not in a notch too narrow to stand in.
        if (shapeDistance(p, shape) > gap * 0.75) out.push(p);
      }
    });
  return out.length ? out : [shape[0][0]];
}

/**
 * The `slot`th standing place at the edge of a building: just outside its walls, spread round it, clear of water and of
 * the neighbouring buildings (and of anything else `inTheWay`), and not shut in a pocket nobody can walk into. The same
 * answer for the same slot until something changes beside it.
 */
export function edgeSpot(world: PathWorld, b: Parameters<typeof covers>[0], slot: number, inTheWay: readonly Building[] = []): Point {
  const spots = b.shape ? outline(b.shape, O.standGap, O.standSpacing) : ring(solidBox(b), O.standGap, O.standSpacing);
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
function localToWorld(b: Pick<Building, 'x' | 'y' | 'rot'>, lx: number, ly: number): Point {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/** The `slot`th standing place inside the footprint of open ground (a field, a reed bed), in its own turned frame, as a world point. */
export function slotPoint(b: Building, slot: number): Point {
  if (b.shape) return shapeSlot(b.shape, slot);
  const lx = (slot % b.w) - (b.w - 1) / 2;
  const ly = (Math.floor(slot / b.w) % b.h) - (b.h - 1) / 2;
  return localToWorld(b, lx, ly);
}

/** Spacing of the points a drawn field's standing places are picked from. */
const SLOT_STEP = 0.4;
/** How far in from the edge a farmer stands, and how near they may where the field is too narrow for that. */
const SLOT_MARGINS = [0.35, 0.2, 0.08, 0];

const shapeSlots = new WeakMap<Shape, { candidates: Point[]; picked: Point[] }>();

/** Places spread over a drawn field: each new one is the one furthest from those before it, so any few are far apart. */
function shapeSlot(shape: Shape, slot: number): Point {
  let known = shapeSlots.get(shape);
  if (!known) {
    let candidates: Point[] = [];
    for (const [step, margin] of [...SLOT_MARGINS.map((m) => [SLOT_STEP, m]), [SLOT_STEP / 8, 0]]) {
      candidates = [...shapeSamples(shape, step)].filter((p) => shapeDistance(p, shape) <= -margin);
      if (candidates.length) break;
    }
    if (!candidates.length) candidates = [shape[0][0]];
    shapeSlots.set(shape, (known = { candidates, picked: [candidates[0]] }));
  }
  const { candidates, picked } = known;
  const wanted = (slot % candidates.length) + 1;
  while (picked.length < wanted) {
    let best = candidates[0];
    let far = -1;
    for (const c of candidates) {
      const d = picked.reduce((m, p) => Math.min(m, Math.hypot(c[0] - p[0], c[1] - p[1])), Infinity);
      if (d > far) [best, far] = [c, d];
    }
    picked.push(best);
  }
  return picked[wanted - 1];
}

/** Where this villager stands at a construction site, just outside it: the same spot for the walk, the view and the building work. */
export function buildSpot(world: PathWorld, site: Building | Plot, villagerId: number): Point {
  if ('kind' in site) return edgeSpot(world, site, villagerId);
  // Round a plot, the neighbouring plots are in the way too.
  const others = world.plots.filter((p) => p.id !== site.id);
  return edgeSpot(world, site, villagerId, others as unknown as Building[]);
}
