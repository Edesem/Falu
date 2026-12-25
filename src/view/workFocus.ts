import { findSite } from '../sim/sites';
import { pavingAhead } from '../sim/roadwork';
import { closestOnObb, closestOnSegment, type Pt } from '../sim/geom';
import { hoursOn } from '../sim/dayHours';
import { GREEN, onGreen } from '../sim/greenLayout';
import { builderSite } from '../sim/houseUpgrades';
import type { Building, Plot } from '../sim/map';
import { NODE_JOBS } from '../sim/nodeWork';
import { festivalGathering, partsAt, workBuildingOf } from '../sim/positions';
import { solidBox, WORKED_INSIDE } from '../sim/solid';
import type { GameState, Villager } from '../sim/state';
import { sheepPose } from './sheep';

/** The nearest point to `p` of the water that is fished: the lake and rivers, creeks only when the map has neither. */
function nearestWater(s: GameState, p: Pt): Pt | null {
  let best: Pt | null = null;
  let bestD = Infinity;
  const consider = (a: Pt, b: Pt) => {
    const q = closestOnSegment(p, a, b);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) [best, bestD] = [q, d];
  };
  const ponds = s.map.regions.filter((r) => r.kind === 'pond');
  const streams = s.map.streams ?? [];
  const rivers = streams.filter((st) => st.kind === 'river');
  for (const r of ponds) r.points.forEach((a, i) => consider(a, r.points[(i + 1) % r.points.length]));
  for (const st of ponds.length || rivers.length ? rivers : streams) for (let i = 1; i < st.points.length; i++) consider(st.points[i - 1], st.points[i]);
  return best;
}

/** The middle of a finished green's dance ring. */
function danceRing(green: Building | undefined | null): Pt | null {
  return green?.kind === 'green' && green.done ? onGreen(green, GREEN.ring.x, GREEN.ring.z) : null;
}

/** What someone at the festival turns to: the dancing, from the fires being lit to the end of the evening. */
export function festivalFocus(s: GameState, v: Villager, dayFraction: number): Pt | null {
  const on = festivalGathering(s, v) && dayFraction >= hoursOn(s.day).gatherAt && dayFraction < partsAt(s);
  return on ? danceRing(s.buildings.find((b) => b.kind === 'green' && b.done)) : null;
}

/**
 * The point on the ground a villager at work, standing at `from`, turns to: the tree, stone, bush or sheep they are taking from, the nearest
 * wall of what they are building or working at, or the water they fish. Null when they stand in among their work (a
 * field) or have nothing to face. Only meaningful while `activityOf` says they are working.
 */
export function workFocus(s: GameState, v: Villager, dayFraction: number, from: Pt): Pt | null {
  const wall = (b: Building | Plot | undefined) => (b && !('kind' in b && WORKED_INSIDE.includes(b.kind)) ? closestOnObb(solidBox(b), from) : null);
  const t = v.task;
  if (t?.type === 'gather') {
    const sheep = t.kind === 'sheep' ? s.nodes.find((n) => n.id === t.nodeId) : undefined;
    if (!sheep) return [t.x, t.y];
    const pose = sheepPose(sheep, dayFraction);
    return [pose.x, pose.y];
  }
  if (t?.type === 'build') return wall(findSite(s, t.buildingId));
  if (t) return null;
  if (v.round && NODE_JOBS[v.round.job]) {
    const node = s.nodes.find((n) => n.id === v.round!.nodeId);
    return node ? [node.x, node.y] : null;
  }
  if (v.job === 'builder' && v.paving) return pavingAhead(s);
  if (v.job === 'builder') return wall(builderSite(s));
  if (v.job === 'musician') return danceRing(workBuildingOf(s, v));
  if (v.job === 'fisher') return nearestWater(s, from);
  return wall(workBuildingOf(s, v));
}
