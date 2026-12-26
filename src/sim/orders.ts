import { leaveWorkOn } from './dayHours';
import { findSite, isBuilding, siteDone, type Site } from './sites';
import { purchaseBonus } from './upgrades';
import { barnDoor, houseDoor, type Spot } from './doors';
import { houseLayout } from './houseLayout';
import { lookRound } from './fog';
import balance from './balance.json';
import { calendarOf } from './calendar';
import { layDeck } from './decks';
import { builderSite } from './houseUpgrades';
import { applyBuilderWork, storageCap } from './building';
import { buildSpeedFor, recoveryBonus, craftBonus } from './cultures';
import { folkRegionYield } from './folkRegions';
import { JOB_SPECS, buildPointsPerSecond, canWork, hasRoomFor as jobHasRoom, workerOutputMultiplier } from './jobs';
import { NODE_YIELD, bearsBerries, gatherable, isSapling, takeFromNode, type GameNode, type NodeKind } from './nodes';
import { fonoOpen } from './fonoAttendance';
import { fullName } from './names';
import { noteBuilt } from './unlocks';
import { creditWork, signOff } from './credit';
import { localToWorld, obbPolylineDistance, pointInObb, type Obb } from './geom';
import { buildSpot } from './slots';
import { DRAWN_JOBS, isDrawn } from './fieldShape';
import { covers, inSolid, solidBox, WORKED_INSIDE } from './solid';
import { turnKey, type Building, DrawnKind, type Plot } from './map';
import { mergeField, plotPlaces } from './fields';
import { inRegion, inWater } from './world';
import { blockedAt, extendRoute, findPath, preferredWay, routeBetween, shortestLength, WALK_CLEARANCE, hasWayOut, wayOutCheck } from './pathfinding';
import { travelAlong, travelLength } from './roads';
import { visitProblem } from './places';
import { sharedBuilding } from './workShare';
import { stepRoadwork, stopPaving } from './roadwork';
import { addLog, ageGroupOf, familyOf, type GameState, type Lead, type Resources, type Round, type Task, type Villager, type WorkJob } from './state';
import { treeTraits } from './treeSpecies';

const O = balance.orders;
const W = balance.work;

/**
 * `dayFraction` is when in the day the order is given, so walks start where the villager is shown. Where that is, is
 * worked out by the sim (`applyCommand` asks `villagerPosition`), never taken from the client.
 */
export type OrderTarget =
  | { type: 'node'; id: number; dayFraction?: number }
  | { type: 'building'; id: number; dayFraction?: number }
  | { type: 'point'; x: number; y: number; dayFraction?: number }
  /** A hidden place the village has seen or heard of. */
  | { type: 'place'; id: number; dayFraction?: number };

const VERB: Record<NodeKind, string> = { tree: 'chop trees', stone: 'break stone', bush: 'pick berries', outcrop: 'break rock', sheep: 'slaughter sheep' };
const NAME: Record<NodeKind, string> = { tree: 'tree', stone: 'stone', bush: 'bush', outcrop: 'rock outcrop', sheep: 'sheep' };

/** The middle of the village's houses; the middle of the clearing (or of the map) if there are none. Paths do not move it. */
export function villageCentre(s: GameState): [number, number] {
  const houses = s.buildings.filter((b) => b.kind === 'house');
  if (houses.length) return [houses.reduce((t, b) => t + b.x, 0) / houses.length, houses.reduce((t, b) => t + b.y, 0) / houses.length];
  const c = s.map.clearing;
  return c ? [c.x + c.w / 2, c.y + c.h / 2] : [s.map.width / 2, s.map.height / 2];
}

/** The house a villager's family lives in: a finished one, never a site still being built. */
export function familyHouse(s: GameState, v: Villager): Building | undefined {
  return s.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === v.familyId);
}

/** Where a villager sets out from: the middle of their house, or of the street if the family has none. */
export function homePoint(s: GameState, v: Villager): [number, number] {
  const house = familyHouse(s, v);
  return house ? [house.x, house.y] : villageCentre(s);
}

/** In the yard before the door, not inside the walls: where a villager "at home" stands. */
export function yardPoint(b: Pick<Building, 'x' | 'y' | 'rot' | 'house' | 'plotWidth'>): [number, number] {
  const l = houseLayout(b);
  return localToWorld(b, l.gate, l.door);
}

/** The door of the house their family lives in (the scattered yard spot if the family has no house): where their day starts and ends. */
export function homeDoor(s: GameState, v: Villager): [number, number] {
  const house = familyHouse(s, v);
  return house ? houseSpot(s, house) : yardOf(s, v);
}

/** The door spot of a house: `yardPoint`, or another side of it while a neighbouring building stands there. */
export function houseSpot(s: GameState, b: Building): [number, number] {
  const beside = yardPoint(b);
  // Mirrored through the middle of the house, before the front door, and behind it.
  const spots: [number, number][] = [beside, [2 * b.x - beside[0], 2 * b.y - beside[1]], doorPoint(b), doorPoint({ ...b, rot: b.rot + Math.PI })];
  return spots.find(([x, y]) => !inSolid(s.buildings, x, y)) ?? beside;
}

/** How far in front of a barn or storehouse loads are set down. */
const DOOR_GAP = 0.25;

/** Where someone sleeps: the side door of their family's house, or the barn's doors for a family with none. */
export function bedOf(s: GameState, v: Villager): Spot | undefined {
  const house = familyHouse(s, v);
  if (house) return houseDoor(house);
  const hall = s.buildings.find((b) => b.kind === 'villageHall' && b.done);
  return hall && barnDoor(hall, DOOR_GAP);
}

const shutInDoors = new WeakMap<GameState, Map<string, boolean>>();

/**
 * Whether no walk leads to a doorstep from the village's heart (trees can close round a house in an old save). Searching for
 * a way that is not there looks over the whole map, so it is asked once for each door until something is built or marked out.
 */
function shutIn(s: GameState, step: [number, number]): boolean {
  let known = shutInDoors.get(s);
  if (!known) shutInDoors.set(s, (known = new Map()));
  const key = `${step[0]},${step[1]}|${s.buildings.length}|${s.plots.length}|${turnKey(s.buildings)}`;
  let shut = known.get(key);
  if (shut === undefined) {
    const hall = s.buildings.find((b) => b.kind === 'villageHall');
    known.set(key, (shut = !findPath(s, hall ? doorPoint(hall) : villageCentre(s), step)));
  }
  return shut;
}

/** The walk between two spots, going in and out of doors by their doorsteps. */
export function wayTo(s: GameState, from: Spot, to: Spot): readonly [number, number][] {
  if (!from.step && !to.step) return routeBetween(s, from, to);
  // Nothing leads to a shut-in door: straight there.
  if ((from.step && shutIn(s, from.step)) || (to.step && shutIn(s, to.step))) return [from, to];
  const route = routeBetween(s, from.step ?? from, to.step ?? to);
  // The same array each time, so what is worked out about a walk (its stretches on paths) is worked out once.
  let known = doorWays.get(route);
  if (!known) doorWays.set(route, (known = new Map()));
  const key = `${from[0]},${from[1]},${!!from.step}|${to[0]},${to[1]},${!!to.step}`;
  let way = known.get(key);
  if (!way) {
    known.set(key, (way = [...(from.step ? [from] : []), ...(from.yard ? [from.yard] : []), ...route, ...(to.yard ? [to.yard] : []), ...(to.step ? [to] : [])]));
    extendRoute(route, way);
  }
  return way;
}

const doorWays = new WeakMap<readonly [number, number][], Map<string, readonly [number, number][]>>();

/** Just outside the street side (the front, local -y) of a building: where loads are brought. */
export function doorPoint(b: Pick<Building, 'x' | 'y' | 'rot' | 'h'>): [number, number] {
  const out = b.h / 2 + DOOR_GAP;
  return [b.x + Math.sin(b.rot) * out, b.y - Math.cos(b.rot) * out];
}

