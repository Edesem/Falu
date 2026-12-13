import balance from './balance.json';
import { calendarOf } from './calendar';
import { storageCap } from './building';
import { buildSpeedFor } from './cultures';
import { JOB_SPECS, canWork, hasRoomFor as jobHasRoom } from './jobs';
import { NODE_YIELD, bearsBerries, gatherable, harvestNode, isSapling, isStump, loadFrom, type GameNode, type NodeKind } from './nodes';
import { fullName } from './names';
import { noteBuilt } from './unlocks';
import { pointInObb } from './geom';
import type { Building } from './map';
import { inRegion } from './world';
import { addLog, ageGroupOf, familyOf, type GameState, type Resources, type Task, type Villager } from './state';

const O = balance.orders;
const W = balance.work;

/** `dayFraction` is when in the day the order is given, so walks start where the villager is shown. */
export type OrderTarget =
  /**
   * `from` (on every variant) is where the villager is drawn when the order is given, if they are not already walking
   * (the sim cannot see their job route). Walks start there at the shared pace instead of the view racing them over.
   */
  | { type: 'node'; id: number; dayFraction?: number; from?: [number, number] }
  | { type: 'building'; id: number; dayFraction?: number; from?: [number, number] }
  | { type: 'point'; x: number; y: number; dayFraction?: number; from?: [number, number] };

const VERB: Record<NodeKind, string> = { tree: 'chop trees', stone: 'break stone', bush: 'pick berries', outcrop: 'break rock' };
const NAME: Record<NodeKind, string> = { tree: 'tree', stone: 'stone', bush: 'bush', outcrop: 'rock outcrop' };

/** The middle of the village's houses; the middle of the clearing (or of the map) if there are none. Paths do not move it. */
export function villageCentre(s: GameState): [number, number] {
  const houses = s.buildings.filter((b) => b.kind === 'house');
  if (houses.length) return [houses.reduce((t, b) => t + b.x, 0) / houses.length, houses.reduce((t, b) => t + b.y, 0) / houses.length];
  const c = s.map.clearing;
  return c ? [c.x + c.w / 2, c.y + c.h / 2] : [s.map.width / 2, s.map.height / 2];
}

/** Where a villager sets out from: the middle of their house, or of the street if the family has none. */
export function homePoint(s: GameState, v: Villager): [number, number] {
  const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId);
  return house ? [house.x, house.y] : villageCentre(s);
}

/** Beside the door on the yard side, not inside the walls: where a villager "at home" stands. */
export function yardPoint(b: Pick<Building, 'x' | 'y' | 'rot'>): [number, number] {
  const [lx, ly] = [0.46, 0.12];
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/**
 * Where a gatherer's loads go and their trips set out from: the door of the house their family lives in (the
 * scattered yard spot if the family has no house). The view walks this route and `tripTimes` measures it.
 */
export function dropOffPoint(s: GameState, v: Villager): [number, number] {
  const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId);
  return house ? yardPoint(house) : yardOf(s, v);
}

/** A stable pseudo-random number in [0, 1) from a villager id and a salt, so the scatter needs no saved state. */
function hash01(id: number, salt: number): number {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** How far from the yard (or the village centre) a villager "at home" may stand, and how many spots are tried. */
const SCATTER_RADIUS = 2.6;
const SCATTER_TRIES = 12;

/**
 * Where a villager "at home" stands: somewhere of their own near their family's house (or the village centre if they
 * have none), off the house, lake and clay, so the village is scattered rather than bunched. Derived from the villager's id and
 * static terrain only, so it is the same on every run, does not move as the village changes, and is not saved.
 */
export function yardOf(s: GameState, v: Villager): [number, number] {
  const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId);
  const { map } = s;
  // Houseless families use the middle of the clearing (or map), not villageCentre, which moves as houses are built.
  const still: [number, number] = map.clearing ? [map.clearing.x + map.clearing.w / 2, map.clearing.y + map.clearing.h / 2] : [map.width / 2, map.height / 2];
  const [cx, cy] = house ? yardPoint(house) : still;
  // Only things that never move are checked (map edge, lake, clay, the family's own house), so the spot does not
  // jump when something is built, a path drawn or a tree felled: walks are measured from it.
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x <= map.width && y <= map.height && !inRegion(map, 'pond', x, y) && !inRegion(map, 'clay', x, y) && !(house && pointInObb([x, y], house));
  for (let i = 0; i < SCATTER_TRIES; i++) {
    const a = hash01(v.id, 2 * i) * Math.PI * 2;
    const r = (0.5 + 0.5 * hash01(v.id, 2 * i + 1)) * SCATTER_RADIUS;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (free(x, y)) return [x, y];
  }
  return [cx, cy];
}

