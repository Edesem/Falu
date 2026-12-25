/**
 * The people of a neighbouring village and where they are through the day: out of their house in the morning, about the
 * lanes with a stop at the well, the green or the church, and in again at dusk. They are scenery, not villagers: they take
 * no orders and use up nothing. It is all worked out from the village, the person and the day, and never saved.
 */
import balance from './balance.json';
import { leaveWorkOn } from './dayHours';
import families from './families.json';
import { villageLayout, within, type VillageLayout } from './neighbourLayout';
import { nameOfSex } from './names';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerDay } from './orders';
import { pathLength, pointAlong, type Pt } from './pathfinding';
import { textHash } from './regionalStyles';
import { createRng } from './rng';
import type { GameState } from './state';
import { evenly, type Leg } from './stroll';
import { inWater } from './world';

const F = balance.neighbours.folk;
const { atWork: START } = balance.orders.workDay;
/** What people stop at when it stands beside a lane. */
const SIGHTS = new Set<string>(['well', 'bench', 'noticeBoard', 'linden', 'maypole', 'flowerBed', 'churchyard', 'waysideCross']);
/** Ids start here, far above any villager's. */
const FIRST_ID = 1_000_000;

export interface NeighbourPerson {
  id: number;
  /** Which neighbouring village they live in. */
  village: number;
  /** The house plot they live on. */
  home: number;
  name: string;
  sex: 'f' | 'm';
  age: number;
  married: boolean;
}

export interface FolkPlace {
  at: Pt;
  /** What they have stopped to look at. */
  facing?: Pt;
}

/** The lanes as points to walk between. */
interface Lanes {
  points: Pt[];
  /** The way across the lane at each point, for keeping to one side of it. */
  across: Pt[];
  links: number[][];
  /** The houses with a gate on a lane: just inside it, and the lane's point outside. */
  gates: { door: Pt; out: number }[];
  sights: { point: number; facing: Pt }[];
  /** For each point walked to so far, the way there and how far it is, from every point. */
  ways: Map<number, { next: number[]; far: number[] }>;
}

const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lanesOf = new WeakMap<VillageLayout, Lanes>();
const folkOf = new WeakMap<VillageLayout, NeighbourPerson[]>();
const plans = new WeakMap<VillageLayout, Map<number, { day: number; legs: (Leg & { facing?: Pt })[] }>>();

function nearest(points: Pt[], to: Pt): number {
  let best = 0;
  for (let i = 1; i < points.length; i++) if (gap(points[i], to) < gap(points[best], to)) best = i;
  return best;
}

function lanesFor(s: GameState, layout: VillageLayout): Lanes {
  const known = lanesOf.get(layout);
  if (known) return known;
  const points: Pt[] = [];
  const across: Pt[] = [];
  for (const lane of layout.lanes) {
    const line = evenly(lane);
    line.forEach((p, i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const len = gap(a, b) || 1;
      points.push(p);
      across.push([-(b[1] - a[1]) / len, (b[0] - a[0]) / len]);
    });
  }
  // Near enough to step over: the next point of the lane, or another lane where they meet.
  const joined = (a: Pt, b: Pt) => a !== b && gap(a, b) <= balance.stroll.junctionReach && !inWater(s.map, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const links = points.map((a) => points.flatMap((b, j) => (joined(a, b) ? [j] : [])));
  const gates = layout.plots.flatMap((plot) => {
    const front = within(plot, 0, -plot.h / 2, 0, 0);
    const door = within(plot, 0, -plot.h / 2 + F.doorDepth, 0, 0);
    const out = nearest(points, [front.x, front.y]);
    // A house that stands back from the lanes has no gate to walk out of.
    return points.length && gap(points[out], [front.x, front.y]) <= F.gateReach ? [{ door: [door.x, door.y] as Pt, out }] : [];
  });
  const sights = layout.pieces.flatMap((o) => {
    if (!SIGHTS.has(o.kind) || !points.length) return [];
    const point = nearest(points, [o.x, o.y]);
    return gap(points[point], [o.x, o.y]) <= F.sightReach + Math.max(o.w, o.h) / 2 ? [{ point, facing: [o.x, o.y] as Pt }] : [];
  });
  const lanes = { points, across, links, gates, sights, ways: new Map() };
  lanesOf.set(layout, lanes);
  return lanes;
}

/** The shortest way along the lanes to `goal` from every point: which point comes next, and how far it is (Infinity across water). */
function waysTo(l: Lanes, goal: number): { next: number[]; far: number[] } {
  const known = l.ways.get(goal);
  if (known) return known;
  const far = l.points.map(() => Infinity);
  const next = l.points.map(() => -1);
  const open = new Set([goal]);
  far[goal] = 0;
  while (open.size) {
    let i = -1;
    for (const j of open) if (i < 0 || far[j] < far[i]) i = j;
    open.delete(i);
    for (const j of l.links[i]) {
      const d = far[i] + gap(l.points[i], l.points[j]);
      if (d >= far[j]) continue;
      far[j] = d;
      next[j] = i;
      open.add(j);
    }
  }
  const ways = { next, far };
  l.ways.set(goal, ways);
  return ways;
}

/** The people of the neighbour at `index` who are seen about. */
export function neighbourFolk(s: GameState, index: number): NeighbourPerson[] {
  const layout = villageLayout(s, index);
  const known = folkOf.get(layout);
  if (known) return known;
  const n = s.neighbours[index];
  const { gates } = lanesFor(s, layout);
  const rng = createRng(textHash(`${n.name} folk`) ^ (s.map.seed ?? 0));
  const names = families.givenNames[n.culture];
  const from = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));
  const folk = Array.from({ length: gates.length ? F.count[n.size] : 0 }, (_, k): NeighbourPerson => {
    const roll = rng();
    const stage = roll < F.children ? 'child' : roll < F.children + F.elders ? 'elder' : 'adult';
    const sex = rng() < 0.5 ? 'f' : 'm';
    return {
      id: FIRST_ID * (index + 1) + k,
      village: index,
      home: k % gates.length,
      name: nameOfSex(names, sex, rng),
      sex,
      age: from(F.ages[stage]),
      married: rng() < F.married[stage],
    };
  });
  folkOf.set(layout, folk);
  return folk;
}