/** Where loads are set down at a building: before its door, or on another side when something stands there. Nothing when it is shut in all round. */
function loadPoint(s: GameState, b: Building): [number, number] | undefined {
  const [sin, cos] = [Math.sin(b.rot), Math.cos(b.rot)];
  const [side, back] = [b.w / 2 + DOOR_GAP, b.h / 2 + DOOR_GAP];
  const spots: [number, number][] = [doorPoint(b), [b.x + cos * side, b.y + sin * side], [b.x - cos * side, b.y - sin * side], [b.x - sin * back, b.y + cos * back]];
  return spots.find(([x, y]) => !blockedAt(s, x, y) && hasWayOut(s, [x, y]));
}

/** The one good each work hut takes in. The barn and storehouses take everything. */
export const HUT_TAKES: Partial<Record<Building['kind'], keyof Resources>> = { woodcutterHut: 'wood', quarry: 'stone', gatherersHut: 'food' };

/** The finished buildings that take in a load of `good`. */
const takesLoads = (b: Building, good?: keyof Resources) =>
  b.done && (b.kind === 'villageHall' || b.kind === 'storehouse' || (good !== undefined && HUT_TAKES[b.kind] === good));

/**
 * Where a villager's loads go: the village barn, a storehouse or the work hut for that `good`, whichever is the shorter walk
 * from the work at `from`. Without `from`, the barn. An old village with no barn uses the family's own door as a choice too.
 */
export function dropOffPoint(s: GameState, v: Villager, from?: [number, number], good?: keyof Resources): [number, number] {
  const stores = s.buildings.filter((b) => takesLoads(b, good)).sort((a, b) => Number(b.kind === 'villageHall') - Number(a.kind === 'villageHall'));
  const doors = stores.map((b) => loadPoint(s, b)).filter((d) => d !== undefined);
  // Without a barn a storehouse or hut is one more choice beside the family's own door.
  if (stores[0]?.kind !== 'villageHall' || doors.length === 0) doors.unshift(homeDoor(s, v));
  if (!from || doors.length === 1) return doors[0];
  let best = doors[0];
  let bestD = Infinity;
  for (const door of doors) {
    if (Math.hypot(door[0] - from[0], door[1] - from[1]) / balance.paths.speedBoost >= bestD) continue; // no walk beats the straight line on a path
    const d = travelLength(s.map, routeBetween(s, door, from));
    if (d < bestD) [best, bestD] = [door, d];
  }
  return best;
}

/** The door a gatherer's present trip is measured from. */
const tripDoor = (s: GameState, v: Villager, t: Gather): [number, number] => t.door ?? dropOffPoint(s, v, [t.x, t.y], NODE_YIELD[t.kind]);

/** Turns a gatherer back with their load, from where they stand, to whichever door is nearest now. */
function turnBack(s: GameState, v: Villager, t: Gather): void {
  const [x, y] = gatherSpot(s, v, t);
  t.leg = 'back';
  t.legT = 0;
  t.from = { x, y };
  t.door = dropOffPoint(s, v, [t.x, t.y], NODE_YIELD[t.kind]);
}

/** A stable pseudo-random number in [0, 1) from a villager id and a salt, so the scatter needs no saved state. */
function hash01(id: number, salt: number): number {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * Where a villager "at home" stands: somewhere of their own near their family's house (or the village centre if they
 * have none), off the house, lake and clay, so the village is scattered rather than bunched. Derived from the villager's id and
 * static terrain only, so it is the same on every run, does not move as the village changes, and is not saved.
 */
export function yardOf(s: GameState, v: Villager): [number, number] {
  const house = familyHouse(s, v);
  const { map } = s;
  // Houseless families use the middle of the clearing (or map), not villageCentre, which moves as houses are built.
  const still: [number, number] = map.clearing ? [map.clearing.x + map.clearing.w / 2, map.clearing.y + map.clearing.h / 2] : [map.width / 2, map.height / 2];
  const [cx, cy] = house ? yardPoint(house) : still;
  // Only the map edge, lake, clay and walls are checked, so the spot does not jump when a path is drawn or a tree felled
  // (walks are measured from it). It moves only when a building goes up on top of it.
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x <= map.width && y <= map.height && !inWater(map, x, y) && !inRegion(map, 'clay', x, y) && !inSolid(s.buildings, x, y, O.collision.bodyRadius);
  for (let i = 0; i < O.scatterTries; i++) {
    const a = hash01(v.id, 2 * i) * Math.PI * 2;
    const r = (0.5 + 0.5 * hash01(v.id, 2 * i + 1)) * O.scatterRadius;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (free(x, y)) return [x, y];
  }
  // Nowhere free near by: just outside the yard-side wall, never inside the house.
  const lx = house ? house.w / 2 + STAND_GAP : 0;
  const wall: [number, number] = house ? [house.x + lx * Math.cos(house.rot), house.y + lx * Math.sin(house.rot)] : [cx, cy];
  if (!inSolid(s.buildings, ...wall, O.collision.bodyRadius)) return wall;
  // A neighbour stands there too: look ever wider for somewhere free.
  for (let wider = 1.5; wider <= 4; wider += 0.5) {
    for (let i = 0; i < O.scatterTries; i++) {
      const a = hash01(v.id, 2 * i) * Math.PI * 2;
      const x = cx + Math.cos(a) * wider * O.scatterRadius;
      const y = cy + Math.sin(a) * wider * O.scatterRadius;
      if (free(x, y)) return [x, y];
    }
  }
  return wall;
}

/** Working-age villagers with neither a job nor an order. */
export function idleVillagers(s: GameState): Villager[] {
  return s.villagers.filter((v) => canWork(v) && v.job === 'idle' && !v.task && !s.events.away.some((a) => a.villagerId === v.id));
}

/** How fast a villager works at a task, compared with a plain adult. */
function speed(s: GameState, v: Villager, skill: keyof typeof JOB_SPECS): number {
  const group = ageGroupOf(v);
  let m = group === 'child' ? W.childSpeed : group === 'elder' ? W.elderSpeed : 1;
  m *= 1 + Math.min(W.maxSkill, v.skills[skill] ?? 0);
  const fam = familyOf(s, v);
  if (fam.cold || fam.hungry) m *= balance.hardship.speed;
  return m * (1 + purchaseBonus(s, 'tools')) * (1 + recoveryBonus(s)); // bought tools and recovery speed orders as they do jobs
}

/** How far someone walks in a day: slower in winter. The one place walking pace is decided. */
export function winterFactor(s: GameState, day = s.day): number {
  return calendarOf(day).season === 'winter' ? O.winterSpeed : 1;
}

/** Units walked in a day, at the pace of the season on `day` (default today). */
export function walkUnitsPerDay(s: GameState, day = s.day): number {
  return O.walkUnitsPerDay * winterFactor(s, day);
}

/**
 * Real seconds, at normal speed, that a whole day fraction of daylight lasts (the night is fast-forwarded and nobody
 * works in it). Villagers' work is played in these seconds: a unit gathered is `secondsPerUnit` of them.
 */
export const DAYLIGHT_SECONDS_PER_DAY = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;

/** The day fraction at which the night's fast-forward starts: later on a winter evening with the fonó open. */
export function nightStartOf(s: GameState): number {
  return fonoOpen(s) ? balance.nightStartsAtFono : balance.nightStartsAt;
}

/** Units walked in a real second at normal speed, at the pace of the season on `day`: the same pace as a move order. */
export function walkUnitsPerSecond(s: GameState, day = s.day): number {
  return walkUnitsPerDay(s, day) / DAYLIGHT_SECONDS_PER_DAY;
}

/** The work a hand-gathered node counts as for the region's yields (not the skill it trains). Sheep are nobody's: no region rule. */
const GATHER_WORK: Partial<Record<NodeKind, WorkJob>> = { tree: 'woodcutter', bush: 'gatherer', stone: 'miner', outcrop: 'miner' };

