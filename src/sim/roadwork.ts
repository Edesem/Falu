/**
 * Paving: a path the player draws is only marked out. Villagers with the builder's job walk to it and lay it a section (a metre)
 * at a time from its first point, oldest path first, before they go on to building sites. It costs nothing but their time.
 */
import balance from './balance.json';
import { builderSite } from './houseUpgrades';
import { currentSpot, deposit, doorPoint, leadActive, villageCentre, wakesAt, walkUnitsPerSecond, wayTo, yardOf } from './orders';
import { pathSamples, pointAtLength } from './paths';
import { findPath } from './pathfinding';
import { travelAlong, travelLength } from './roads';
import { buildSpot } from './slots';
import { polylineLength } from './spline';
import type { Path } from './map';
import type { GameState, Villager } from './state';

const P = balance.paths;

/** How far behind the end of the paving a builder may fall before they walk after it rather than shuffle along. */
const FOLLOW = 0.5;

/** Where a builder who is out paving stands. */
export function pavingSpot(s: GameState, v: Villager): [number, number] {
  const p = v.paving!;
  return p.t >= 1 ? p.to : travelAlong(s.map, wayTo(s, p.from, p.to), p.t);
}

/** Stops paving at day fraction `at`, leaving them to walk on from where they are. */
export function stopPaving(s: GameState, v: Villager, at = s.dayClock): void {
  if (!v.paving) return;
  const [x, y] = pavingSpot(s, v);
  v.paving = undefined;
  v.lead = { x, y, day: s.day, at };
}

/** The end of what is laid, where the next section goes; builders stand a little apart across it. */
function frontier(path: Path, v: Villager): [number, number] {
  const line = pathSamples(path);
  const at = path.built! * P.sectionLength;
  const [x, y] = pointAtLength(line, at);
  const [ax, ay] = pointAtLength(line, at - P.sectionLength);
  const [bx, by] = pointAtLength(line, at + P.sectionLength);
  const d = Math.hypot(bx - ax, by - ay) || 1;
  const side = ((v.id % 3) - 1) * (P.width / 3);
  return [x - ((by - ay) / d) * side, y + ((bx - ax) / d) * side];
}

/** The end of the section being laid: what a paving builder faces. */
export function pavingAhead(s: GameState): [number, number] | null {
  const path = pavedNext(s);
  return path ? pointAtLength(pathSamples(path), (Math.floor(path.built!) + 1) * P.sectionLength) : null;
}

/** The path the builders are on: the oldest one not yet finished. */
const pavedNext = (s: GameState): Path | undefined => s.map.paths.find((p) => p.built !== undefined);

/**
 * Turns a newly marked path round when the village cannot walk to the end it was drawn from but can to the other (a line
 * drawn from across water towards home), so the builders start where they can get to and lay the crossing as they go.
 */
export function startFromNearSide(s: GameState): void {
  const i = s.map.paths.length - 1;
  const path = s.map.paths[i];
  const hall = s.buildings.find((b) => b.kind === 'villageHall');
  const home = hall ? doorPoint(hall) : villageCentre(s);
  const [first, last] = [path.points[0], path.points[path.points.length - 1]];
  if (findPath(s, home, first) || !findPath(s, home, last)) return;
  s.map.paths[i] = { ...path, points: [...path.points].reverse() };
}

/** Where a builder sets out from: where they are on the way somewhere, at their site, waiting, or where they slept (home or a camp). */
function setOffPoint(s: GameState, v: Villager): [number, number] {
  if (leadActive(s, v, s.dayClock)) return currentSpot(s, v, s.dayClock);
  // At first light they are still at home.
  const atWork = s.dayClock > 0;
  const site = atWork ? builderSite(s) : undefined;
  if (site) return buildSpot(s, site, v.id);
  if (atWork && v.stay) return [v.stay.x, v.stay.y];
  return wakesAt(s, v) ?? yardOf(s, v);
}

/** `dt` real seconds (normal speed) of every builder's paving. */
export function stepRoadwork(s: GameState, dt: number): void {
  for (const v of s.villagers) {
    const path = v.job === 'builder' && !v.task ? pavedNext(s) : undefined;
    if (!path) {
      stopPaving(s, v);
      continue;
    }
    if (!v.paving) {
      const from = setOffPoint(s, v);
      if (v.carrying) deposit(s, v);
      v.lead = undefined;
      v.stay = undefined;
      v.paving = { from, to: frontier(path, v), t: 0 };
    }
    const p = v.paving;
    let time = dt;
    if (p.t < 1) {
      const seconds = travelLength(s.map, wayTo(s, p.from, p.to)) / walkUnitsPerSecond(s);
      const left = (1 - p.t) * seconds;
      p.t = left <= time ? 1 : p.t + time / seconds;
      time = Math.max(0, time - left);
      if (p.t < 1) continue;
    }
    const spot = frontier(path, v);
    if (Math.hypot(spot[0] - p.to[0], spot[1] - p.to[1]) > FOLLOW) {
      v.paving = { from: p.to, to: spot, t: 0 };
      continue;
    }
    path.built! += time / P.secondsPerSection;
    if (path.built! * P.sectionLength >= polylineLength(pathSamples(path)) - 1e-9) delete path.built;
    else p.to = frontier(path, v);
    p.from = p.to;
  }
}