/** Working-age villagers with neither a job nor an order. */
export function idleVillagers(s: GameState): Villager[] {
  return s.villagers.filter((v) => canWork(v) && v.job === 'idle' && !v.task);
}

/** How fast a villager works at a task, compared with a plain adult. */
function speed(s: GameState, v: Villager, skill: keyof typeof JOB_SPECS): number {
  const group = ageGroupOf(v);
  let m = group === 'child' ? W.childSpeed : group === 'elder' ? W.elderSpeed : 1;
  m *= 1 + Math.min(W.maxSkill, v.skills[skill] ?? 0);
  const fam = familyOf(s, v);
  if (fam.cold || fam.hungry) m *= balance.hardship.speed;
  return m;
}

/** How far someone walks in a day: slower in winter. The one place walking pace is decided. */
export function winterFactor(s: GameState, day = s.day): number {
  return calendarOf(day).season === 'winter' ? O.winterSpeed : 1;
}

/** Units walked in a day, at the pace of the season on `day` (default today). */
export function walkUnitsPerDay(s: GameState, day = s.day): number {
  return O.walkUnitsPerDay * winterFactor(s, day);
}

/** The fraction of a day a round trip to a node takes: walking there and back, and gathering a load. */
export function tripTimes(s: GameState, v: Villager, kind: NodeKind, x: number, y: number, load: number) {
  const [hx, hy] = dropOffPoint(s, v);
  const distance = Math.hypot(x - hx, y - hy);
  const season = winterFactor(s);
  const rate = (GATHER_ROUTE_SECONDS / O.gather[kind].secondsPerUnit) * speed(s, v, O.skill[kind] as keyof typeof JOB_SPECS) * season;
  const walk = (2 * distance) / walkUnitsPerDay(s);
  const work = load / rate;
  return { walk, work, total: walk + work };
}

function nodeOf(s: GameState, id: number): GameNode | undefined {
  return s.nodes.find((n) => n.id === id);
}

/** The drawn spot an order starts from, if it is a point on the map. */
function validFrom(s: GameState, from: [number, number] | undefined): [number, number] | undefined {
  return from && Number.isFinite(from[0]) && Number.isFinite(from[1]) && from[0] >= 0 && from[1] >= 0 && from[0] <= s.map.width && from[1] <= s.map.height ? from : undefined;
}

/** Applies an order from the player. Returns null on success, or why it was refused. */
export function orderVillager(s: GameState, villagerId: number, target: OrderTarget): string | null {
  const v = s.villagers.find((x) => x.id === villagerId);
  if (!v) return 'No such villager';
  const previousJob = v.task?.previousJob ?? v.job;
  if (target.type === 'point') return sendTo(s, v, target, previousJob);
  if (!canWork(v)) return 'Too young to work';
  const at = Math.max(0, Math.min(1, target.dayFraction ?? 0));
  const drawn = validFrom(s, target.from);
  // Walking from where they are drawn (like a move order) keeps the pace the same; otherwise the view would race them to the route.
  const lead = v.task?.type === 'go' || (!v.task && leadActive(s, v, at)) ? { ...xy(currentSpot(s, v, at)), day: s.day, at } : drawn ? { ...xy(drawn), day: s.day, at } : undefined;
  if (target.type === 'node') {
    const n = nodeOf(s, target.id);
    if (!n) return 'Nothing like that to work';
    if (ageGroupOf(v) === 'child' && !(O.childKinds as string[]).includes(n.kind)) return `Children can't ${VERB[n.kind]}`;
    if (n.kind === 'tree' && isStump(n)) return 'That tree is still growing back';
    if (n.amount <= 0) return `That ${NAME[n.kind]} is empty`;
    if (isSapling(s, n)) return 'That sapling is too young to cut';
    if (!gatherable(s, n)) return `There are no berries in ${calendarOf(s.day).season}`;
    v.task = { type: 'gather', nodeId: n.id, kind: n.kind, x: n.x, y: n.y, trip: 0, previousJob };
  } else {
    const b = s.buildings.find((x) => x.id === target.id);
    if (!b) return 'Nothing like that to work';
    if (b.done) return 'That is already finished';
    if (ageGroupOf(v) === 'child') return "Children can't build";
    v.task = { type: 'build', buildingId: b.id, previousJob };
  }
  if (lead) v.task.lead = lead;
  v.lead = undefined;
  v.job = 'idle';
  return null;
}