/** Units gathered per real second at normal speed: faster with skill, slower in winter. */
export function gatherRate(s: GameState, v: Villager, kind: NodeKind, at: { x: number; y: number }): number {
  const work = GATHER_WORK[kind];
  const region = work ? folkRegionYield(s, work, calendarOf(s.day).season) * craftBonus(s, work) : 1;
  const tree = kind === 'tree' ? treeTraits(s.map, at).chopSpeed : 1;
  return (speed(s, v, O.skill[kind] as keyof typeof JOB_SPECS) * region * winterFactor(s) * tree) / O.gather[kind].secondsPerUnit;
}

/** Real seconds a round trip to a node takes at normal speed: walking there and back, and gathering `load`. */
export function tripSeconds(s: GameState, v: Villager, kind: NodeKind, x: number, y: number, load: number) {
  const [hx, hy] = dropOffPoint(s, v, [x, y], NODE_YIELD[kind]);
  const walk = (2 * travelLength(s.map, routeBetween(s, [hx, hy], [x, y]))) / walkUnitsPerSecond(s);
  const work = load / gatherRate(s, v, kind, { x, y });
  return { walk, work, total: walk + work };
}

function nodeOf(s: GameState, id: number): GameNode | undefined {
  return s.nodes.find((n) => n.id === id);
}

/**
 * Applies an order from the player. Returns null on success, or why it was refused. `start` is where the villager
 * stands when the order is given (`applyCommand` passes `villagerPosition`, which also knows job routes); without it the
 * walk starts from what the orders alone know (`currentSpot`).
 */
export function orderVillager(s: GameState, villagerId: number, target: OrderTarget, start?: [number, number]): string | null {
  const v = s.villagers.find((x) => x.id === villagerId);
  if (!v) return 'No such villager';
  const previousJob = v.task?.previousJob ?? v.job;
  const at = dayFractionOf(target.dayFraction);
  if (target.type === 'point') return sendTo(s, v, target, previousJob, start);
  if (target.type === 'place') return sendToPlace(s, v, target, previousJob, start);
  if (!canWork(v)) return 'Too young to work';
  // Walking from where they stand (like a move order) keeps the pace the same; otherwise the view would race them to the route.
  const here = start ?? (v.task?.type === 'go' || v.task?.type === 'gather' || (!v.task && (leadActive(s, v, at) || staysPut(s, v))) ? currentSpot(s, v, at) : undefined);
  const lead = here ? { ...xy(here), day: s.day, at } : undefined;
  if (target.type === 'node') {
    const n = nodeOf(s, target.id);
    if (!n) return 'Nothing like that to work';
    if (ageGroupOf(v) === 'child' && !(O.childKinds as string[]).includes(n.kind)) return `Children can't ${VERB[n.kind]}`;
    if (n.amount <= 0) return `That ${NAME[n.kind]} is empty`;
    if (isSapling(s, n)) return 'That sapling is too young to cut';
    if (!gatherable(s, n)) return `There are no berries in ${calendarOf(s.day).season}`;
    // What they hold of another resource goes in the stores first; the same resource they keep filling.
    if (v.carrying && v.carrying.resource !== NODE_YIELD[n.kind]) deposit(s, v);
    v.task = { type: 'gather', nodeId: n.id, kind: n.kind, x: n.x, y: n.y, leg: 'out', legT: 0, previousJob };
  } else {
    const b = findSite(s, target.id);
    if (!b) return 'Nothing like that to work';
    if (siteDone(b)) return 'That is already finished';
    if (isBuilding(b) && b.moveFrom && findSite(s, b.moveFrom.id)) return 'Take the old one down first';
    if (ageGroupOf(v) === 'child') return "Children can't build";
    v.task = { type: 'build', buildingId: b.id, previousJob };
  }
  if (lead) {
    if (v.task.type === 'gather') v.task.from = { x: lead.x, y: lead.y };
    else v.task.lead = lead;
  } else if (v.task.type === 'gather') {
    const [x, y] = homeDoor(s, v);
    v.task.from = { x, y };
  }
  v.round = undefined;
  v.lead = undefined;
  v.paving = undefined;
  v.stay = undefined;
  v.job = 'idle';
  return null;
}

/** Whether someone can stand at a world point: on the map, and not in the water, a building, a plot, or on a tree, bush, stone or rock outcrop. */
export function walkable(s: GameState, x: number, y: number): boolean {
  return !blockedAt(s, x, y);
}

type Walk = Extract<Task, { type: 'go' }>;

/** How far along a walk someone is at a fraction of the day (0..1): nobody walks on after dark. `walked` can start below 0 for an order given mid-day. */
export function walkProgress(s: GameState, t: Walk, dayFraction: number): number {
  return Math.max(0, Math.min(1, t.walked + Math.min(dayFraction, leaveWorkOn(s.day)) * walkPerDay(s, t)));
}

/**
 * The base working day as fractions of a game day (which starts at 08:00): set out at 08:00, walk as long as the distance needs and start work on arrival (`atWork` is only when idle villagers start their stroll),
 * work until `leaveWorkOn(day)` (earlier in winter, see `dayHours.ts`) and then walk home, for as long as that takes, or camp where they are when that is too far (the same shape as `view/daylight.ts`, which a test checks, since
 * the sim may not import from the view). `walkerSpot` stretches the walks for far spots.
 */
export const WORK_DAY = balance.orders.workDay;

