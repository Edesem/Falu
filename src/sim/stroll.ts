import balance from './balance.json';
import { leaveWorkOn } from './dayHours';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerDay } from './orders';
import { distanceToPaths, laidSamples } from './paths';
import { inWater } from './world';
import { blockedAt, findPath, obstacleSignature, pathLength, pointAlong, type Pt } from './pathfinding';
import { travelAlong, travelLength } from './roads';
import { createRng } from './rng';
import type { GameMap, Path } from './map';
import type { GameState, Lead, Villager } from './state';

/**
 * What someone with nothing to do does with the working day: a walk up and down the village's paths, stopping here and there,
 * now and then stepping off onto the grass. The day is laid out from the map's seed, the villager and the day, so asking
 * where they are is repeatable and needs nothing saved. When the village changes mid-day, what they have already walked
 * stands and the rest is laid out again from where they are.
 */

const S = balance.stroll;
const { atWork: START } = balance.orders.workDay;

/** Idle, with no order, and old enough to be out on their own. */
export const strolls = (v: Villager): boolean => v.job === 'idle' && !v.task && v.age >= S.minAge;

/** One stretch of the day: walking `path` from `from` to `to`, or standing (a path of one point). */
export interface Leg {
  from: number;
  to: number;
  path: readonly Pt[];
  /** Set on the walk that gets them back to where they stroll, from wherever they were. */
  back?: boolean;
}

export interface Plan {
  key: string;
  /** What the village looked like when it was laid out. */
  world: string;
  legs: Leg[];
  /** The latest moment anyone has asked about: nothing before it may change. */
  seen: number;
}

const cache = new WeakMap<GameState, Map<number, Plan>>();

/** A villager's plan for the day, as a save holds it. */
export type SavedStroll = [villagerId: number, plan: Plan];

const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * How hard a stroll looks for a way (straight-line tests). A search for somewhere there is no way to, say across a stream,
 * covers the whole map before it gives up, and a stroll is never worth that.
 */
const SEARCH_CHECKS = 20000;

/** How far apart, in units, the points of a street are: a stroll stops and turns only at them. */
const SPACING = 0.5;

/** Ways already looked for, found or not, until the village changes: a household asks the same ones. */
const found = new WeakMap<GameState, { world: string; ways: Map<string, Pt[] | null> }>();

function wayTo(s: GameState, world: string, a: Pt, b: Pt): Pt[] | null {
  let memo = found.get(s);
  if (!memo || memo.world !== world) found.set(s, (memo = { world, ways: new Map() }));
  const key = `${a.join()}>${b.join()}`;
  let way = memo.ways.get(key);
  if (way === undefined) memo.ways.set(key, (way = findPath(s, a, b, undefined, SEARCH_CHECKS)));
  return way;
}

function crossesWater(s: GameState, a: Pt, b: Pt): boolean {
  const n = Math.ceil(gap(a, b) / 0.25);
  return Array.from({ length: n }, (_, i) => pointAlong([a, b], (i + 1) / n)).some((p) => inWater(s.map, p[0], p[1]));
}

const resampled = new WeakMap<Path, { line: readonly Pt[]; points: Pt[] }>();

/** A street as points about `SPACING` apart, so a stroll can stop or turn anywhere along it. */
export function evenly(path: Path): Pt[] {
  const line = laidSamples(path);
  let hit = resampled.get(path);
  if (!hit || hit.line !== line) {
    const n = Math.max(1, Math.ceil(pathLength(line) / SPACING));
    resampled.set(path, (hit = { line, points: Array.from({ length: n + 1 }, (_, i) => pointAlong(line, i / n)) }));
  }
  return hit.points;
}

/** The stretches of the streets within reach of `anchor`, each unbroken: a street that leaves and comes back is two of them. */
function nearStreets(s: GameState, anchor: Pt): Pt[][] {
  const out: Pt[][] = [];
  for (const path of s.map.paths) {
    if (laidSamples(path).length < 2) continue; // nothing paved yet
    let run: Pt[] = [];
    for (const p of evenly(path)) {
      if (gap(p, anchor) <= S.range) run.push(p);
      else {
        if (run.length > 1) out.push(run);
        run = [];
      }
    }
    if (run.length > 1) out.push(run);
  }
  return out;
}

