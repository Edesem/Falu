import balance from '../sim/balance.json';
import { planBridge } from '../sim/bridges';
import { plantProblem } from '../sim/nodes';
import { moveProblem, placementProblem, planPlot, resolvePose } from '../sim/building';
import type { Obb } from '../sim/geom';
import { BUILDING_SPECS, type BuildingKind } from '../sim/map';
import type { GameState } from '../sim/state';
import type { Tool } from '../ui/uiState';

export interface ToolPreview {
  /** The box the tool would put down, where the sim would put it (snapped). */
  box: Obb;
  /** Why the sim would refuse it, or null if it would accept. */
  problem: string | null;
  /** The box the pointer asked for, when snapping moved or turned it; null if snapping changed nothing. */
  ghost: Obb | null;
  /** The radius of the circle the building will work, drawn round the box. */
  reach?: number;
}

const MOVED = 0.01;

/** The buildings whose circle is drawn while they are being placed. */
const SHOWS_REACH: readonly BuildingKind[] = ['woodcutterHut', 'quarry'];

/** What a placing tool shows under the pointer at a ground point (floats); null for tools that place no box. */
export function toolPreview(state: GameState, tool: Tool, x: number, y: number): ToolPreview | null {
  if (tool.type === 'building' && tool.kind === 'bridge') return { ...planBridge(state, x, y, tool.rot, tool.bridge), ghost: null };
  if (tool.type === 'building') {
    const standing = state.buildings.find((b) => b.id === tool.moving);
    const [w, h] = standing ? [standing.w, standing.h] : BUILDING_SPECS[tool.kind].size;
    const pose = resolvePose(state, tool.kind, x, y, tool.rot);
    const box = { ...pose, w, h };
    const moved = Math.hypot(pose.x - x, pose.y - y) > MOVED || Math.abs(Math.sin(pose.rot - tool.rot)) > MOVED;
    const problem = tool.moving === undefined ? placementProblem(state, tool.kind, pose) : moveProblem(state, tool.moving, pose);
    const reach = SHOWS_REACH.includes(tool.kind) ? BUILDING_SPECS[tool.kind].radius : undefined;
    return { box, problem, ghost: moved ? { x, y, rot: tool.rot, w, h } : null, reach };
  }
  if (tool.type === 'plot') {
    const plan = planPlot(state, x, y);
    if ('box' in plan) return { box: plan.box, problem: null, ghost: null };
    return { box: { x, y, rot: 0, w: balance.placement.plot.width, h: balance.map.plotDepth }, problem: plan.problem, ghost: null };
  }
  if (tool.type === 'plant') return { box: { x, y, rot: 0, w: balance.nodes.plant.footprint, h: balance.nodes.plant.footprint }, problem: plantProblem(state, x, y), ghost: null };
  return null;
}