/** A day fraction in 0..1; anything that is not a number (a bad command) counts as dawn. */
export function dayFractionOf(n: number | undefined): number {
  return n !== undefined && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

const clamp01 = dayFractionOf;

const xy = ([x, y]: [number, number]) => ({ x, y });

/** The fraction of a day it takes to walk between home and a spot, one way (slower in winter), by the way round whatever is in the way. */
function tripDays(s: GameState, home: Spot, spot: Spot): number {
  return travelLength(s.map, wayTo(s, home, spot)) / walkUnitsPerDay(s);
}

/** Where someone is on a walk order, `progress` (0..1) of the way along the route from where they set out. */
function walkPoint(s: GameState, t: Walk, progress: number): [number, number] {
  return travelAlong(s.map, t.path ?? [[t.fromX, t.fromY], [t.x, t.y]], progress);
}

/** The point a fraction of the way along the way between two points. */
function along(s: GameState, from: Spot, to: Spot, f: number): [number, number] {
  return travelAlong(s.map, wayTo(s, from, to), f);
}

/**
 * Whether someone who stands at `spot` when dark falls is too far from home to go back for the night: over `campDistance`
 * (100 m) by the way they would walk. They pitch a tent there instead.
 */
export function tooFarForHome(s: GameState, home: Spot, spot: [number, number]): boolean {
  // The walk is never shorter than the straight line, so most far spots need no route.
  if (Math.hypot(home[0] - spot[0], home[1] - spot[1]) > O.campDistance) return true;
  // By the shortest way: a path that goes round does not turn a walk home into a night out.
  return shortestLength(wayTo(s, spot, home)) > O.campDistance;
}

/** Where someone's morning starts: last night's camp, or their own doorstep (nothing for a village with nowhere to sleep). */
export function wakesAt(s: GameState, v: Villager): [number, number] | undefined {
  return v.camp ? [v.camp.x, v.camp.y] : bedOf(s, v)?.step;
}

/**
 * Where someone sent to a spot is at a fraction of the day. The first day they walk there from where they were ordered;
 * after that they keep working hours like anyone else: out to the spot in the morning (from `home`, where they woke), and
 * home for the night. When dark falls they stop: too far from `house` they camp where they are, there or still on the way,
 * and otherwise they walk to `home`. The walks take as long as the distance needs.
 */
export function walkerSpot(s: GameState, t: Walk, home: Spot, dayFraction: number, house = home): [number, number] {
  const spot: [number, number] = [t.x, t.y];
  const leaveWork = leaveWorkOn(s.day);
  const byDay = (f: number): [number, number] => {
    if (t.walked < 1) return walkProgress(s, t, f) >= 1 ? spot : walkPoint(s, t, walkProgress(s, t, f));
    const out = tripDays(s, home, spot); // they walk at the walking pace: a short trip is a short walk
    return f < out ? along(s, home, spot, f / out) : spot;
  };
  if (dayFraction < leaveWork) return byDay(dayFraction);
  const dusk = t.walked < 1 ? byDay(leaveWork) : spot;
  if (tooFarForHome(s, house, dusk)) return dusk;
  // The walk home never runs past the end of the day: whoever has far to go hurries, so they are in by midnight.
  const end = Math.min(leaveWork + tripDays(s, dusk, home), 1);
  return dayFraction < end ? along(s, dusk, home, (dayFraction - leaveWork) / (end - leaveWork)) : home;
}

/** Whether this villager waits through the day where a building they finished went up, instead of going home: idle, or a builder with no site or upgrade open. */
export function staysPut(s: GameState, v: Villager): boolean {
  return !!v.stay && !v.task && (v.job === 'idle' || (v.job === 'builder' && !builderSite(s)));
}

/** Where someone with no order is found when not on the way anywhere: where they wait through the working day, else their yard. */
function restSpot(s: GameState, v: Villager, dayFraction: number): [number, number] {
  return dayFraction < leaveWorkOn(s.day) && staysPut(s, v) ? [v.stay!.x, v.stay!.y] : yardOf(s, v);
}

/**
 * Whether someone is still walking back from where a cancelled walk order left them. The sim only knows the walk to
 * their yard spot, not the job route the view blends to (`fromLead`); orders from the player do not depend on it, since
 * they start from `villagerPosition`. It decides when a load they carry goes into the stores.
 */
export function leadActive(s: GameState, v: Villager, dayFraction: number): boolean {
  const l = v.lead;
  if (!l) return false;
  const [hx, hy] = restSpot(s, v, dayFraction);
  const elapsed = s.day - l.day + dayFraction - l.at;
  return elapsed < travelLength(s.map, routeBetween(s, [l.x, l.y], [hx, hy])) / walkUnitsPerDay(s, l.day);
}

/** Where someone on a walk order is at a fraction of the day, or where they would set out from. */
export function currentSpot(s: GameState, v: Villager, dayFraction = 0): [number, number] {
  const t = v.task;
  if (t?.type === 'go') {
    const woke = dayFraction < leaveWorkOn(s.day) && v.camp;
    return walkerSpot(s, t, woke ? [woke.x, woke.y] : yardOf(s, v), dayFraction, bedOf(s, v) ?? yardOf(s, v));
  }
  if (t?.type === 'gather') return t.dusk ? [t.dusk.x, t.dusk.y] : gatherSpot(s, v, t);
  const home = restSpot(s, v, dayFraction);
  const l = v.lead;
  if (!t && l) {
    // Walking back from a cancelled order: towards home (the sim does not know their workplace route).
    const elapsed = s.day - l.day + dayFraction - l.at;
    const days = travelLength(s.map, routeBetween(s, [l.x, l.y], home)) / walkUnitsPerDay(s, l.day); // the pace when they set out, like the view
    if (elapsed < 0 || days <= 0) return [l.x, l.y];
    if (elapsed < days) return along(s, [l.x, l.y], home, elapsed / days);
  }
  return home;
}

/** The fraction of the walk a villager covers in one day: slower in winter, like trips to gather. */
export function walkPerDay(s: GameState, t: Walk): number {
  const d = travelLength(s.map, t.path ?? [[t.fromX, t.fromY], [t.x, t.y]]);
  if (d <= 1e-9) return 1;
  return walkUnitsPerDay(s) / d;
}

/** Sends a villager (any age) to look at a hidden place: a walk to its near side, which opens its card when they get there. */
function sendToPlace(s: GameState, v: Villager, target: Extract<OrderTarget, { type: 'place' }>, previousJob: Villager['job'], start?: [number, number]): string | null {
  const problem = visitProblem(s, target.id);
  if (problem) return problem;
  const p = s.places.find((q) => q.id === target.id)!;
  const from = start ?? currentSpot(s, v, dayFractionOf(target.dayFraction));
  // Beside it on the side they come from, fanned round when something has grown there since.
  const a = Math.atan2(from[1] - p.y, from[0] - p.x);
  const r = balance.places.radius;
  const around = Array.from({ length: 8 }, (_, k): [number, number] => {
    const turn = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
    return [p.x + Math.cos(turn) * r, p.y + Math.sin(turn) * r];
  });
  const at = around.find(([x, y]) => walkable(s, x, y));
  if (!at) return "They can't walk there";
  const refusal = sendTo(s, v, { type: 'point', x: at[0], y: at[1], dayFraction: target.dayFraction }, previousJob, start);
  if (refusal === null && v.task?.type === 'go') v.task.placeId = p.id;
  return refusal;
}

/** Sends a villager (any age) to stand at a point, like moving a unit by hand. */
function sendTo(s: GameState, v: Villager, target: Extract<OrderTarget, { type: 'point' }>, previousJob: Villager['job'], start?: [number, number]): string | null {
  const { x, y } = target;
  if (!walkable(s, x, y)) return "They can't walk there";
  const f = dayFractionOf(target.dayFraction);
  const [fromX, fromY] = start ?? currentSpot(s, v, f);
  // Round whatever is in the way: nobody walks through a building, a plot, a tree or the water.
  const info = { gaveUp: false };
  const path = preferredWay(s, [fromX, fromY], [x, y], info);
  if (!path) return info.gaveUp ? "That is too far through the trees to plan a way" : "They can't find a way there";
  const task: Walk = { type: 'go', x, y, fromX, fromY, walked: 0, previousJob };
  if (path.length > 2) task.path = path;
  // Ordered partway through the day: the walk starts now, not at dawn.
  if (Math.hypot(x - fromX, y - fromY) <= 1e-9) task.walked = 1;
  else if (f > 0) task.walked = -f * walkPerDay(s, task);
  v.task = task;
  v.round = undefined;
  v.lead = undefined;
  v.paving = undefined;
  v.job = 'idle';
  return null;
}

/**
 * Drops a villager's order at `dayFraction` (default: the sim clock), putting them back on the job they left (or idle if
 * it is full). A caller that chooses their next job itself passes `restoreJob: false`, so the old job does not take a place first.
 */
export function endTask(s: GameState, v: Villager, dayFraction = s.dayClock, { restoreJob = true } = {}): void {
  const task = v.task;
  if (!task) return;
  const at = clamp01(dayFraction);
  // A walk that ends mid-day leaves them standing where they are; the view walks them back from there.
  if (task.type === 'go' || task.type === 'gather') v.lead = { ...xy(currentSpot(s, v, at)), day: s.day, at };
  v.task = undefined;
  if (restoreJob && v.job === 'idle' && task.previousJob !== 'idle' && jobHasRoom(s, task.previousJob)) v.job = task.previousJob;
}

/**
 * Ends move orders whose spot a new building now covers (nobody is sent to stand inside walls), and sends anyone whose walk
 * it now blocks round it, from where they are.
 */
export function endOrdersInside(s: GameState, b: Building, what = `the new ${b.kind === 'house' ? 'house' : 'building'}`): void {
  // Someone waiting by a finished building does not stand inside the walls of a new one.
  for (const v of s.villagers) if (v.stay && covers(b, [v.stay.x, v.stay.y])) v.stay = undefined;
  // Ground that is walked across blocks no walk; only whoever was headed to stand on it is stopped.
  clearWalks(s, solidBox(b), what, (p) => covers(b, p), isDrawn(b.kind));
  moveDoorsOut(s, b);
}

/** Ends move orders whose spot something solid (the box) now covers, and sends anyone whose walk it now blocks round it. */
export function clearWalks(s: GameState, box: Obb, what: string, covered: (p: [number, number]) => boolean = (p) => pointInObb(p, box), walkOver = false): void {
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'go') continue;
    if (covered([t.x, t.y])) {
      endTask(s, v);
      addLog(s, 'work', `${fullName(s, v)} made way for ${what}. ${nowDoing(v)}`, { who: fullName(s, v) });
    } else if (!walkOver) replanWalk(s, v, t, box, what);
  }
}

