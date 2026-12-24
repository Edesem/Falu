/**
 * The cart of a family that has moved away: on the morning after, it leaves their door, drives down the street and out
 * of the village. The way it takes is settled when they leave and saved (`Family.leftRoute`), and where it is on it
 * follows from the day and the time of day, so nothing built or paved afterwards moves it. An ox cart rolls at an even
 * pace, paved street or grass.
 */
import balance from './balance.json';
import { doorPoint } from './orders';
import { blockedAt, findPath, findPathWithin, pathLength, pointAlong } from './pathfinding';
import { laidSamples } from './paths';
import { nearestOnPolyline, type NearestOnPolyline, type Pt } from './spline';
import type { GameState } from './state';

const D = balance.departure;

export interface Cart {
  familyId: number;
  at: Pt;
  /** Which way it is driving, as a unit vector. */
  heading: Pt;
  /** How far it has come, for turning the wheels. */
  travelled: number;
}

/** Where a family's cart is loaded: before their house, or the barn for a family that never had one. */
export function departureStart(state: GameState, familyId: number): Pt {
  const home = state.buildings.find((b) => b.kind === 'house' && b.familyId === familyId) ?? state.buildings.find((b) => b.kind === 'villageHall');
  return home ? doorPoint(home) : [state.map.clearing?.x ?? state.map.width / 2, state.map.clearing?.y ?? state.map.height / 2];
}

const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** How near a point is to the edge of the map. */
const toEdge = ({ width, height }: { width: number; height: number }, [x, y]: Pt) => Math.min(x, y, width - x, height - y);

/** Of the ways that end about as far out as the furthest one, the shortest. */
export function outermost(map: { width: number; height: number }, ways: readonly Pt[][]): Pt[] {
  const out = (way: Pt[]) => toEdge(map, way[way.length - 1]);
  const nearest = Math.min(...ways.map(out));
  return ways.filter((way) => out(way) <= nearest + 0.5).reduce((a, b) => (pathLength(b) < pathLength(a) ? b : a));
}

/** A lane meets a street when it ends this near it. */
const JOIN = 1;
/** How many streets the cart will turn onto after the first. */
const TURNS = 3;

interface Street {
  id: number;
  line: Pt[];
}

/** The line split at the point of it nearest `p`: the way from there to each end. */
function halves(line: Pt[], near: NearestOnPolyline): Pt[][] {
  // `near.t` is how far along the line the nearest point is.
  let index = 0;
  for (let walked = gap(line[0], line[1]); index < line.length - 2 && walked < near.t; walked += gap(line[index], line[index + 1])) index++;
  return [
    [near.point, ...line.slice(index + 1)],
    [near.point, ...line.slice(0, index + 1).reverse()],
  ];
}

/** Every way on from here to the end of a street, turning onto the streets met at the end of the last one. */
function waysOn(way: Pt[], streets: readonly Street[], used: ReadonlySet<number>): Pt[][] {
  const end = way[way.length - 1];
  const further = used.size > TURNS ? [] : streets.filter((s) => !used.has(s.id)).flatMap((s) => {
    const near = nearestOnPolyline(s.line, end);
    if (near.dist > JOIN) return [];
    return halves(s.line, near).flatMap((half) => waysOn([...way, ...half], streets, new Set([...used, s.id])));
  });
  return [way, ...further];
}

/** Down the nearest street that can be walked to from `from`, to whichever end of it, or of a street it leads to, lies furthest out. */
function downTheStreet(state: GameState, from: Pt): { to: Pt[]; along: Pt[] } | undefined {
  const streets = state.map.paths.map((p) => ({ id: p.id, line: laidSamples(p) })).filter((s) => s.line.length > 1);
  const nearest = streets.map((street) => ({ street, near: nearestOnPolyline(street.line, from) })).sort((a, b) => a.near.dist - b.near.dist);
  let to: Pt[] | null = null;
  const reach = (search: (point: Pt) => Pt[] | null) => nearest.find(({ near }) => (to = search(near.point)) !== null);
  // A street within the cart's drive first: looking all over the map for one that cannot be reached is slow.
  const found = reach((p) => findPathWithin(state, from, p, D.maxDistance)) ?? reach((p) => findPath(state, from, p));
  if (!found || !to) return undefined;
  const { street, near } = found;
  const ways = halves(street.line, near).flatMap((half) => waysOn(half, streets, new Set([street.id])));
  const along = outermost(state.map, ways);
  return { to, along };
}

/** How much longer than the straight line the way on past the street may be, before it counts as a detour. */
const DETOUR = 1.25;

/** On past the end of the street, the way it was heading, as far as there is a fairly straight way over open ground. */
function beyond(state: GameState, way: readonly Pt[]): Pt[] {
  const end = way[way.length - 1];
  let before = way.length - 2;
  while (before >= 0 && gap(way[before], end) < 1) before--;
  const from = way[Math.max(before, 0)];
  const length = gap(from, end);
  if (length < 1e-9) return [];
  const [dx, dy] = [(end[0] - from[0]) / length, (end[1] - from[1]) / length];
  for (let d = D.beyondStreet; d >= 1; d -= 1) {
    const x = Math.min(state.map.width, Math.max(0, end[0] + dx * d));
    const y = Math.min(state.map.height, Math.max(0, end[1] + dy * d));
    if (blockedAt(state, x, y)) continue;
    const on = findPathWithin(state, end, [x, y], d * DETOUR + 0.5);
    if (on) return on.slice(1);
  }
  return [];
}

/** The whole drive: from the door to the street, along it and on out, no longer than `maxDistance`. */
export function departureRoute(state: GameState, from: Pt): Pt[] {
  const street = downTheStreet(state, from);
  // With no street to get to, there is no way out to draw.
  const way: Pt[] = street ? [...street.to, ...street.along.slice(1)] : [from];
  way.push(...beyond(state, way));
  const cut: Pt[] = [way[0]];
  let left: number = D.maxDistance;
  for (let i = 1; i < way.length && left > 0; i++) {
    const step = gap(way[i - 1], way[i]);
    cut.push(step > left ? pointAlong([way[i - 1], way[i]], left / step) : way[i]);
    left -= step;
  }
  return cut.map(([x, y]): Pt => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
}

/** The carts on the road at this time of day: families that moved away overnight. A line that has died out sends none. */
export function departingCarts(state: GameState, dayFraction: number): Cart[] {
  return state.families.flatMap((f): Cart[] => {
    const route = f.leftRoute;
    if (!route || f.lineEnded || f.leftOnDay !== state.day - 1) return [];
    const length = pathLength(route);
    const days = length / (balance.orders.walkUnitsPerDay * D.pace);
    if (route.length < 2 || dayFraction >= days) return [];
    const done = Math.max(0, dayFraction / days);
    const at = pointAlong(route, done);
    // It faces where its ox is on the way, so the ox does not stick out into a wall where the way turns.
    let [a, b] = [at, pointAlong(route, done + D.reach / length)];
    // At the very end, or where the way turns back on itself, a little further on (or back) says which way it faces.
    const step = 0.2 / length;
    if (gap(a, b) < 0.2) [a, b] = done + step <= 1 ? [at, pointAlong(route, done + step)] : [pointAlong(route, done - step), at];
    const facing = gap(a, b) || 1;
    return [{ familyId: f.id, at, heading: [(b[0] - a[0]) / facing, (b[1] - a[1]) / facing], travelled: done * length }];
  });
}
