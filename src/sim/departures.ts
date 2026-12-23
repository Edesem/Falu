/**
 * The cart of a family that has moved away: on the morning after, it leaves their door, drives down the street and out
 * of the village. Where it is follows from the day and the time of day, like anyone's walk, so nothing but the door it
 * left from is saved (`Family.leftFrom`).
 */
import balance from './balance.json';
import { doorPoint } from './orders';
import { blockedAt, pathLength, pointAlong, routeBetween } from './pathfinding';
import { pathSamples } from './paths';
import { travelAlong, travelLength } from './roads';
import { nearestOnPolyline, type NearestOnPolyline, type Pt } from './spline';
import type { Family, GameState } from './state';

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
const toEdge = (state: GameState, [x, y]: Pt) => Math.min(x, y, state.map.width - x, state.map.height - y);

/** The nearest street from `from` to whichever of its ends lies further out. */
function downTheStreet(state: GameState, from: Pt): Pt[] {
  let best: { line: Pt[]; near: NearestOnPolyline } | undefined;
  for (const path of state.map.paths) {
    const line = pathSamples(path);
    const near = nearestOnPolyline(line, from);
    if (!best || near.dist < best.near.dist) best = { line, near };
  }
  if (!best) return [];
  const { line, near } = best;
  // `near.t` is how far along the street the nearest point is: split the street there.
  let index = 0;
  for (let walked = gap(line[0], line[1]); index < line.length - 2 && walked < near.t; walked += gap(line[index], line[index + 1])) index++;
  const { point } = near;
  const ahead = line.slice(index + 1);
  const back = line.slice(0, index + 1).reverse();
  const out = (half: Pt[]) => (half.length ? toEdge(state, half[half.length - 1]) : Infinity);
  return [point, ...(out(ahead) <= out(back) ? ahead : back)];
}

/** On past the end of the street, the way it was heading, as far as there is open ground. */
function beyond(state: GameState, way: readonly Pt[]): Pt[] {
  const end = way[way.length - 1];
  let before = way.length - 2;
  while (before >= 0 && gap(way[before], end) < 1) before--;
  const from = way[Math.max(before, 0)];
  const length = gap(from, end) || 1;
  const [dx, dy] = before < 0 && length < 1e-9 ? [1, 0] : [(end[0] - from[0]) / length, (end[1] - from[1]) / length];
  for (let d = D.beyondStreet; d >= 1; d -= 1) {
    const x = Math.min(state.map.width, Math.max(0, end[0] + dx * d));
    const y = Math.min(state.map.height, Math.max(0, end[1] + dy * d));
    if (!blockedAt(state, x, y)) return routeBetween(state, end, [x, y]).slice(1);
  }
  return [];
}

/** The whole drive: from the door to the street, along it and on out, no longer than `maxDistance`. */
function departureRoute(state: GameState, from: Pt): Pt[] {
  const street = downTheStreet(state, from);
  const way: Pt[] = street.length ? [...routeBetween(state, from, street[0]), ...street.slice(1)] : [from];
  way.push(...beyond(state, way));
  if (pathLength(way) <= D.maxDistance) return way;
  const cut: Pt[] = [way[0]];
  let left = D.maxDistance;
  for (let i = 1; i < way.length; i++) {
    const step = gap(way[i - 1], way[i]);
    if (step >= left) {
      cut.push(pointAlong([way[i - 1], way[i]], left / step));
      break;
    }
    left -= step;
    cut.push(way[i]);
  }
  return cut;
}

/** Kept so the way is not found again every frame. */
const routes = new WeakMap<Family, Pt[]>();

/** The carts on the road at this time of day: families that moved away overnight. A line that has died out sends none. */
export function departingCarts(state: GameState, dayFraction: number): Cart[] {
  return state.families.flatMap((f): Cart[] => {
    if (!f.leftFrom || f.lineEnded || f.leftOnDay !== state.day - 1) return [];
    let route = routes.get(f);
    if (!route) routes.set(f, (route = departureRoute(state, f.leftFrom)));
    const days = travelLength(state.map, route) / (balance.orders.walkUnitsPerDay * D.pace);
    if (route.length < 2 || dayFraction >= days) return [];
    const done = Math.max(0, dayFraction / days);
    const at = travelAlong(state.map, route, done);
    // A little further on (or back, at the very end) says which way it faces.
    const next = travelAlong(state.map, route, Math.min(1, done + 0.01));
    const [a, b] = gap(at, next) > 1e-6 ? [at, next] : [travelAlong(state.map, route, done - 0.01), at];
    const length = gap(a, b) || 1;
    return [{ familyId: f.id, at, heading: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], travelled: done * pathLength(route) }];
  });
}