/**
 * Where a woodcutter's load goes: their own hut, on another side while something stands before its door (`loadPoint`).
 * Never another hut: one shut in all round keeps its own door.
 */
export function woodcutterDoor(s: GameState, v: Villager, from: [number, number]): [number, number] {
  const hut = sharedBuilding(s, v, 'woodcutter', 'woodcutterHut');
  return hut ? (loadPoint(s, hut) ?? doorPoint(hut)) : dropOffPoint(s, v, from);
}

/**
 * Takes loads and the people carrying them out from under a building's walls: a door now covered gives way to one that is
 * clear, and whoever is walking to or from it goes on from where they are.
 */
export function moveDoorsOut(s: GameState, b: Building): void {
  const covered = (p?: [number, number]) => !!p && covers(b, p);
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type === 'gather') moveGatherDoor(s, v, t, covered);
    if (v.round) moveRoundPoints(s, v, v.round, b, covered);
  }
}

type Covered = (p?: [number, number]) => boolean;


function moveGatherDoor(s: GameState, v: Villager, t: Gather, covered: Covered): void {
  const from: [number, number] | undefined = t.from && [t.from.x, t.from.y];
  if (!covered(t.door) && !covered(from)) return;
  // On the road: they walk on from where they are. At the node, or home for the night, there is no walk to keep.
  const spot = !t.dusk && t.leg !== 'work' ? gatherSpot(s, v, t) : undefined;
  if (covered(t.door)) t.door = dropOffPoint(s, v, [t.x, t.y], NODE_YIELD[t.kind]);
  if (!spot) return;
  const [x, y] = covered(spot) ? tripDoor(s, v, t) : spot;
  t.from = { x, y };
  t.legT = 0;
}

function moveRoundPoints(s: GameState, v: Villager, r: Round, b: Building, covered: Covered): void {
  // Open ground is worked from inside it: standing there is not being walled in.
  const walled = !WORKED_INSIDE.includes(b.kind) && covered(r.at);
  const from = r.leg === 'out' && covered(r.from);
  if (!covered(r.door) && !walled && !from) return;
  // Left over from a job they no longer hold: it has no door of theirs to go to.
  if (!r.dusk && (v.task || v.job !== r.job)) return endRound(s, v);
  const spot = !r.dusk && (r.leg === 'out' || r.leg === 'back') ? roundSpot(s, r) : undefined;
  if (covered(r.door)) r.door = r.job === 'woodcutter' ? woodcutterDoor(s, v, r.at) : dropOffPoint(s, v, r.at, JOB_SPECS[r.job].resource ?? undefined);
  if (r.dusk) return;
  if (r.leg === 'back') {
    r.at = covered(spot) ? r.door! : spot!;
    r.t = 0;
  } else if (r.leg === 'out' && !walled) {
    r.from = covered(spot) ? (r.door ?? spot) : spot;
    r.t = 0;
  } else if (walled) {
    // Waiting at the door with their load: on to the new one. Otherwise they start over from their place at the work.
    if (r.leg === 'done' && r.door) r.at = r.door;
    else endRound(s, v);
  }
}

/** A walk that the box now stands across sets out again from where the walker is now, by a way that goes round it. */
function replanWalk(s: GameState, v: Villager, t: Walk, box: Obb, what: string): void {
  if (walkProgress(s, t, s.dayClock) >= 1) return; // already there (their daily trips are routed afresh each day)
  const line: [number, number][] = t.path ?? [[t.fromX, t.fromY], [t.x, t.y]];
  if (obbPolylineDistance(box, line) > WALK_CLEARANCE) return;
  if (!replanFrom(s, t, walkPoint(s, t, walkProgress(s, t, s.dayClock)))) giveUpWalk(s, v, what);
}

/** Ends a walk that no way leads on from. */
export function giveUpWalk(s: GameState, v: Villager, what: string): void {
  endTask(s, v);
  addLog(s, 'work', `${fullName(s, v)} found no way round ${what}. ${nowDoing(v)}`, { who: fullName(s, v) });
}

/** Sets a walk out again from a spot, as of now in the day. False when no way leads on from there. */
export function replanFrom(s: GameState, t: Walk, [fromX, fromY]: [number, number]): boolean {
  const path = preferredWay(s, [fromX, fromY], [t.x, t.y]);
  if (!path) return false;
  const f = s.dayClock;
  Object.assign(t, { fromX, fromY, path: path.length > 2 ? path : undefined, walked: 0 });
  t.walked = -f * walkPerDay(s, t);
  return true;
}

/** How a work note ends. These notes are in the past tense, so the same words do for one person and for several. */
const nowDoing = (v: Villager) => (v.job === 'idle' ? 'Now idle.' : 'Now back to work.');

