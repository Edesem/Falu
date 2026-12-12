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
 * The working day as fractions of a game day, which starts at 08:00 (see `DAY_START_HOUR`):
 * walk out until about 09:10, work until about 17:40, home by 20:00 and there for the night.
 */
const { atWork: AT_WORK, leaveWork: LEAVE_WORK, home: HOME } = WORK_DAY;
/** On a winter evening with the fonó open: walk there after work, stay until about 22:30, then walk home. */
const AT_FONO = 0.47;
const LEAVE_FONO = 0.605;
const HOME_FROM_FONO = 0.69;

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

/** Where someone on a direct order is: walking out, working at the node, or carrying the load home. */
function taskPosition(s: GameState, v: Villager, dayFraction: number, home: Point, house: Point = home): Point | null {
  const t = v.task;
  if (!t) return null;
  if (t.type === 'go') return walkerSpot(s, t, home, dayFraction, house);
  if (t.type === 'build') {
    const site = s.buildings.find((b) => b.id === t.buildingId && !b.done);
    return site ? slotPoint(site, (v.id % site.h) * site.w + (v.id % site.w)) : null;
  }
  const node = s.nodes.find((n) => n.id === t.nodeId);
  if (!node) return null;
  const at: Point = [node.x, node.y];
  const load = loadFrom(node, O.gather[t.kind].carry);
  const { walk, total } = tripTimes(s, v, t.kind, node.x, node.y, load);
  if (total <= 0) return at;
  // Loads are carried back to the house the villager belongs to (not their scattered spawn spot), matching tripTimes.
  // `home` is deliberately not used for this leg.
  const dropOff = dropOffPoint(s, v);
  const out = walk / 2 / total;
  const back = 1 - out;
  const lead = gatherLead(v);
  if (lead) {
    // Sent to work from a spot: walk straight to the node at the plain walking pace (as a move order would), wait there
    // until the route's own working time, then follow the route. No blending with the route's moving start.
    // Times are in today's day fractions, so a walk that runs past midnight carries on without a jump.
    const leadAt = lead.at - (s.day - lead.day);
    const e = dayFraction - leadAt;
    if (e < 0) return [lead.x, lead.y];
    const d = Math.hypot(at[0] - lead.x, at[1] - lead.y);
    const days = d / walkUnitsPerDay(s, lead.day); // the pace when they set out, so a season change mid-walk doesn't rewind them
    if (e < days) return lerp([lead.x, lead.y], at, e / days);
    const arrives = leadAt + days;
    const fAtArrival = (((t.trip + arrives / total) % 1) + 1) % 1;
    const wait = fAtArrival < out ? (out - fAtArrival) * total : fAtArrival >= back ? (1 - fAtArrival + out) * total : 0;
    if (dayFraction < arrives + wait) return at;
  }
  const f = (t.trip + dayFraction / total) % 1;
  if (f < out) return lerp(dropOff, at, f / out);
  if (f < back) return at;
  return lerp(at, dropOff, (f - back) / out);
}

/** The spot a gatherer was sent from, if they were sent from one: their first leg is walked by `taskPosition`. */
function gatherLead(v: Villager) {
  const t = v.task;
  return t && t.type === 'gather' ? t.lead : undefined;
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

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home, sleep. */
export function villagerPosition(s: GameState, v: Villager, dayFraction: number, atYard = false): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = atYard ? yardOf(s, v) : house;
  const ordered = taskPosition(s, v, dayFraction, home, house);
  if (ordered) return gatherLead(v) ? ordered : fromLead(s, v, dayFraction, ordered);
  return fromLead(s, v, dayFraction, routinePosition(s, v, dayFraction, house, home));
}

function routinePosition(s: GameState, v: Villager, dayFraction: number, house: Point, home: Point): Point {
  const job = workplaceOf(s, v);
  const work = job[0] === house[0] && job[1] === house[1] ? home : job;
  if (dayFraction <= AT_WORK) return lerp(home, work, dayFraction / AT_WORK);
  if (dayFraction < LEAVE_WORK) return work;
  const spot = fonoSpot(s, v);
  if (spot) {
    if (dayFraction < AT_FONO) return lerp(work, spot, (dayFraction - LEAVE_WORK) / (AT_FONO - LEAVE_WORK));
    if (dayFraction < LEAVE_FONO) return spot;
    return dayFraction < HOME_FROM_FONO ? lerp(spot, home, (dayFraction - LEAVE_FONO) / (HOME_FROM_FONO - LEAVE_FONO)) : home;
  }
  if (dayFraction < HOME) return lerp(work, home, (dayFraction - LEAVE_WORK) / (HOME - LEAVE_WORK));
  return home;
}