/** Whether someone can stand at a world point: on the map, not in the lake and not inside a building. */
export function walkable(s: GameState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > s.map.width || y > s.map.height) return false;
  return !inRegion(s.map, 'pond', x, y) && !s.buildings.some((b) => pointInObb([x, y], b));
}

type Walk = Extract<Task, { type: 'go' }>;

/** How far along a walk someone is at a fraction of the day (0..1). `walked` can start below 0 for an order given mid-day. */
export function walkProgress(s: GameState, t: Walk, dayFraction: number): number {
  return Math.max(0, Math.min(1, t.walked + dayFraction * walkPerDay(s, t)));
}

/**
 * The base working day as fractions of a game day (which starts at 08:00): set out at 08:00 and arrive as soon as the distance allows (the window ends about 09:10),
 * work until `WORK_ENDS` and be home by sunset (the same shape as `view/daylight.ts`, which a test checks, since
 * the sim may not import from the view). `walkerSpot` stretches the walks for far spots.
 */
export const WORK_DAY = { atWork: 0.05, leaveWork: 0.72, home: 0.85 } as const;

/**
 * Real seconds, at normal speed, that one unit of route time lasts. A gatherer's whole round trip is played inside the working
 * window (`WORK_DAY`), which the daylight clock spreads over this many seconds; `balance.orders.gather.*.secondsPerUnit`
 * is how many of them one resource takes, so a 10-unit load is 10 seconds of work with the default of 1.
 */
export const GATHER_ROUTE_SECONDS =
  ((WORK_DAY.leaveWork - WORK_DAY.atWork) / balance.nightStartsAt) * (balance.secondsPerDay - balance.nightSeconds);

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

const xy = ([x, y]: [number, number]) => ({ x, y });

const lerp2 = (a: [number, number], b: [number, number], f: number): [number, number] => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/** The fraction of a day it takes to walk between home and a spot, one way (slower in winter). */
function tripDays(s: GameState, home: [number, number], spot: [number, number]): number {
  return Math.hypot(spot[0] - home[0], spot[1] - home[1]) / walkUnitsPerDay(s);
}

/** Whether a spot is too far to go home from each day. Judged in summer walking days, so winter doesn't flip it. */
function campsAt(home: [number, number], spot: [number, number]): boolean {
  return Math.hypot(spot[0] - home[0], spot[1] - home[1]) / O.walkUnitsPerDay > O.dailyTripMax;
}

/**
 * Where someone sent to a spot is at a fraction of the day. The first day they walk there from where they were ordered;
 * after that they keep working hours like anyone else: out to the spot in the morning, home for the night. The daily
 * trips take as long as the distance needs, so a far spot means a later arrival and an earlier start home. A spot
 * further than `dailyTripMax` of a summer day's walk from the `house` (the yard point the view walks to can differ from
 * it, but must not change the answer) is too far to go home from: they camp there.
 */
export function walkerSpot(s: GameState, t: Walk, home: [number, number], dayFraction: number, house = home): [number, number] {
  const spot: [number, number] = [t.x, t.y];
  const { leaveWork } = WORK_DAY;
  // The walk home never runs past the end of the day: someone who arrives late hurries so they are home by midnight
  // rather than still walking when the next day starts.
  const goHome = (from: number, duration: number) => {
    const end = Math.min(from + duration, 1);
    return dayFraction < from ? spot : dayFraction < end ? lerp2(spot, home, (dayFraction - from) / (end - from)) : home;
  };
  if (t.walked >= 1) {
    if (campsAt(house, spot)) return spot;
    const trip = tripDays(s, home, spot);
    const out = trip; // they walk at the walking pace: a short trip is a short walk
    if (dayFraction < out) return lerp2(home, spot, dayFraction / out);
    if (dayFraction < leaveWork) return spot;
    return goHome(leaveWork, trip);
  }
  // Still on the way today: walk on, then keep the rest of the working day and go home.
  const arrives = (1 - t.walked) / walkPerDay(s, t);
  if (arrives > leaveWork && !campsAt(house, spot)) {
    // Not there yet when the villagers start home at dark: they turn round where they are and walk back.
    if (dayFraction < leaveWork) return lerp2([t.fromX, t.fromY], spot, walkProgress(s, t, dayFraction));
    const turned = lerp2([t.fromX, t.fromY], spot, walkProgress(s, t, leaveWork));
    const back = Math.hypot(turned[0] - home[0], turned[1] - home[1]) / walkUnitsPerDay(s);
    const end = Math.min(leaveWork + back, 1);
    return dayFraction < end ? lerp2(turned, home, (dayFraction - leaveWork) / (end - leaveWork)) : home;
  }
  if (dayFraction < arrives) return lerp2([t.fromX, t.fromY], spot, walkProgress(s, t, dayFraction));
  if (campsAt(house, spot)) return spot;
  return goHome(Math.max(leaveWork, arrives), tripDays(s, home, spot));
}

