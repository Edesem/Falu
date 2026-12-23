import { closestOnObb, closestOnSegment, type Pt } from '../sim/geom';
import { builderSite } from '../sim/houseUpgrades';
import type { Building } from '../sim/map';
import { villagerPosition, workBuildingOf } from '../sim/positions';
import { solidBox, WORKED_INSIDE } from '../sim/solid';
import type { GameState, Villager } from '../sim/state';
import { sheepPose } from './sheep';

/** The nearest point of the lake's shore or a stream to `p`. */
function nearestWater(s: GameState, p: Pt): Pt | null {
  let best: Pt | null = null;
  let bestD = Infinity;
  const consider = (a: Pt, b: Pt) => {
    const q = closestOnSegment(p, a, b);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) [best, bestD] = [q, d];
  };
  for (const r of s.map.regions) if (r.kind === 'pond') r.points.forEach((a, i) => consider(a, r.points[(i + 1) % r.points.length]));
  for (const st of s.map.streams ?? []) for (let i = 1; i < st.points.length; i++) consider(st.points[i - 1], st.points[i]);
  return best;
}

/**
 * The point on the ground a villager at work turns to: the tree, stone, bush or sheep they are taking from, the nearest
 * wall of what they are building or working at, or the water they fish. Null when they stand in among their work (a
 * field) or have nothing to face. Only meaningful while `activityOf` says they are working.
 */
export function workFocus(s: GameState, v: Villager, dayFraction: number): Pt | null {
  const at = () => villagerPosition(s, v, dayFraction, true);
  const wall = (b: Building | undefined) => (b && !WORKED_INSIDE.includes(b.kind) ? closestOnObb(solidBox(b), at()) : null);
  const t = v.task;
  if (t?.type === 'gather') {
    const sheep = t.kind === 'sheep' ? s.nodes.find((n) => n.id === t.nodeId) : undefined;
    if (!sheep) return [t.x, t.y];
    const pose = sheepPose(sheep, dayFraction);
    return [pose.x, pose.y];
  }
  if (t?.type === 'build') return wall(s.buildings.find((b) => b.id === t.buildingId));
  if (t) return null;
  if (v.round?.job === 'woodcutter') {
    const tree = s.nodes.find((n) => n.id === v.round!.nodeId);
    return tree ? [tree.x, tree.y] : null;
  }
  if (v.job === 'builder') return wall(builderSite(s));
  if (v.job === 'fisher') return nearestWater(s, at());
  return wall(workBuildingOf(s, v));
}
