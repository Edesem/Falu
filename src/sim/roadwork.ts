/**
 * Paving: a path the player draws is only marked out. Villagers with the builder's job walk to it and lay it a section (a metre)
 * at a time from its first point, oldest path first, before they go on to building sites. It costs nothing but their time.
 */
import balance from './balance.json';
import { builderSite } from './houseUpgrades';
import { bedOf, currentSpot, deposit, leadActive, walkUnitsPerSecond, wayTo, WORK_DAY, yardOf } from './orders';
import { pathSamples, pointAtLength } from './paths';
import { pathLength, pointAlong } from './pathfinding';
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
  return p.t >= 1 ? p.to : pointAlong(wayTo(s, p.from, p.to), p.t);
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

/** Where a builder sets out from: where they are on the way somewhere, at their site, waiting, or at home. */
function setOffPoint(s: GameState, v: Villager): [number, number] {
  if (leadActive(s, v, s.dayClock)) return currentSpot(s, v, s.dayClock);
  const atWork = s.dayClock > WORK_DAY.atWork;
  const site = atWork ? builderSite(s) : undefined;
  if (site) return buildSpot(s, site, v.id);
  if (atWork && v.stay) return [v.stay.x, v.stay.y];
  return bedOf(s, v)?.step ?? yardOf(s, v);
}

/** `dt` real seconds (normal speed) of every builder's paving. */
export function stepRoadwork(s: GameState, dt: number): void {
  for (const v of s.villagers) {
    const path = v.job === 'builder' && !v.task ? s.map.paths.find((p) => p.built !== undefined) : undefined;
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
      const seconds = pathLength(wayTo(s, p.from, p.to)) / walkUnitsPerSecond(s);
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
