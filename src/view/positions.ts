import balance from '../sim/balance.json';
import type { Building, BuildingKind } from '../sim/map';
import { calendarOf } from '../sim/calendar';
import { attendsFono } from '../sim/fonoAttendance';
import { JOB_SPECS } from '../sim/jobs';
import { bankPoint } from '../sim/world';
import { loadFrom } from '../sim/nodes';
import { homePoint, tripTimes, villageCentre } from '../sim/orders';
import type { GameState, Villager } from '../sim/state';
import { SUNSET_AT, WORK_ENDS } from './daylight';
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

/** Beside the door on the yard side, not inside the walls: where a villager "at home" stands. */
export function yardPoint(b: Building): Point {
  return localToWorld(b, 0.46, 0.12);
}

/** Where a villager "at home" stands: the yard of their family's house, or the village centre if they have none. */
export function yardOf(s: GameState, v: Villager): Point {
  const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId);
  return house ? yardPoint(house) : homeOf(s, v);
}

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
 * The working day as fractions of a game day (see `daylight.ts` for the clock): walk out from 08:00,
 * work until `WORK_ENDS`, home by sunset and there for the night.
 */
const AT_WORK = 0.05;
const LEAVE_WORK = WORK_ENDS;
const HOME = SUNSET_AT;
/**
 * On a winter evening with the fonó open: walk there after work, stay until about 21:20, then walk home,
 * at a walking pace, so the last of them get in a little after midnight.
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

/**
 * Where someone on a direct order is during the working day, `w` from 0 (starting work) to 1 (stopping):
 * at the building site, or walking out to the node, working there and carrying the load home.
 */
function taskPosition(s: GameState, v: Villager, home: Point): ((w: number) => Point) | null {
  const t = v.task;
  if (!t) return null;
  if (t.type === 'build') {
    const site = s.buildings.find((b) => b.id === t.buildingId && !b.done);
    if (!site) return null;
    const at = slotPoint(site, (v.id % site.h) * site.w + (v.id % site.w));
    return () => at;
  }
  const node = s.nodes.find((n) => n.id === t.nodeId);
  if (!node) return null;
  const at: Point = [node.x, node.y];
  const load = loadFrom(node, O.gather[t.kind].carry);
  const { walk, total } = tripTimes(s, v, t.kind, node.x, node.y, load);
  if (total <= 0) return () => at;
  const out = walk / 2 / total;
  const back = 1 - out;
  // As many trips in the working day as the sim counts in a whole day.
  return (w) => {
    const f = (t.trip + w / total) % 1;
    if (f < out) return lerp(home, at, f / out);
    if (f < back) return at;
    return lerp(at, home, (f - back) / out);
  };
}

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home (by way of the fonó on winter evenings), sleep. */
export function villagerPosition(s: GameState, v: Villager, dayFraction: number, atYard = false): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = atYard ? yardOf(s, v) : house;
  let workAt = taskPosition(s, v, home);
  if (!workAt) {
    const job = workplaceOf(s, v);
    const work = job[0] === house[0] && job[1] === house[1] ? home : job;
    workAt = () => work;
  }
  if (dayFraction <= AT_WORK) return lerp(home, workAt(0), dayFraction / AT_WORK);
  if (dayFraction < LEAVE_WORK) return workAt((dayFraction - AT_WORK) / (LEAVE_WORK - AT_WORK));
  const work = workAt(1);
  const spot = fonoSpot(s, v);
  if (spot) {
    if (dayFraction < AT_FONO) return lerp(work, spot, (dayFraction - LEAVE_WORK) / (AT_FONO - LEAVE_WORK));
    if (dayFraction < LEAVE_FONO) return spot;
    return dayFraction < HOME_FROM_FONO ? lerp(spot, home, (dayFraction - LEAVE_FONO) / (HOME_FROM_FONO - LEAVE_FONO)) : home;
  }
  if (dayFraction < HOME) return lerp(work, home, (dayFraction - LEAVE_WORK) / (HOME - LEAVE_WORK));
  return home;
}
