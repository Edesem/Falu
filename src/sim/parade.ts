/**
 * The walking parade at the grape harvest festival, when the village dressed the cart: from the green, past the nearest
 * houses behind the cart, and back to dance. Everyone's way is worked out here; `positions.ts` decides who is at the
 * festival and `festival.ts` whether there is a parade.
 */
import balance from './balance.json';
import { hoursOn } from './dayHours';
import { paradeToday } from './festival';
import { isGone } from './away';
import { isYoung } from './fonoAttendance';
import { houseSpot, walkUnitsPerDay } from './orders';
import { hasWayOut, obstacleSignature, routeBetween } from './pathfinding';
import { travelAlong, travelLength } from './roads';
import { aside, inSolid } from './solid';
import type { Building } from './map';
import type { GameState, Villager } from './state';

type Point = [number, number];

const P = balance.festival.parade;
/** How far along the way, either side, a heading is taken from. */
const REACH = 0.3;

interface Day {
  key: string;
  /** The green, where the way begins and ends. */
  from: Point;
  /** The houses passed, in order; none when every house is too far. */
  stops: Point[];
  /** The cart's way, from the green round the stops and back; empty when there is no parade. */
  route: Point[];
  /** Each marcher's own way, from their place on the green and back to it. */
  ways: Map<number, { at: string; way: Point[]; length: number; wait: number }>;
  /** How many there were in the village when the places were given out. */
  count?: number;
  lags?: Map<number, { lag: number; side: number }>;
}

/** How far anyone can walk in the parade's part of the evening. */
const window = (s: GameState): number => (P.until - hoursOn(s.day).gatherAt) * walkUnitsPerDay(s);

const days = new WeakMap<GameState, Day>();

/** The walk through `points` by the ordinary ways, as one line. */
function walkThrough(s: GameState, points: readonly Point[]): Point[] {
  const way: Point[] = [];
  for (let i = 1; i < points.length; i++) way.push(...routeBetween(s, points[i - 1], points[i]).slice(way.length ? 1 : 0).map(([x, y]): Point => [x, y]));
  return way;
}

/** The houses the parade passes: the nearest unvisited one that still leaves time to walk back, again and again. */
function plan(s: GameState, green: Building): Pick<Day, 'from' | 'stops' | 'route'> {
  const from: Point = [green.x, green.y];
  // `leadLegs` is what a marcher's way, from their own place on the green, may be longer than the cart's.
  const budget = window(s) - P.maxTail - P.leadLegs;
  // A house walled in all round is passed by: the way to it would be straight through its neighbours.
  const left = s.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId !== undefined).map((b): Point => houseSpot(s, b)).filter(([x, y]) => !inSolid(s.buildings, x, y) && hasWayOut(s, [x, y]));
  const stops: Point[] = [];
  let at = from;
  let walked = 0;
  const far = (a: Point, b: Point) => travelLength(s.map, routeBetween(s, a, b));
  for (;;) {
    const near = left.map((p, i) => ({ p, i, leg: far(at, p) })).sort((a, b) => a.leg - b.leg);
    const next = near.find((n) => walked + n.leg + far(n.p, from) <= budget);
    if (!next) break;
    stops.push(next.p);
    left.splice(next.i, 1);
    walked += next.leg;
    at = next.p;
  }
  return { from, stops, route: stops.length ? walkThrough(s, [from, ...stops, from]) : [] };
}

/** Today's parade, kept until something it is made of changes: it is asked for every marcher on every frame. */
function today(s: GameState): Day | undefined {
  if (!paradeToday(s)) return undefined;
  const green = s.buildings.find((b) => b.kind === 'green' && b.done);
  if (!green) return undefined;
  // The day's walk stands until the ground it goes over changes. Kept small: it is asked for every marcher on every frame.
  const key = `${s.day}|${obstacleSignature(s)}`;
  let day = days.get(s);
  if (day?.key !== key) days.set(s, (day = { key, ...plan(s, green), ways: new Map() }));
  return day;
}

/** The cart's way round the village, starting and ending at the green; empty when there is no parade. */
export function paradeRoute(s: GameState): readonly Point[] {
  return today(s)?.route ?? [];
}

const rank = (v: Villager) => (v.job === 'musician' ? 0 : v.age >= balance.fono.minAge && isYoung(v) ? 1 : 2);

/** The order of march: the musicians, then the dancers, then everyone else. */
export function paradeOrder(s: GameState): readonly Villager[] {
  // Whoever was sent elsewhere keeps no place in the line.
  return s.villagers.filter((v) => v.task?.type !== 'go' && !isGone(s, v.id)).sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}