/** One person's day, from their door and back to it. */
function planDay(s: GameState, l: Lanes, p: NeighbourPerson): (Leg & { facing?: Pt })[] {
  const rng = createRng(textHash(`${s.neighbours[p.village].name} ${p.id} ${s.day}`) ^ (s.map.seed ?? 0));
  const { door, out } = l.gates[p.home];
  const pace = walkUnitsPerDay(s) * F.pace;
  const end = leaveWorkOn(s.day) - rng() * F.homeBefore;
  const side = (rng() * 2 - 1) * balance.stroll.sideways;
  const spot = (i: number): Pt => [l.points[i][0] + l.across[i][0] * side, l.points[i][1] + l.across[i][1] * side];
  const home = waysTo(l, out).far;
  const reachable = l.points.flatMap((_, i) => (home[i] < Infinity ? [i] : []));
  const sights = l.sights.filter((q) => home[q.point] < Infinity);

  const legs: (Leg & { facing?: Pt })[] = [];
  let now = START + rng() * F.outBy;
  let at = out;
  const walk = (path: Pt[]) => {
    const to = now + pathLength(path) / pace;
    if (to > now) legs.push({ from: now, to, path });
    now = to;
  };
  const way = (from: number, goal: number): Pt[] => {
    const { next } = waysTo(l, goal);
    const path = [spot(from)];
    for (let i = from; i !== goal; ) path.push(spot((i = next[i])));
    return path;
  };
  walk([door, spot(out)]);
  for (;;) {
    const sight = sights.length && rng() < F.sightChance ? sights[Math.floor(rng() * sights.length)] : undefined;
    const goal = sight?.point ?? reachable[Math.floor(rng() * reachable.length)];
    const path = way(at, goal);
    const pause = (F.pauseSeconds[0] + rng() * (F.pauseSeconds[1] - F.pauseSeconds[0])) / DAYLIGHT_SECONDS_PER_DAY;
    // Only as far as leaves time to be in by dusk.
    const back = [...way(goal, out), door];
    if (now + (pathLength(path) + pathLength(back)) / pace + pause > end) break;
    walk(path);
    at = goal;
    legs.push({ from: now, to: now + pause, path: [spot(at)], ...(sight && { facing: sight.facing }) });
    now += pause;
  }
  walk([...way(at, out), door]);
  return legs;
}

/** Where someone of a neighbouring village is at a fraction of today, or null while they are indoors. */
export function folkPlace(s: GameState, p: NeighbourPerson, dayFraction: number): FolkPlace | null {
  const layout = villageLayout(s, p.village);
  let byId = plans.get(layout);
  if (!byId) plans.set(layout, (byId = new Map()));
  let plan = byId.get(p.id);
  if (plan?.day !== s.day) byId.set(p.id, (plan = { day: s.day, legs: planDay(s, lanesFor(s, layout), p) }));
  const leg = plan.legs.find((g) => dayFraction >= g.from && dayFraction < g.to);
  if (!leg) return null;
  return { at: pointAlong(leg.path, (dayFraction - leg.from) / (leg.to - leg.from)), ...(leg.facing && { facing: leg.facing }) };
}
