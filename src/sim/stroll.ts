import balance from './balance.json';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerDay } from './orders';
import { distanceToPaths, pathSamples } from './paths';
import { blockedAt, pathLength, pointAlong, routeBetween, type Pt } from './pathfinding';
import { createRng } from './rng';
import type { GameState, Villager } from './state';

/**
 * What someone with nothing to do does with the working day: a walk up and down the village's paths, stopping here and there,
 * now and then stepping off onto the grass. The whole day is laid out from the map's seed, the villager and the day, so asking
 * where they are is repeatable and needs nothing saved.
 */

const S = balance.stroll;
const { atWork: START, leaveWork: END } = balance.orders.workDay;

/** Idle, with no order, and old enough to be out on their own. */
export const strolls = (v: Villager): boolean => v.job === 'idle' && !v.task && v.age >= S.minAge;

/** One stretch of the day: walking `path` from `from` to `to`, or standing (a path of one point). */
interface Leg {
  from: number;
  to: number;
  path: readonly Pt[];
}

const cache = new WeakMap<GameState, Map<number, { key: string; legs: Leg[] }>>();

const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** A street as points about half a unit apart, so a stroll can stop or turn anywhere along it. */
function evenly(line: readonly Pt[]): Pt[] {
  const n = Math.max(1, Math.ceil(pathLength(line) / 0.5));
  return Array.from({ length: n + 1 }, (_, i) => pointAlong(line, i / n));
}

function lay(s: GameState, v: Villager, anchor: Pt): Leg[] {
  const rng = createRng(Math.imul(s.map.seed ?? 0, 31) ^ Math.imul(v.id, 0x9e3779b1) ^ Math.imul(s.day + 1, 0x85ebca6b));
  const between = ([lo, hi]: number[]) => lo + rng() * (hi - lo);
  const pace = walkUnitsPerDay(s) * S.pace;
  const legs: Leg[] = [];
  let now = START;
  let here: Pt = anchor;

  const stand = (seconds: number) => {
    const to = now + seconds / DAYLIGHT_SECONDS_PER_DAY;
    legs.push({ from: now, to, path: [here] });
    now = to;
  };
  const walk = (path: readonly Pt[]) => {
    const length = pathLength(path);
    if (length < 1e-6) return;
    const to = now + length / pace;
    legs.push({ from: now, to, path });
    now = to;
    here = path[path.length - 1];
  };
  const pause = () => stand(between(S.pauseSeconds));
  // Only what is near enough to be in the way: a plan is made for every stroller every day, and a map has thousands of trees.
  const around = { map: s.map, buildings: s.buildings, plots: s.plots, nodes: s.nodes.filter((n) => Math.hypot(n.x - anchor[0], n.y - anchor[1]) <= S.range + 3) };
  /** Whether the straight walk to `spot` is open ground all the way. */
  const clear = (spot: Pt) => {
    const reach = gap(here, spot) + 1.5;
    const close = { ...around, nodes: around.nodes.filter((n) => Math.abs(n.x - here[0]) < reach && Math.abs(n.y - here[1]) < reach) };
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

  const streets = s.map.paths.map((p) => evenly(pathSamples(p))).map((pts) => pts.filter((p) => gap(p, anchor) <= S.range)).filter((pts) => pts.length > 1);
  stand(rng() * S.firstPauseSeconds);

  if (!streets.length) {
    while (now < END) {
      const angle = rng() * 2 * Math.PI;
      const r = 1 + rng() * (S.homeRadius - 1);
      const spot: Pt = [anchor[0] + Math.cos(angle) * r, anchor[1] + Math.sin(angle) * r];
      // A full route search here: the anchor may be inside a plot, which no straight walk leaves.
      if (!blockedAt(around, spot[0], spot[1])) walk(routeBetween(s, here, spot));
      pause();
    }
    return legs;
  }

  // Set out for the nearest point of a path.
  let street = streets[0];
  let at = 0;
  for (const pts of streets) pts.forEach((p, i) => {
    if (gap(p, anchor) < gap(street[at], anchor)) [street, at] = [pts, i];
  });
  /** A point of the street, a little to one side of its middle: each person keeps their own line. */
  const side = (rng() * 2 - 1) * S.sideways;
  const lane = (pts: Pt[], i: number): Pt => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = gap(a, b) || 1;
    return [pts[i][0] - ((b[1] - a[1]) / len) * side, pts[i][1] + ((b[0] - a[0]) / len) * side];
  };
  walk(routeBetween(s, anchor, lane(street, at)));

  let dir = rng() < 0.5 ? -1 : 1;
  while (now < END) {
    if (rng() < S.turnChance) dir = -dir;
    if (at + dir < 0 || at + dir >= street.length) dir = -dir;
    const steps = Math.max(1, Math.round(between(S.walk) / 0.5));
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
      const along = (rng() * 2 - 1) * 0.8;
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const spot: Pt = [here[0] - uy * out + ux * along, here[1] + ux * out + uy * along];
      // Only onto open grass, not over to the next street.
      if (distanceToPaths(s, spot[0], spot[1]) > 0.5) detour(spot);
    }
    // Where another street meets this one, they may turn into it.
    for (const pts of streets) {
      if (pts === street || rng() >= S.junctionChance) continue;
      const i = pts.findIndex((p) => gap(p, street[at]) <= S.junctionReach);
      if (i < 0) continue;
      [street, at] = [pts, i];
      walk([here, lane(street, at)]); // a few steps across the corner
      break;
    }
  }
  return legs;
}

/**
 * Where a stroller is `w` of the way (0..1) through the working day, starting from `anchor` (their door, or where they wait).
 * At 0 they are at the anchor; at 1 wherever the walk had got to.
 */
export function strollPosition(s: GameState, v: Villager, anchor: Pt, w: number): Pt {
  let byId = cache.get(s);
  if (!byId) cache.set(s, (byId = new Map()));
  // Trees come and go all day and barely matter to a stroll, so they are left out: a new plan would move people.
  const key = `${s.day}|${anchor[0]},${anchor[1]}|${s.map.paths.map((p) => p.id).join()}|${s.buildings.length}|${s.plots.length}`;
  let plan = byId.get(v.id);
  if (!plan || plan.key !== key) byId.set(v.id, (plan = { key, legs: lay(s, v, anchor) }));
  const t = START + Math.min(1, Math.max(0, w)) * (END - START);
  let lo = 0;
  let hi = plan.legs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (plan.legs[mid].to < t) lo = mid + 1;
    else hi = mid;
  }
  const leg = plan.legs[lo];
  if (!leg) return anchor;
  return pointAlong(leg.path, (t - leg.from) / (leg.to - leg.from || 1));
}