/** Lays the walk out from `from` at the moment `start`, round `anchor`. `fresh` is the day's first setting out. */
function lay(s: GameState, v: Villager, anchor: Pt, from: Pt, start: number, fresh: boolean, day = s.day): Leg[] {
  const end = leaveWorkOn(day);
  const rng = createRng(Math.imul(s.map.seed ?? 0, 31) ^ Math.imul(v.id, 0x9e3779b1) ^ Math.imul(day + 1, 0x85ebca6b));
  const between = ([lo, hi]: number[]) => lo + rng() * (hi - lo);
  const pace = walkUnitsPerDay(s, day) * S.pace;
  const village = obstacleSignature(s);
  const legs: Leg[] = [];
  let now = start;
  let here: Pt = from;

  const stand = (seconds: number) => {
    const to = now + seconds / DAYLIGHT_SECONDS_PER_DAY;
    legs.push({ from: now, to, path: [here] });
    now = to;
  };
  const walk = (path: readonly Pt[], back?: boolean) => {
    const length = travelLength(s.map, path);
    if (length < 1e-6) return;
    const to = now + length / pace;
    legs.push({ from: now, to, path, ...(back && { back }) });
    now = to;
    here = path[path.length - 1];
  };
  const pause = () => stand(between(S.pauseSeconds));
  // Only what is near enough to be in the way: a plan is made for every stroller every day, and a map has thousands of trees.
  const around = { map: s.map, buildings: s.buildings, plots: s.plots, nodes: s.nodes.filter((n) => Math.hypot(n.x - anchor[0], n.y - anchor[1]) <= S.range + 3) };
  /** Whether the straight walk to `spot` is open ground all the way. */
  const clear = (spot: Pt) => {
    const reach = gap(here, spot) + 1.5;
    // Far from home (after an order, say) the trees near home are not the ones in the way.
    const pool = gap(here, anchor) <= S.range + 2 && gap(spot, anchor) <= S.range + 2 ? around.nodes : s.nodes;
    const close = { ...around, nodes: pool.filter((n) => Math.abs(n.x - here[0]) < reach && Math.abs(n.y - here[1]) < reach) };
    const n = Math.ceil(gap(here, spot) / 0.25);
    for (let i = 1; i <= n; i++) {
      const p = pointAlong([here, spot], i / n);
      if (blockedAt(close, p[0], p[1])) return false;
    }
    return true;
  };
  /** Over the grass to a spot and, after a look round, back. Skipped if the spot is taken or out of the way. */
  const detour = (spot: Pt) => {
    if (!clear(spot)) return;
    const out = [here, spot];
    walk(out);
    pause();
    walk([...out].reverse());
  };

  /** Potters about the anchor: what there is to do with no path to walk. */
  const potter = () => {
    // Left far from home, they head back first.
    if (gap(here, anchor) > S.homeRadius + 1) walk(findPath(s, here, anchor) ?? [here], true);
    while (now < end) {
      const angle = rng() * 2 * Math.PI;
      const r = 1 + rng() * (S.homeRadius - 1);
      const spot: Pt = [anchor[0] + Math.cos(angle) * r, anchor[1] + Math.sin(angle) * r];
      if (clear(spot)) walk([here, spot]);
      else if (!blockedAt(around, spot[0], spot[1]) && !crossesWater(s, here, spot)) {
        // Round whatever is in the way (the anchor may be inside a plot), but not on a long way round.
        const way = wayTo(s, village, here, spot);
        if (way && pathLength(way) <= S.detourLimit * gap(here, spot)) walk(way);
      }
      pause();
    }
    return legs;
  };

  const streets = nearStreets(s, anchor);
  if (fresh) stand(rng() * S.firstPauseSeconds);
  if (!streets.length) return potter();

  /** A point of the street, a little to one side of its middle: each person keeps their own line. */
  const side = (rng() * 2 - 1) * S.sideways;
  const lane = (pts: Pt[], i: number): Pt => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = gap(a, b) || 1;
    return [pts[i][0] - ((b[1] - a[1]) / len) * side, pts[i][1] + ((b[0] - a[0]) / len) * side];
  };
  // Set out for the nearest point of a path that can be walked to: the nearest of all may be over the water.
  const nearest = streets
    .map((pts) => ({ pts, at: pts.reduce((best, p, i) => (gap(p, here) < gap(pts[best], here) ? i : best), 0) }))
    .sort((a, b) => gap(a.pts[a.at], here) - gap(b.pts[b.at], here));
  let street = nearest[0].pts;
  let at = 0;
  let way: Pt[] | null = null;
  for (const c of nearest.slice(0, S.streetsTried)) {
    way = wayTo(s, village, here, lane(c.pts, c.at));
    if (way) {
      [street, at] = [c.pts, c.at];
      break;
    }
  }
  if (!way) return potter(); // all across water with no crossing
  walk(way, true);

  let dir = rng() < 0.5 ? -1 : 1;
  while (now < end) {
    if (rng() < S.turnChance) dir = -dir;
    if (at + dir < 0 || at + dir >= street.length) dir = -dir;
    const steps = Math.max(1, Math.round(between(S.walk) / SPACING));
    const route: Pt[] = [here];
    for (let k = 0; k < steps && at + dir >= 0 && at + dir < street.length; k++) {
      at += dir;
      route.push(lane(street, at));
    }
    walk(route);
    pause();
    if (rng() < S.grassChance) {
      const a = street[Math.max(0, at - 1)];
      const b = street[Math.min(street.length - 1, at + 1)];
      const len = gap(a, b) || 1;
      const out = between(S.grassDistance) * (rng() < 0.5 ? -1 : 1);
      const along = (rng() * 2 - 1) * S.grassAlong;
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const spot: Pt = [here[0] - uy * out + ux * along, here[1] + ux * out + uy * along];
      // Only onto open grass, not over to the next street.
      if (distanceToPaths(s, spot[0], spot[1]) > S.grassClear) detour(spot);
    }
    // Where another street meets this one, they may turn into it.
    for (const pts of streets) {
      if (pts === street || rng() >= S.junctionChance) continue;
      const i = pts.findIndex((p) => gap(p, street[at]) <= S.junctionReach);
      if (i < 0 || !clear(lane(pts, i))) continue;
      [street, at] = [pts, i];
      walk([here, lane(street, at)]); // a few steps across the corner
      break;
    }
  }
  return legs;
}

