import balance from '../sim/balance.json';
import type { Building, BuildingKind } from '../sim/map';
import { calendarOf } from '../sim/calendar';
import { attendsFono } from '../sim/fonoAttendance';
import { JOB_SPECS } from '../sim/jobs';
import { bankPoint } from '../sim/world';
import { loadFrom } from '../sim/nodes';
import { dropOffPoint, homePoint, tripTimes, yardOf, yardPoint, villageCentre, walkerSpot, walkUnitsPerDay, WORK_DAY } from '../sim/orders';
import type { GameState, Villager } from '../sim/state';
import { fonoOpen } from './fonoLight';

const O = balance.orders;

export type Point = [number, number];

const WORK_BUILDING: Partial<Record<string, BuildingKind>> = {
  farmer: 'field',
  woodcutter: 'woodcutterHut',
  miner: 'quarry',
  gatherer: 'gatherersHut',
  reedCutter: 'reedBed',
  clayDigger: 'clayPit',
  musician: 'green',
  spinner: 'spinningHouse',
};

export const homeOf = (s: GameState, v: Villager): Point => homePoint(s, v);

/** Fishers stand on the bank beside the lake polygon's vertices, spread around it. */
function pondEdge(s: GameState, i: number): Point {
  const pond = s.map.regions.find((r) => r.kind === 'pond');
  if (!pond) return villageCentre(s);
  return bankPoint(pond, i * 7, O.bankGap);
}