function finish(s: GameState, v: Villager, why: string): void {
  endTask(s, v, s.dayClock);
  addLog(s, 'work', `${fullName(s, v)} ${why}. ${nowDoing(v)}`, { who: fullName(s, v) });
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

type Gather = Extract<Task, { type: 'gather' }>;

/** How far past a node's own radius a worker stands, so they work beside it rather than inside it. */
const STAND_GAP = 0.25;

/**
 * Where a worker stands to work a node: on the side they came from, just outside the node's radius,
 * fanned out a little by id so a crew does not stack on one spot.
 */
export function standingSpot(node: { kind: keyof typeof balance.placement.nodeRadius; x: number; y: number }, from: [number, number], id: number): [number, number] {
  const away = Math.atan2(from[1] - node.y, from[0] - node.x) + ((id % 5) - 2) * 0.4;
  const r = balance.placement.nodeRadius[node.kind] + STAND_GAP;
  return [node.x + Math.cos(away) * r, node.y + Math.sin(away) * r];
}

/**
 * `standingSpot`, moved round the node when a wall is in the way, and further out from it when the node lies under a
 * building (a stone a quarry stands on).
 */
export function clearStandingSpot(s: GameState, node: Parameters<typeof standingSpot>[0], from: [number, number], id: number): [number, number] {
  const free = ([x, y]: [number, number]) => !inSolid(s.buildings, x, y, O.collision.bodyRadius);
  for (let k = 0; k < 8; k++) {
    // Each step of `id` swings the spot 0.4 round the node.
    const at = standingSpot(node, from, id + k);
    if (free(at)) return at;
  }
  const at = standingSpot(node, from, id);
  for (let out = 1.25; out <= 4; out += 0.25) {
    const further: [number, number] = [node.x + (at[0] - node.x) * out, node.y + (at[1] - node.y) * out];
    if (free(further)) return further;
  }
  return at;
}

/** Where a gatherer is now, from how far along the round trip they are: the door, the spot beside the node, or between. */
export function gatherSpot(s: GameState, v: Villager, t: Gather): [number, number] {
  const door = tripDoor(s, v, t);
  const at = clearStandingSpot(s, t, door, v.id);
  if (t.leg === 'work') return at;
  const from: [number, number] | undefined = t.from && [t.from.x, t.from.y];
  return t.leg === 'out' ? along(s, from ?? door, at, t.legT) : along(s, from ?? at, door, t.legT);
}

/** Where a woodcutter or farmer is on their round. */
export function roundSpot(s: GameState, r: Round): [number, number] {
  if (r.leg === 'out') return along(s, r.from ?? r.at, r.at, r.t);
  if (r.leg === 'back') return along(s, r.at, r.door ?? r.at, r.t);
  return r.at;
}

/** Stops a round at day fraction `at`, leaving them to walk on from where they are. */
export function endRound(s: GameState, v: Villager, at = s.dayClock): void {
  stopPaving(s, v, clamp01(at));
  if (!v.round) return;
  const [x, y] = v.round.dusk ? [v.round.dusk.x, v.round.dusk.y] : roundSpot(s, v.round);
  v.round = undefined;
  v.lead = { x, y, day: s.day, at: clamp01(at) };
}

/** Real seconds it takes to walk between two points at normal speed. */
function walkSeconds(s: GameState, a: [number, number], b: [number, number]): number {
  return travelLength(s.map, routeBetween(s, a, b)) / walkUnitsPerSecond(s);
}

/** Puts what a villager carries into the stores, as far as there is room. Returns whether all of it went in. */
export function deposit(s: GameState, v: Villager): boolean {
  const c = v.carrying;
  if (!c) return true;
  const put = Math.min(c.amount, Math.max(0, storageCap(s) - s.resources[c.resource]));
  if (put > 0) {
    s.resources[c.resource] += put;
    const fromRound = Math.min(put, c.hut ?? 0);
    if (put > fromRound) s.gathered[c.resource] = (s.gathered[c.resource] ?? 0) + put - fromRound;
    if (c.hut) c.hut -= fromRound;
    c.amount -= put;
  }
  if (c.amount <= 1e-9) v.carrying = undefined;
  return !v.carrying;
}

/**
 * Their node is used up or out of season: on to the nearest one of the same kind, walking from where they stand now.
 * With none near, they carry what they hold home and stop there, or stop at once with empty hands. Returns whether they go on.
 */
function retarget(s: GameState, v: Villager, t: Gather): boolean {
  const here = gatherSpot(s, v, t);
  const next = nextNode(s, t.kind, t.x, t.y);
  if (next) {
    t.nodeId = next.id;
    t.x = next.x;
    t.y = next.y;
    t.leg = 'out';
    t.legT = 0;
    t.from = { x: here[0], y: here[1] };
    return true;
  }
  const what = t.kind === 'tree' ? 'trees to cut' : t.kind === 'bush' ? 'bushes to pick' : t.kind === 'stone' ? 'stones to break' : t.kind === 'sheep' ? 'sheep to slaughter' : 'rock to break';
  const why = t.kind === 'bush' && !bearsBerries(s.day) ? 'found the berry season over' : `found no more ${what} nearby`;
  if (v.carrying) {
    t.ending = why;
    turnBack(s, v, t);
  } else finish(s, v, why);
  return false;
}

/**
 * Plays `time` real seconds (normal speed) of a gather order: walk out to the node, take a unit off it every `secondsPerUnit` into
 * the villager's hands until they hold a full load, walk it to the barn (or a nearer storehouse or work hut) and put it in the stores, and go back out.
 */
function stepGather(s: GameState, v: Villager, t: Gather, time: number): void {
  const res = NODE_YIELD[t.kind];
  const cap = O.gather[t.kind].carry;
  for (let guard = 0; time > 1e-9 && guard < 200 && v.task === t; guard++) {
    const door = (t.door ??= dropOffPoint(s, v, [t.x, t.y], res));
    const at = clearStandingSpot(s, t, door, v.id);
    const from: [number, number] | undefined = t.from && [t.from.x, t.from.y];
    if (t.leg !== 'back') {
      const node = nodeOf(s, t.nodeId);
      if (!node || !gatherable(s, node)) {
        retarget(s, v, t);
        continue;
      }
    }
    if (t.leg === 'out') {
      if (!v.carrying && !hasRoomFor(s, t.kind)) return finish(s, v, 'found the stores full');
      const dur = walkSeconds(s, from ?? door, at);
      const left = (1 - t.legT) * dur;
      if (left <= time + 1e-9) {
        time -= Math.max(0, left);
        t.leg = 'work';
        t.legT = 0;
        t.from = undefined;
      } else {
        t.legT += time / dur;
        time = 0;
      }
    } else if (t.leg === 'work') {
      const rate = gatherRate(s, v, t.kind, t);
      const have = v.carrying?.amount ?? 0;
      const want = Math.min(cap - have, rate * time);
      if (want <= 1e-9) {
        turnBack(s, v, t);
        continue;
      }
      const got = takeFromNode(s, t.nodeId, want);
      if (got > 0) v.carrying = { ...v.carrying, resource: res, amount: have + got };
      time -= got / rate;
      if (got <= 1e-9) {
        // Nothing came off: the node is empty, and the next pass moves them on.
        const node = nodeOf(s, t.nodeId);
        if (node && gatherable(s, node)) node.amount = 0;
        continue;
      }
      if ((v.carrying?.amount ?? 0) >= cap - 1e-9) turnBack(s, v, t);
    } else {
      const dur = walkSeconds(s, from ?? at, door);
      const left = (1 - t.legT) * dur;
      if (left > time + 1e-9) {
        t.legT += time / dur;
        time = 0;
        continue;
      }
      time -= Math.max(0, left);
      t.legT = 1;
      t.from = undefined;
      if (!deposit(s, v)) return finish(s, v, 'found the stores full');
      if (t.ending) return finish(s, v, t.ending);
      t.leg = 'out';
      t.legT = 0;
    }
  }
}

/** Real seconds of the working day (from setting out to heading home) at normal speed, with the usual night start. */
const WINDOW_SECONDS = (day: number) => leaveWorkOn(day) * DAYLIGHT_SECONDS_PER_DAY;

/** The working day ends: everyone heads home for the night, and what they carry goes in the stores. The orders stand for tomorrow. */
function endWorkDay(s: GameState): void {
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type === 'gather') {
      const at = gatherSpot(s, v, t);
      t.dusk = { x: at[0], y: at[1] };
      t.leg = 'out';
      t.legT = 0;
      // They sleep at home and set out from their doorstep in the morning.
      const [hx, hy] = bedOf(s, v)?.step ?? homeDoor(s, v);
      t.from = { x: hx, y: hy };
      deposit(s, v);
      if (t.ending && !v.carrying) finish(s, v, t.ending);
    } else if (v.carrying) deposit(s, v); // sent off to build or walk with a load in their hands: it still goes home tonight
  }
}

/**
 * Plays the working day forward to `to` (a fraction of today, 0..1) in real time: every gatherer walks, works and
 * carries as the clock runs, and the stores grow as loads arrive. `nightStart` says how the day's daylight maps to seconds.
 * Called each frame by the store; `advanceDay` plays whatever is left of the day. Returns whether anything may have changed.
 */
