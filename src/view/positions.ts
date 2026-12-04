import balance from '../sim/balance.json';
import { NEIGHBOURS, tileAt, type BuildingKind } from '../sim/map';
import { calendarOf } from '../sim/calendar';
import { JOB_SPECS } from '../sim/jobs';
import { loadFrom } from '../sim/nodes';
import { homeTile, tripTimes, villageCentre } from '../sim/orders';
import type { GameState, Villager } from '../sim/state';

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
};

export const homeOf = (s: GameState, v: Villager): Point => homeTile(s, v);

function pondEdge(s: GameState, i: number): Point {
  const spots: Point[] = [];
  s.map.tiles.forEach((t, idx) => {
    if (t.terrain === 'pond') return;
    const x = idx % s.map.width;
    const y = Math.floor(idx / s.map.width);
    if (NEIGHBOURS.some(([dx, dy]) => tileAt(s.map, x + dx, y + dy)?.terrain === 'pond')) spots.push([x + 0.5, y + 0.5]);
  });
  return spots[(i * 7) % spots.length] ?? villageCentre(s);
}

export function workplaceOf(s: GameState, v: Villager): Point {
  // Work that yields nothing this season (fields in winter) is done indoors.
  if (v.job !== 'idle' && v.job !== 'builder' && JOB_SPECS[v.job]?.perDay[calendarOf(s.day).season] === 0) return homeOf(s, v);
  const coworkers = s.villagers.filter((o) => o.job === v.job);
  const i = coworkers.indexOf(v);
  if (v.job === 'fisher') return pondEdge(s, i);
  if (v.job === 'builder') {
    const site = s.buildings.find((b) => !b.done);
    if (site) return [site.x + 0.5 + (i % site.w), site.y + 0.5 + (Math.floor(i / site.w) % site.h)];
    return homeOf(s, v);
  }
  const kind = WORK_BUILDING[v.job];
  const places = kind ? s.buildings.filter((b) => b.kind === kind && b.done) : [];
  if (places.length === 0) return homeOf(s, v);
  const b = places[i % places.length];
  const slot = Math.floor(i / places.length);
  return [b.x + 0.5 + (slot % b.w), b.y + 0.5 + (Math.floor(slot / b.w) % b.h)];
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * The working day as fractions of a game day, which starts at 08:00 (see `DAY_START_HOUR`):
 * walk out until about 09:10, work until about 17:40, home by 20:00 and there for the night.
 */
const AT_WORK = 0.05;
const LEAVE_WORK = 0.4;
const HOME = 0.5;

/** Where someone on a direct order is: walking out, working at the node, or carrying the load home. */
function taskPosition(s: GameState, v: Villager, dayFraction: number, home: Point): Point | null {
  const t = v.task;
  if (!t) return null;
  if (t.type === 'build') {
    const site = s.buildings.find((b) => b.id === t.buildingId && !b.done);
    return site ? [site.x + 0.5 + (v.id % site.w), site.y + 0.5 + (v.id % site.h)] : null;
  }
  const node = s.nodes.find((n) => n.id === t.nodeId);
  if (!node) return null;
  const at: Point = [node.x + 0.5, node.y + 0.5];
  const load = loadFrom(node, O.gather[t.kind].carry);
  const { walk, total } = tripTimes(s, v, t.kind, node.x, node.y, load);
  if (total <= 0) return at;
  const f = (t.trip + dayFraction / total) % 1;
  const out = walk / 2 / total;
  const back = 1 - out;
  if (f < out) return lerp(home, at, f / out);
  if (f < back) return at;
  return lerp(at, home, (f - back) / out);
}

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home, sleep. */
export function villagerPosition(s: GameState, v: Villager, dayFraction: number, yard?: (home: Point) => Point): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = yard ? yard(house) : house;
  const ordered = taskPosition(s, v, dayFraction, home);
  if (ordered) return ordered;
  const job = workplaceOf(s, v);
  const work = job[0] === house[0] && job[1] === house[1] ? home : job;
  if (dayFraction <= AT_WORK) return lerp(home, work, dayFraction / AT_WORK);
  if (dayFraction < LEAVE_WORK) return work;
  if (dayFraction < HOME) return lerp(work, home, (dayFraction - LEAVE_WORK) / (HOME - LEAVE_WORK));
  return home;
}