/** A point given in a building's own turned frame (x along its width, y along its depth, from its centre) as a world point. */
function localToWorld(b: Pick<Building, 'x' | 'y' | 'rot'>, lx: number, ly: number): Point {
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/** The `slot`th standing place inside a building's footprint, in its own turned frame, as a world point. */
export function slotPoint(b: Building, slot: number): Point {
  const lx = (slot % b.w) - (b.w - 1) / 2;
  const ly = (Math.floor(slot / b.w) % b.h) - (b.h - 1) / 2;
  return localToWorld(b, lx, ly);
}

export { yardPoint, yardOf };

export function workplaceOf(s: GameState, v: Villager): Point {
  // Work that yields nothing this season (fields in winter) is done indoors.
  if (v.job !== 'idle' && v.job !== 'builder' && JOB_SPECS[v.job]?.perDay[calendarOf(s.day).season] === 0) return homeOf(s, v);
  const coworkers = s.villagers.filter((o) => o.job === v.job);
  const i = coworkers.indexOf(v);
  if (v.job === 'fisher') return pondEdge(s, i);
  if (v.job === 'builder') {
    const site = s.buildings.find((b) => !b.done);
    if (site) return slotPoint(site, i);
    return homeOf(s, v);
  }
  const kind = WORK_BUILDING[v.job];
  const places = kind ? s.buildings.filter((b) => b.kind === kind && b.done) : [];
  if (places.length === 0) return homeOf(s, v);
  const b = places[i % places.length];
  const slot = Math.floor(i / places.length);
  return slotPoint(b, slot);
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * The working day as fractions of a game day (see `daylight.ts` for the clock): set out at 08:00 (the walk lasts as long as the distance needs, capped by its window),
 * work until `WORK_ENDS`, walk home by sunset and be there for the night.
 */
const { atWork: AT_WORK, leaveWork: LEAVE_WORK, home: HOME } = WORK_DAY;
/**
 * On a winter evening with the fonó open: walk there after work, stay until about 21:20, then walk home,
 * at a walking pace, so they are home soon after the evening ends.
 */
const AT_FONO = 0.8;
const LEAVE_FONO = 0.925;
const HOME_FROM_FONO = 0.96;

/** Where one of the evening's company stands round the fonó, spread out so nobody shares a spot. */
function fonoSpot(s: GameState, v: Villager): Point | null {
  if (!fonoOpen(s) || !attendsFono(v)) return null;
  const fono = s.buildings.find((b) => b.kind === 'spinningHouse' && b.done);
  if (!fono) return null;
  // From the villager's id, not their place in a list, so nobody jumps when someone else joins or leaves the evening.
  const angle = v.id * 2.4; // the golden angle, so they fan out
  const r = 0.95 + 0.15 * (v.id % 3);
  return [fono.x + Math.cos(angle) * r, fono.y + Math.sin(angle) * r];
}

/** How far past a node's own radius a worker stands, so they work beside it rather than inside it. */
const STAND_GAP = 0.25;

/**
 * Where a worker stands to work a node: on the side they came from, just outside the node's radius,
 * fanned out a little by id so a crew does not stack on one spot.
 */
export function standingSpot(node: { kind: keyof typeof balance.placement.nodeRadius; x: number; y: number }, from: Point, id: number): Point {
  const away = Math.atan2(from[1] - node.y, from[0] - node.x) + ((id % 5) - 2) * 0.4;
  const r = balance.placement.nodeRadius[node.kind] + STAND_GAP;
  return [node.x + Math.cos(away) * r, node.y + Math.sin(away) * r];
}

/**
 * Where someone on a build or gather order is during the working day, `w` from 0 (starting work) to 1 (stopping):
 * at the building site, or walking out to the node, working there and carrying the load home.
 */
function workPosition(s: GameState, v: Villager): ((w: number) => Point) | null {
  const t = v.task;
  if (!t || t.type === 'go') return null;
  if (t.type === 'build') {
    const site = s.buildings.find((b) => b.id === t.buildingId && !b.done);
    if (!site) return null;
    const at = slotPoint(site, (v.id % site.h) * site.w + (v.id % site.w));
    return () => at;
  }
  const node = s.nodes.find((n) => n.id === t.nodeId);
  if (!node) return null;
  const dropOff = dropOffPoint(s, v);
  const at = standingSpot(node, dropOff, v.id);
  const load = loadFrom(node, O.gather[t.kind].carry);
  const { walk, total } = tripTimes(s, v, t.kind, node.x, node.y, load);
  if (total <= 0) return () => at;
  // Loads are carried back to the house the villager belongs to (not their scattered spawn spot), matching tripTimes.
  const out = walk / 2 / total;
  const back = 1 - out;
  return (w) => {
    const f = (t.trip + w / total) % 1;
    if (f < out) return lerp(dropOff, at, f / out);
    if (f < back) return at;
    return lerp(at, dropOff, (f - back) / out);
  };
}

/** The spot a gatherer was sent from, if they were sent from one: their first leg is walked by `gatherLeadPosition`. */
function gatherLead(v: Villager) {
  const t = v.task;
  return t && t.type === 'gather' ? t.lead : undefined;
}

/**
 * A gatherer sent to work from a spot walks straight to the node at the plain walking pace (as a move order would),
 * waits there until the route's own working time, then follows the route (`null`: the route takes over).
 * Times are in today's day fractions, so a walk that runs past midnight carries on without a jump.
 */
function gatherLeadPosition(s: GameState, v: Villager, dayFraction: number): Point | null {
  const t = v.task;
  const lead = gatherLead(v);
  if (!t || t.type !== 'gather' || !lead) return null;
  const node = s.nodes.find((n) => n.id === t.nodeId);
  if (!node) return null;
  const at = standingSpot(node, dropOffPoint(s, v), v.id); // the same spot the route works at, so the hand-over does not jump
  const { walk, total } = tripTimes(s, v, t.kind, node.x, node.y, loadFrom(node, O.gather[t.kind].carry));
  if (total <= 0) return null;
  const out = walk / 2 / total;
  const back = 1 - out;
  const leadAt = lead.at - (s.day - lead.day);
  const e = dayFraction - leadAt;
  if (e < 0) return [lead.x, lead.y];
  const days = Math.hypot(at[0] - lead.x, at[1] - lead.y) / walkUnitsPerDay(s, lead.day); // the pace when they set out, so a season change mid-walk doesn't rewind them
  if (e < days) return lerp([lead.x, lead.y], at, e / days);
  const arrives = leadAt + days;
  if (arrives >= LEAVE_WORK) return null;
  const span = LEAVE_WORK - AT_WORK;
  const fAtArrival = (((t.trip + Math.max(0, (arrives - AT_WORK) / span) / total) % 1) + 1) % 1;
  const wait = (fAtArrival < out ? (out - fAtArrival) * total : fAtArrival >= back ? (1 - fAtArrival + out) * total : 0) * span;
  return dayFraction < Math.max(arrives, AT_WORK) + wait ? at : null;
}

/**
 * Someone sent to work from a spot the player moved them to walks from that spot into their work route,
 * blending towards where the route has them, so neither end of the walk jumps.
 */
function fromLead(s: GameState, v: Villager, dayFraction: number, route: Point): Point {
  const lead = v.task ? (v.task.type !== 'go' ? v.task.lead : undefined) : v.lead;
  if (!lead) return route;
  const elapsed = s.day - lead.day + dayFraction - lead.at;
  if (elapsed < 0) return [lead.x, lead.y];
  const days = Math.hypot(route[0] - lead.x, route[1] - lead.y) / walkUnitsPerDay(s, lead.day); // the pace when they set out, so a season change mid-walk doesn't rewind them
  if (elapsed >= days) return route;
  return lerp([lead.x, lead.y], route, elapsed / days);
}

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home (by way of the fonó on winter evenings), sleep. */
export function villagerPosition(s: GameState, v: Villager, dayFraction: number, atYard = false): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = atYard ? yardOf(s, v) : house;
  // A move order keeps its own day, stretched for far spots.
  if (v.task && v.task.type === 'go') return walkerSpot(s, v.task, home, dayFraction, house);
  const led = gatherLeadPosition(s, v, dayFraction);
  if (led) return led;
  const route = routinePosition(s, v, dayFraction, house, home);
  return gatherLead(v) ? route : fromLead(s, v, dayFraction, route);
}

function routinePosition(s: GameState, v: Villager, dayFraction: number, house: Point, home: Point): Point {
  let workAt = workPosition(s, v);
  if (!workAt) {
    const job = workplaceOf(s, v);
    const work = job[0] === house[0] && job[1] === house[1] ? home : job;
    workAt = () => work;
  }
  const pace = walkUnitsPerDay(s);
  // Each leg takes as long as the distance needs at the walking pace, within its window of the day, then they stand and wait.
  const leg = (from: Point, to: Point, start: number, window: number): Point => {
    const days = Math.min(window, Math.hypot(to[0] - from[0], to[1] - from[1]) / pace);
    return days <= 0 || dayFraction >= start + days ? to : lerp(from, to, Math.max(0, dayFraction - start) / days);
  };
  if (dayFraction <= AT_WORK) return leg(home, workAt(0), 0, AT_WORK);
  if (dayFraction < LEAVE_WORK) return workAt((dayFraction - AT_WORK) / (LEAVE_WORK - AT_WORK));
  const work = workAt(1);
  const spot = fonoSpot(s, v);
  if (spot) {
    if (dayFraction < AT_FONO) return leg(work, spot, LEAVE_WORK, AT_FONO - LEAVE_WORK);
    if (dayFraction < LEAVE_FONO) return spot;
    return dayFraction < HOME_FROM_FONO ? leg(spot, home, LEAVE_FONO, HOME_FROM_FONO - LEAVE_FONO) : home;
  }
  if (dayFraction < HOME) return leg(work, home, LEAVE_WORK, HOME - LEAVE_WORK);
  return home;
}
