import { buildingObb } from '../sim/building';
import type { Command } from '../sim/commands';
import { inShape } from '../sim/fieldShape';
import { pointInObb, type Obb } from '../sim/geom';
import { pathSamples } from '../sim/paths';
import { BUILDING_SPECS } from '../sim/map';
import balance from '../sim/balance.json';
import { isExplored } from '../sim/fog';
import { nearestOnPolyline } from '../sim/spline';
import type { GameState } from '../sim/state';

/** How far beside a path's edge a click still counts as on it, in world units. */
const PATH_SLACK = balance.paths.clickSlack;

/** A box grown by `by` on every side, so thin things (a fence is 0.2 deep) can still be clicked. */
function inflated(o: Obb, by: number): Obb {
  return { ...o, w: o.w + 2 * by, h: o.h + 2 * by };
}

export type RemoveCommand = Extract<Command, { type: 'removePath' | 'removePlot' | 'cancelSite' | 'removeDecoration' | 'clearBush' | 'removeBridge' }>;

/**
 * What the Remove tool would take away at a ground point: an unfinished site first, then a finished decoration, then a berry bush, then a plot, then a path, then a bridge (a path over it has to go first).
 * It reads the sim's geometry (boxes and the path's centre line), so it works at any rotation and curve.
 */
export function removeTarget(state: GameState, x: number, y: number): RemoveCommand | null {
  const p: [number, number] = [x, y];
  const site = state.buildings.find((b) => !b.done && (b.shape ? inShape(p, b.shape) : pointInObb(p, buildingObb(b))));
  if (site) return { type: 'cancelSite', buildingId: site.id };
  const decoration = state.buildings.find((b) => b.done && BUILDING_SPECS[b.kind].decoration && pointInObb(p, inflated(buildingObb(b), PATH_SLACK)));
  if (decoration) return { type: 'removeDecoration', buildingId: decoration.id };
  const bush = state.nodes.find((n) => n.kind === 'bush' && Math.hypot(n.x - x, n.y - y) <= balance.placement.nodeRadius.bush && isExplored(state, n.x, n.y));
  if (bush) return { type: 'clearBush', id: bush.id };
  const plot = state.plots.find((q) => pointInObb(p, q));
  if (plot) return { type: 'removePlot', plotId: plot.id };
  let best: { id: number; dist: number } | undefined;
  for (const path of state.map.paths) {
    const dist = nearestOnPolyline(pathSamples(path), p).dist - path.width / 2;
    if (dist <= PATH_SLACK && (!best || dist < best.dist)) best = { id: path.id, dist };
  }
  if (best) return { type: 'removePath', pathId: best.id };
  const bridge = state.buildings.find((b) => b.kind === 'bridge' && b.done && pointInObb(p, buildingObb(b)));
  return bridge ? { type: 'removeBridge', buildingId: bridge.id } : null;
}

/**
 * The ground point the Remove tool works on. A bush stands up from the ground, so a click on its leaves lands on the ground
 * behind it: with a bush under the pointer (`nodeId`, what was picked) the point is the bush's own.
 */
export function removeSpot(state: GameState, nodeId: number | undefined, ground: [number, number]): [number, number] {
  const bush = nodeId === undefined ? undefined : state.nodes.find((n) => n.id === nodeId && n.kind === 'bush');
  return bush ? [bush.x, bush.y] : ground;
}

/** Removes whatever is at the point. Returns the reason it was refused, or null once it is gone. */
export function removeAt(
  game: { state: GameState; dispatch: (cmd: Command) => string | null },
  x: number,
  y: number,
): string | null {
  const cmd = removeTarget(game.state, x, y);
  return cmd ? game.dispatch(cmd) : 'Nothing to remove here';
}