/** Whether someone is still walking back from where a cancelled walk order left them. */
function leadActive(s: GameState, v: Villager, dayFraction: number): boolean {
  const l = v.lead;
  if (!l) return false;
  const [hx, hy] = yardOf(s, v);
  const elapsed = s.day - l.day + dayFraction - l.at;
  return elapsed < Math.hypot(hx - l.x, hy - l.y) / O.walkUnitsPerDay;
}

/** Where someone on a walk order is at a fraction of the day, or where they would set out from. */
export function currentSpot(s: GameState, v: Villager, dayFraction = 0): [number, number] {
  const t = v.task;
  if (t?.type === 'go') return walkerSpot(s, t, yardOf(s, v), dayFraction, homePoint(s, v));
  const home = yardOf(s, v);
  const l = v.lead;
  if (!t && l) {
    // Walking back from a cancelled order: towards home (the sim does not know their workplace route).
    const elapsed = s.day - l.day + dayFraction - l.at;
    const days = Math.hypot(home[0] - l.x, home[1] - l.y) / O.walkUnitsPerDay;
    if (elapsed < 0 || days <= 0) return [l.x, l.y];
    if (elapsed < days) return lerp2([l.x, l.y], home, elapsed / days);
  }
  return home;
}

/** The fraction of the walk a villager covers in one day: slower in winter, like trips to gather. */
export function walkPerDay(s: GameState, t: Walk): number {
  const d = Math.hypot(t.x - t.fromX, t.y - t.fromY);
  if (d <= 1e-9) return 1;
  return walkUnitsPerDay(s) / d;
}

/** Sends a villager (any age) to stand at a point, like moving a unit by hand. */
function sendTo(s: GameState, v: Villager, target: Extract<OrderTarget, { type: 'point' }>, previousJob: Villager['job']): string | null {
  const { x, y } = target;
  if (!walkable(s, x, y)) return "They can't walk there";
  const f = Math.max(0, Math.min(1, target.dayFraction ?? 0));
  const useDrawn = v.task?.type !== 'go' ? validFrom(s, target.from) : undefined;
  const [fromX, fromY] = useDrawn ?? currentSpot(s, v, f);
  const task: Walk = { type: 'go', x, y, fromX, fromY, walked: 0, previousJob };
  // Ordered partway through the day: the walk starts now, not at dawn.
  if (Math.hypot(x - fromX, y - fromY) <= 1e-9) task.walked = 1;
  else if (f > 0) task.walked = -f * walkPerDay(s, task);
  v.task = task;
  v.lead = undefined;
  v.job = 'idle';
  return null;
}

/** Drops a villager's order, putting them back on the job they left (or idle if it is full). */
export function endTask(s: GameState, v: Villager, dayFraction = 0): void {
  const task = v.task;
  if (!task) return;
  // A walk that ends mid-day leaves them standing where they are; the view walks them back from there.
  if (task.type === 'go') v.lead = { ...xy(currentSpot(s, v, clamp01(dayFraction))), day: s.day, at: clamp01(dayFraction) };
  v.task = undefined;
  if (v.job === 'idle' && task.previousJob !== 'idle' && jobHasRoom(s, task.previousJob)) v.job = task.previousJob;
}

function finish(s: GameState, v: Villager, why: string): void {
  endTask(s, v);
  addLog(s, `${fullName(s, v)} ${why} and ${v.job === 'idle' ? 'stands idle' : 'goes back to work'}.`);
}

/** Whether the stores have room for what a node yields. */
function hasRoomFor(s: GameState, kind: NodeKind): boolean {
  return s.resources[NODE_YIELD[kind]] < storageCap(s);
}