/** Where each one walks: how far behind the head of the line, and on which side of it. Set when the day's parade is first asked for. */
function places(s: GameState, day: Day) {
  if (day.lags && day.count === s.villagers.length) return day.lags;
  day.count = s.villagers.length;
  const order = paradeOrder(s);
  const rows = Math.ceil(order.length / P.abreast);
  const gap = rows > 1 ? Math.min(P.rowGap, P.maxTail / (rows - 1)) : P.rowGap;
  day.lags = new Map(order.map((v, i) => [v.id, { lag: Math.floor(i / P.abreast) * gap, side: (i % P.abreast) - (P.abreast - 1) / 2 }]));
  return day.lags;
}

/** The point `d` of walking along a way, and the direction it runs there: short where the way turns back on itself. */
function along(s: GameState, way: readonly Point[], length: number, d: number): { at: Point; dir: Point } {
  const point = (x: number): Point => travelAlong(s.map, way, Math.max(0, Math.min(1, x / length))) as Point;
  const [a, b] = [point(d - REACH), point(d + REACH)];
  const [dx, dy] = [(b[0] - a[0]) / (2 * REACH), (b[1] - a[1]) / (2 * REACH)];
  const scale = 1 / Math.max(1, Math.hypot(dx, dy));
  return { at: point(d), dir: [dx * scale, dy * scale] };
}

/** How far the head of the parade has walked at this fraction of the day, while there is one. */
function walked(s: GameState, dayFraction: number): number | undefined {
  const { gatherAt } = hoursOn(s.day);
  return dayFraction < gatherAt || dayFraction >= P.until ? undefined : (dayFraction - gatherAt) * walkUnitsPerDay(s);
}

/** Where a marcher is, `spot` being their place on the green; undefined outside the parade. */
export function paradeSpot(s: GameState, v: Villager, dayFraction: number, spot: Point): Point | undefined {
  const head = walked(s, dayFraction);
  const day = head === undefined ? undefined : today(s);
  if (head === undefined || !day?.route.length) return undefined;
  const at = `${spot[0]},${spot[1]}`;
  let own = day.ways.get(v.id);
  if (own?.at !== at) {
    const way = walkThrough(s, [spot, ...day.stops, spot]);
    // From the near side of the green the first house is closer than it is for the cart: they wait that much longer, so as not to get ahead of it.
    const reach = (from: Point) => travelLength(s.map, routeBetween(s, from, day.stops[0]));
    day.ways.set(v.id, (own = { at, way, length: travelLength(s.map, way), wait: Math.max(0, reach(day.from) - reach(spot)) }));
  }
  const place = places(s, day).get(v.id);
  // Whoever has further to go than the rest walks nearer the front, and who could not be back in time even so stays on the green.
  const spare = window(s) - own.length - own.wait;
  if (!place || spare < 0) return undefined;
  const d = Math.max(0, Math.min(own.length, head - Math.min(place.lag, spare) - own.wait));
  if (d <= 0 || d >= own.length) return spot;
  const { at: p, dir } = along(s, own.way, own.length, d);
  // Falls into line on leaving the green and out of it on coming back.
  const side = (place.side * P.abreastGap + P.lane) * Math.min(1, d / (2 * REACH), (own.length - d) / (2 * REACH));
  return aside(s.buildings, p, [-dir[1] * side, dir[0] * side]);
}

/** Where the cart is and which way it heads, at this fraction of the day; undefined when it is parked. */
export function paradeHead(s: GameState, dayFraction: number): { x: number; y: number; angle: number } | undefined {
  const head = walked(s, dayFraction);
  const day = head === undefined ? undefined : today(s);
  if (head === undefined || !day?.route.length) return undefined;
  const length = travelLength(s.map, day.route);
  // Once it pulls up short of the green, where the company is coming back to, it is parked.
  const d = head + P.cartLead;
  if (d >= length - P.cartStop) return undefined;
  const { at, dir } = along(s, day.route, length, d);
  const point = (x: number) => travelAlong(s.map, day.route, x / length);
  const on = point(d);
  let [from, to] = [on, point(d + REACH)];
  // At a turn back the way ahead may not have left the spot yet.
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1e-3) [from, to] = [point(d - REACH), on];
  return { x: at[0] - dir[1] * P.lane, y: at[1] + dir[0] * P.lane, angle: Math.atan2(to[1] - from[1], to[0] - from[0]) };
}