export function stepWork(s: GameState, to: number, nightStart = balance.nightStartsAt): boolean {
  const end = clamp01(to);
  const start = s.dayClock;
  if (end <= start) return false;
  // Work starts at dawn: whoever has somewhere to walk to sets out at once and begins when they get there.
  const a = start;
  const perDay = (balance.secondsPerDay - balance.nightSeconds) / nightStart;
  const leaveWork = leaveWorkOn(s.day);
  const b = Math.min(end, leaveWork);
  let active = false;
  if (b > a && s.villagers.some((v) => v.task?.type === 'gather' || v.task?.type === 'build' || v.job === 'builder' || v.carrying)) {
    active = true;
    s.dayClock = a;
    const window = leaveWork * perDay;
    // In steps of at most `orders.stepSeconds`, so a crowd shares nodes and stores fairly however big the jump.
    for (let left = (b - a) * perDay; left > 1e-9; ) {
      const dt = Math.min(balance.orders.stepSeconds, left);
      left -= dt;
      // Whoever goes first takes from a shared node or store first, so the first pick goes round those at work, a step each.
      const busy = s.villagers.filter((v) => v.task?.type === 'gather' || v.carrying);
      const first = busy.length ? Math.floor(s.dayClock * perDay + 1e-6) % busy.length : 0;
      for (let k = 0; k < busy.length; k++) {
        const v = busy[(first + k) % busy.length];
        const t = v.task;
        if (t?.type === 'gather') {
          stepGather(s, v, t, dt);
          const [gx, gy] = gatherSpot(s, v, t);
          lookRound(s, gx, gy);
          // A day's practice comes from a day's work.
          const key = O.skill[t.kind] as keyof typeof JOB_SPECS;
          v.skills[key] = Math.min(W.maxSkill, (v.skills[key] ?? 0) + (W.skillPerSeason / balance.daysPerSeason) * (dt / window));
        } else if (v.carrying && !v.task && !v.round && !leadActive(s, v, s.dayClock)) deposit(s, v);
      }
      stepRoadwork(s, dt); // before the sites: whoever is out paving adds nothing to them
      // Builders add to their sites second by second, `buildPointsPerSecond` for a plain pair of hands, once they are there.
      const site = builderSite(s);
      // Where the builders are now, in case this step finishes their site and sends them on to another.
      const builders = site ? s.villagers.filter((v) => v.job === 'builder' && !v.task && !v.paving) : [];
      const movers = new Map(builders.map((v) => [v, builderPosition(s, v, site!)]));
      walkingOn(s, builders, (v) => movers.get(v)!, () => {
        if (site) {
          const hands = builders.filter((v) => builderOnSite(s, v, site));
          applyBuilderWork(s, buildPointsPerSecond(s, (v) => hands.includes(v)) * dt, hands);
        }
        for (const v of s.villagers) if (v.task?.type === 'build') build(s, v, v.task, dt);
      });
      s.dayClock += dt / perDay;
    }
  }
  if (start < leaveWork && end >= leaveWork) {
    s.dayClock = leaveWork;
    endWorkDay(s);
    active = true;
  }
  s.dayClock = end;
  return active;
}

/** A new day: the clock starts again and the evening's walk home is over. */
export function startDay(s: GameState): void {
  s.dayClock = 0;
  // A walk back from a lead takes far less than a day (the map is small), so leads from before yesterday are spent.
  const spent = (l: Lead | undefined) => l !== undefined && s.day > l.day + 1;
  for (const v of s.villagers) {
    if (spent(v.lead)) v.lead = undefined;
    if (v.task?.type === 'build' && spent(v.task.lead)) v.task.lead = undefined;
  }
  for (const v of s.villagers) {
    v.round = undefined;
    v.paving = undefined;
    if (v.task?.type !== 'gather') continue;
    v.task.dusk = undefined;
  }
}

/** Where the walk to a building site begins in the morning: the door, or last night's camp. A new game finds whoever has no house out in the open, not in the barn. */
function morningSpot(s: GameState, v: Villager): [number, number] {
  return (v.camp || s.day > 0 || familyHouse(s, v) ? wakesAt(s, v) : undefined) ?? yardOf(s, v);
}

/** Whether `lead` was left during today's working day: they walk on from there, and the morning's walk from the door no longer counts. */
export const setOutToday = (s: GameState, lead: Lead | undefined): boolean => !!lead && lead.day === s.day && lead.at > 0;

/**
 * Whether someone who set out from `from` in the morning (or, later in the day, from `lead`, where something left them) has
 * reached `spot` at day fraction `at`. It matches what the view draws (`villagerPosition`).
 */
function hasArrived(s: GameState, from: [number, number], lead: Lead | undefined, spot: [number, number], at: number): boolean {
  if (!setOutToday(s, lead) && at < travelLength(s.map, routeBetween(s, from, spot)) / walkUnitsPerDay(s)) return false;
  if (!lead) return true;
  const days = travelLength(s.map, routeBetween(s, [lead.x, lead.y], spot)) / walkUnitsPerDay(s, lead.day);
  return s.day - lead.day + at - lead.at >= days;
}

/**
 * Whether someone sent to build is standing on the site yet. They walk from where the order found them (`lead`), and an
 * order given last evening does not start the work while they are still on the road from home.
 */
export function onBuildSite(s: GameState, v: Villager, t: Extract<Task, { type: 'build' }>, site: Building | Plot, at: number): boolean {
  return hasArrived(s, morningSpot(s, v), t.lead, buildSpot(s, site, v.id), at);
}

/** Where a villager with the builder's job works on `site`: their place among the builders, or the yard of a house being upgraded (its footprint is walls). */
export function builderSpot(s: GameState, site: Site, v: Villager): [number, number] {
  return siteDone(site) ? spotBeside(s, site, v) : buildSpot(s, site, s.villagers.filter((o) => o.job === 'builder').indexOf(v));
}

/** Whether a villager with the builder's job has reached the site the builders work on: they set out from the door (or last night's camp). */
export function builderOnSite(s: GameState, v: Villager, site: Site, at = s.dayClock): boolean {
  return hasArrived(s, morningSpot(s, v), v.lead, builderSpot(s, site, v), at);
}

/** Where a villager with the builder's job is on the way to `site`, or on it, during the working day: what the view draws. */
export function builderPosition(s: GameState, v: Villager, site: Site, at = s.dayClock): [number, number] {
  const spot = builderSpot(s, site, v);
  const lead = v.lead;
  let route = spot;
  if (!setOutToday(s, lead)) {
    const from = morningSpot(s, v);
    const days = travelLength(s.map, wayTo(s, from, spot)) / walkUnitsPerDay(s);
    if (at < days) route = along(s, from, spot, at / days);
  }
  if (!lead) return route;
  const elapsed = s.day - lead.day + at - lead.at;
  if (elapsed < 0) return [lead.x, lead.y];
  const days = travelLength(s.map, wayTo(s, [lead.x, lead.y], route)) / walkUnitsPerDay(s, lead.day);
  return elapsed >= days ? route : along(s, [lead.x, lead.y], route, elapsed / days);
}

/** Where the builders with the job are headed: their place on the site they work now, if any. */
function builderAim(s: GameState, v: Villager): [number, number] | undefined {
  if (v.job !== 'builder' || v.task || v.paving) return undefined;
  const site = builderSite(s);
  return site && builderSpot(s, site, v);
}

/**
 * Runs a change made during the working day that may give some of `movers` another place to build at (a site cancelled,
 * finished or new, or the job itself). Whoever's place moved walks there from where they were (`spotOf`) rather than
 * jumping to it.
 */
export function walkingOn<T>(s: GameState, movers: Villager[], spotOf: (v: Villager) => [number, number], change: () => T): T {
  const at = s.dayClock;
  if (at <= 0 || at >= leaveWorkOn(s.day)) return change();
  const before = movers.map((v) => ({ v, aim: builderAim(s, v), spot: spotOf(v) }));
  const result = change();
  for (const { v, aim, spot } of before) {
    if (v.job !== 'builder' || v.task || v.paving) continue; // not building, or on a walk of their own
    const now = builderAim(s, v);
    if (now?.[0] === aim?.[0] && now?.[1] === aim?.[1]) continue;
    v.lead = { x: spot[0], y: spot[1], day: s.day, at };
  }
  return result;
}

/** `dt` seconds of building work on the site this villager was sent to: `buildPointsPerSecond` at ordinary skill. Nothing is built while they are still walking there. */
function build(s: GameState, v: Villager, t: Extract<Task, { type: 'build' }>, dt: number): void {
  const b = findSite(s, t.buildingId);
  if (!b) return finish(s, v, 'had nothing left to build');
  if (siteDone(b)) {
    finish(s, v, 'had nothing left to build');
    return settleAtBuilding(s, v, b);
  }
  if (!onBuildSite(s, v, t, b, s.dayClock)) return;
  const site = b as Site; // not done, so it has its work to count
  const points = dt * O.buildPointsPerSecond * speed(s, v, 'builder') * (isBuilding(site) ? buildSpeedFor(s, site.kind) : 1);
  if (isBuilding(site)) creditWork(s, site, [v], Math.min(points, site.required - site.progress));
  site.progress = Math.min(site.required, site.progress + points);
  if (site.progress >= site.required - 1e-9) {
    markBuilt(s, site);
    finish(s, v, finishedText(b));
    settleAtBuilding(s, v, b);
  }
}