/** Where the plan has them at the moment `t`. */
function spotAt(map: GameMap, legs: Leg[], t: number): Pt | null {
  let lo = 0;
  let hi = legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (legs[mid].to < t) lo = mid + 1;
    else hi = mid;
  }
  const leg = legs[lo];
  return leg ? travelAlong(map, leg.path, (t - leg.from) / (leg.to - leg.from || 1)) : null;
}

/** The plan up to the moment `t`, the leg under way cut short where they have got to. */
function upTo(map: GameMap, legs: Leg[], t: number): Leg[] {
  return legs.filter((l) => l.from < t).map((l) => {
    if (l.to <= t) return l;
    const share = (t - l.from) / (l.to - l.from);
    const walked = share * travelLength(map, l.path);
    const path: Pt[] = [l.path[0]];
    for (let i = 1, gone = 0; i < l.path.length && (gone += travelLength(map, [l.path[i - 1], l.path[i]])) < walked; i++) path.push(l.path[i]);
    path.push(travelAlong(map, l.path, share));
    return { ...l, to: t, path };
  });
}

/** A number that changes when something is built, moved or taken down, or a street is drawn or removed. */
function worldMarks(s: GameState, anchor: Pt): string {
  let sum = 0;
  for (const b of s.buildings) sum += b.x * 7 + b.y * 13 + b.rot;
  for (const p of s.plots) sum += p.x * 17 + p.y * 19 + p.rot;
  for (const path of s.map.paths) for (const q of path.points) sum += q[0] * 23 + q[1] * 29;
  // As coarse as the ways themselves (`paths.rerouteSections`): a plan for every section laid would stall the game.
  for (const path of s.map.paths) sum += Math.floor((path.built ?? -1) / balance.paths.rerouteSections) * 31;
  // Trees come and go all day and barely matter to a stroll, so they are left out.
  return `${anchor[0]},${anchor[1]}|${s.buildings.length}|${s.plots.length}|${s.map.paths.length}|${sum}`;
}