function nextNode(s: GameState, kind: NodeKind, x: number, y: number): GameNode | undefined {
  let best: GameNode | undefined;
  let bestD = Infinity;
  for (const n of s.nodes) {
    if (n.kind !== kind || !gatherable(s, n)) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d <= O.searchRadius && d < bestD) {
      best = n;
      bestD = d;
    }
  }
  return best;
}

/** A day's practice at the task's skill, for any day they got some work done. */
function practise(v: Villager, t: Extract<Task, { type: 'gather' }>): void {
  const key = O.skill[t.kind] as keyof typeof JOB_SPECS;
  v.skills[key] = Math.min(W.maxSkill, (v.skills[key] ?? 0) + W.skillPerSeason / balance.daysPerSeason);
}

function gather(s: GameState, v: Villager, t: Extract<Task, { type: 'gather' }>): void {
  let time = 1;
  let worked = false;
  for (let guard = 0; time > 1e-9 && guard < 100; guard++) {
    let node = nodeOf(s, t.nodeId);
    if (!node || !gatherable(s, node)) {
      node = nextNode(s, t.kind, t.x, t.y);
      if (!node) {
        if (t.kind === 'bush' && !bearsBerries(s.day)) return finish(s, v, 'finds the berry season is over');
        const what = t.kind === 'tree' ? 'trees to cut' : t.kind === 'bush' ? 'bushes to pick' : t.kind === 'stone' ? 'stones to break' : 'rock to break';
        return finish(s, v, `has no more ${what} nearby`);
      }
      t.nodeId = node.id;
      t.x = node.x;
      t.y = node.y;
      t.trip = 0;
    }
    if (!hasRoomFor(s, t.kind)) {
      // Work already done today still counts, even though the stores filled before the day ended.
      if (worked) practise(v, t);
      return finish(s, v, 'finds the stores full');
    }
    const load = loadFrom(node, O.gather[t.kind].carry);
    const { total } = tripTimes(s, v, t.kind, node.x, node.y, load);
    const need = (1 - t.trip) * total;
    worked = true;
    if (need <= time + 1e-9) {
      time -= need;
      t.trip = 0;
      const got = harvestNode(s, node.id, load);
      const res = NODE_YIELD[t.kind];
      if (got > 0) s.gathered[res] = (s.gathered[res] ?? 0) + got;
    } else {
      t.trip += time / total;
      time = 0;
    }
  }
  if (worked && v.task === t) practise(v, t);
}

function build(s: GameState, v: Villager, t: Extract<Task, { type: 'build' }>): void {
  const b = s.buildings.find((x) => x.id === t.buildingId);
  if (!b || b.done) return finish(s, v, 'has nothing left to build');
  const points = JOB_SPECS.builder.perDay[calendarOf(s.day).season] * speed(s, v, 'builder') * buildSpeedFor(s, b.kind);
  b.progress = Math.min(b.required, b.progress + points);
  if (b.progress >= b.required - 1e-9) {
    b.progress = b.required;
    b.done = true;
    noteBuilt(s, b.kind);
    finish(s, v, 'has finished the building');
  }
}

/** One day of everyone's direct orders: walking, gathering, carrying loads home, building. */
export function runOrders(s: GameState): void {
  for (const v of s.villagers) {
    const t = v.task;
    if (!t) continue;
    if (t.type === 'gather') gather(s, v, t);
    else if (t.type === 'build') build(s, v, t);
    else t.walked = Math.min(1, t.walked + walkPerDay(s, t));
  }
}

/** What the current orders bring in on an ordinary day, for the top bar forecast. */
export function dailyGathering(s: GameState): Partial<Resources> {
  const out: Partial<Resources> = {};
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'gather') continue;
    const node = nodeOf(s, t.nodeId);
    if (!node || !gatherable(s, node) || !hasRoomFor(s, t.kind)) continue;
    const load = loadFrom(node, O.gather[t.kind].carry);
    const { total } = tripTimes(s, v, t.kind, node.x, node.y, load);
    const r = NODE_YIELD[t.kind];
    out[r] = (out[r] ?? 0) + load / total;
  }
  // The stores only take so much: a forecast beyond their room would never come true.
  for (const r of Object.keys(out) as (keyof Resources)[]) out[r] = Math.min(out[r] ?? 0, Math.max(0, storageCap(s) - s.resources[r]));
  return out;
}