const finishedText = (site: Building | Plot) =>
  isBuilding(site) && site.takeDown !== undefined ? 'took the old building down' : `finished the ${isBuilding(site) ? 'building' : 'plot'}`;

/** Turns a construction site into a finished building and counts it. */
export function markBuilt(s: GameState, b: Building | Plot): void {
  if (!isBuilding(b)) {
    delete b.required;
    delete b.progress;
    delete b.paid;
    return;
  }
  if (b.takeDown !== undefined) return clearAway(s, b);
  b.progress = b.required;
  b.done = true;
  delete b.cleared;
  // A moved building is the one that stood before: no new deed, and it keeps who built it.
  if (b.moveFrom) {
    const old = s.buildings.find((o) => o.id === b.moveFrom!.id);
    if (old) clearAway(s, old);
    delete b.moveFrom;
    delete b.crew;
    return;
  }
  if (b.kind === 'bridge') layDeck(s.map, b);
  signOff(s, b);
  // Drawn ground joins what it touches, and counts by its land.
  // Two that become one can take fewer workers than both did.
  if (isDrawn(b.kind)) {
    mergeField(s, b);
    idleSurplusWorkers(s, b.kind);
  }
  else noteBuilt(s, b.kind);
}

const PLOT_WORKERS: Record<DrawnKind, { one: string; many: string; ground: string }> = {
  field: { one: 'A farmer', many: 'farmers', ground: 'field' },
  vineyard: { one: 'A vintner', many: 'vintners', ground: 'vineyard' },
  orchard: { one: 'A fruit grower', many: 'fruit growers', ground: 'orchard' },
  reedBed: { one: 'A reed cutter', many: 'reed cutters', ground: 'reed bed' },
};

/** Workers with no place left on any of their ground stop, those who would bring in the least first. */
export function idleSurplusWorkers(state: GameState, kind: DrawnKind): void {
  const job = DRAWN_JOBS[kind];
  const workers = state.villagers.filter((v) => v.job === job);
  const extra = workers.length - plotPlaces(state, kind);
  if (extra <= 0) return;
  // How good each is on their own, however crowded their ground.
  const open = { ...state, buildings: [] };
  const worth = new Map(workers.map((v) => [v, canWork(v) ? workerOutputMultiplier(open, v) : 0]));
  for (const v of [...workers].sort((a, b) => worth.get(a)! - worth.get(b)! || b.id - a.id).slice(0, extra)) {
    endRound(state, v);
    v.job = 'idle';
    v.stay = undefined;
  }
  const { one, many, ground } = PLOT_WORKERS[kind];
  addLog(state, 'work', extra === 1 ? `${one} has no ${ground} left and is idle.` : `${extra} ${many} have no ${ground} left and are idle.`);
}

/** An old building that has been taken down: it and its level ground are gone. */
function clearAway(s: GameState, b: Building): void {
  s.buildings = s.buildings.filter((o) => o !== b);
  s.map.pads = s.map.pads.filter((p) => p.ownerId !== b.id);
}

/**
 * Finishes a site with no work done on it (dev tool), and lets go whoever was sent to build it. `spotOf` says where someone
 * is now (`positions.ts`, which imports this file, so it is handed in). False if there is no such site.
 */
export function finishSite(s: GameState, buildingId: number, spotOf: (v: Villager) => [number, number]): boolean {
  const b = findSite(s, buildingId);
  if (!b || siteDone(b)) return false;
  // Where those still on the road are, worked out while the site is still open.
  const sent = s.villagers.flatMap((v) => {
    const t = v.task;
    if (t?.type !== 'build' || t.buildingId !== b.id) return [];
    return [{ v, onTheWay: onBuildSite(s, v, t, b, s.dayClock) ? undefined : spotOf(v) }];
  });
  walkingOn(s, s.villagers.filter((v) => v.job === 'builder' && !v.task), spotOf, () => markBuilt(s, b));
  for (const { v, onTheWay } of sent) {
    finish(s, v, finishedText(b));
    settleAtBuilding(s, v, b);
    // They turn round where they are rather than jumping to the site.
    if (onTheWay) v.lead = { x: onTheWay[0], y: onTheWay[1], day: s.day, at: s.dayClock };
  }
  return true;
}

/** A free spot just outside a finished building (its own footprint is walls now), the same one for the same villager. */
export function spotBeside(s: GameState, b: Building | Plot, v: Villager): [number, number] {
  const base = Math.hypot(b.w, b.h) / 2 + 0.8;
  const wayOut = wayOutCheck(s);
  for (let ring = 0; ring < 6; ring++) {
    for (let k = 0; k < 8; k++) {
      const a = v.id * 2.4 + (k * Math.PI) / 4;
      const r = base + ring * 0.7;
      const x = b.x + Math.cos(a) * r;
      const y = b.y + Math.sin(a) * r;
      if (walkable(s, x, y) && wayOut([x, y])) return [x, y];
    }
  }
  return buildSpot(s, b, v.id); // right at its walls
}

/**
 * Where someone ends up once the building they were sent to is done. They do not walk home: someone with a job to do
 * walks from the site to their workplace; anyone else (idle, or a builder with no other site) stays by the new building.
 * They are still idle, so the player can give them work.
 */
function settleAtBuilding(s: GameState, v: Villager, b: Building | Plot): void {
  const [sx, sy] = buildSpot(s, b, v.id);
  if (v.job !== 'idle' && v.job !== 'builder') {
    v.lead = { x: sx, y: sy, day: s.day, at: s.dayClock };
    return;
  }
  const [x, y] = spotBeside(s, b, v);
  v.stay = { x, y };
  v.lead = { x: sx, y: sy, day: s.day, at: s.dayClock };
}

/** One day of everyone's direct orders: walking, gathering, carrying loads home, building. Runs once tonight's camps are known (`wakeInCamps`). */
export function runOrders(s: GameState): void {
  for (const v of s.villagers) {
    const t = v.task;
    if (!t) continue;
    if (t.type === 'gather') continue; // played live by `stepWork`
    else if (t.type === 'build') continue; // played live by `stepWork`
    else if (t.walked < 1) {
      t.walked = walkProgress(s, t, 1);
      if (t.walked < 1 && !v.camp) restartWalk(s, v, t);
    }
  }
}

/** Dark turned them back and they slept at home: tomorrow they set out for the spot again from their door. */
function restartWalk(s: GameState, v: Villager, t: Walk): void {
  const [fromX, fromY] = bedOf(s, v)?.step ?? yardOf(s, v);
  const path = preferredWay(s, [fromX, fromY], [t.x, t.y]);
  Object.assign(t, { fromX, fromY, path: path && path.length > 2 ? path : undefined, walked: 0 });
}

/** What the current orders bring in on an ordinary day, for the top bar forecast (never more than the stores have room for). */
export function dailyGathering(s: GameState): Partial<Resources> {
  const out: Partial<Resources> = {};
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'gather') continue;
    const node = nodeOf(s, t.nodeId);
    if (!node || !gatherable(s, node) || !hasRoomFor(s, t.kind)) continue;
    const carry = O.gather[t.kind].carry;
    const { total } = tripSeconds(s, v, t.kind, node.x, node.y, carry);
    const r = NODE_YIELD[t.kind];
    out[r] = (out[r] ?? 0) + (WINDOW_SECONDS(s.day) * carry) / total;
  }
  // The stores only take so much: a forecast beyond their room would never come true.
  for (const r of Object.keys(out) as (keyof Resources)[]) out[r] = Math.min(out[r] ?? 0, Math.max(0, storageCap(s) - s.resources[r]));
  return out;
}