/**
 * Where a stroller is at a fraction of the day, within the working day, round `anchor` (their door, or where they wait).
 * The day starts at the anchor, or at `setOut` where an order or a finished build left them, and ends wherever the walk has got to.
 */
export function strollPosition(s: GameState, v: Villager, anchor: Pt, dayFraction: number, setOut?: Lead): Pt {
  let byId = cache.get(s);
  if (!byId) cache.set(s, (byId = new Map()));
  const start = setOut ? setOut.at : START;
  const from: Pt = setOut ? [setOut.x, setOut.y] : anchor;
  const t = Math.min(leaveWorkOn(s.day), Math.max(start, dayFraction));
  const key = planKey(s.day, start, setOut && from);
  const world = worldMarks(s, anchor);
  let plan = byId.get(v.id);
  if (!plan || plan.key !== key) byId.set(v.id, (plan = takeLaidAhead(s, v, key, world) ?? { key, world, legs: lay(s, v, anchor, from, start, true), seen: start }));
  else if (plan.world !== world) {
    const here = spotAt(s.map, plan.legs, plan.seen) ?? from;
    plan.legs = [...upTo(s.map, plan.legs, plan.seen), ...lay(s, v, anchor, here, plan.seen, false)];
    plan.world = world;
  }
  plan.seen = Math.max(plan.seen, t);
  return spotAt(s.map, plan.legs, t) ?? from;
}

const planKey = (day: number, start: number, from?: Pt) => `${day}|${start}|${from ? from.join() : ''}`;

/** Tomorrow's plans, with all that stood in the way when they were laid out (`obstacleSignature`). */
const aheadPlans = new WeakMap<GameState, Map<number, { plan: Plan; village: string }>>();

/** Lays out tomorrow's walk round `anchor` tonight, so that dawn need not lay out everyone's at once. */
export function layAhead(s: GameState, v: Villager, anchor: Pt): void {
  let byId = aheadPlans.get(s);
  if (!byId) aheadPlans.set(s, (byId = new Map()));
  const day = s.day + 1;
  const world = worldMarks(s, anchor);
  const plan = { key: planKey(day, START), world, legs: lay(s, v, anchor, anchor, START, true, day), seen: START };
  byId.set(v.id, { plan, village: obstacleSignature(s) });
}

/** The plan laid out last night, if it is what would be laid out now, as in a game loaded since: not after a tree is felled, a house has grown or the green is dressed. */
function takeLaidAhead(s: GameState, v: Villager, key: string, world: string): Plan | undefined {
  const ahead = aheadPlans.get(s)?.get(v.id);
  aheadPlans.get(s)?.delete(v.id);
  return ahead && ahead.plan.key === key && ahead.plan.world === world && ahead.village === obstacleSignature(s) ? ahead.plan : undefined;
}

/** Runs `ask`, which looks at a moment still to come, without a stroller's plan being settled up to it. */
export function withoutSeeing(s: GameState, villagerId: number, ask: () => void): void {
  const plan = cache.get(s)?.get(villagerId);
  const seen = plan?.seen;
  ask();
  if (!plan) cache.get(s)?.delete(villagerId);
  else {
    plan.seen = seen!;
    cache.get(s)!.set(villagerId, plan);
  }
}

/**
 * When the way back in a villager's plan ends: after an order, the walk from where it left them. A walk laid out again
 * on the way is two legs. `strollPosition` must have laid today's plan out; undefined when there is no way to walk back.
 */
export function wayBackEnd(s: GameState, villagerId: number): number | undefined {
  const legs = cache.get(s)?.get(villagerId)?.legs ?? [];
  let i = legs.findIndex((l) => l.back);
  if (i < 0) return undefined;
  while (legs[i + 1]?.back) i++;
  return legs[i].to;
}

/**
 * Today's walks as they stand, for a save. A walk laid out again from scratch would not match one that was changed
 * part way through the day, so a loaded game is given the very same ones.
 */
export function exportStrolls(s: GameState): SavedStroll[] {
  const today = [...(cache.get(s) ?? [])].filter(([, plan]) => plan.key.startsWith(`${s.day}|`));
  return today.map(([id, plan]) => [id, plan]);
}

export function importStrolls(s: GameState, saved: SavedStroll[]): void {
  cache.set(s, new Map(saved));
}
