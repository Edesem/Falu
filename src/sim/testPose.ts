/** Test helpers: find valid building poses on a map instead of hard-coding coordinates. Not used by the game. */
import { addBuilding, buildingObb, markPlot, plotHousePose, placementProblem, type Pose } from './building';
import { BUILDING_SPECS, type Building, type BuildingKind } from './map';
import { createInitialState, type GameState } from './state';
import { unlockAll } from './unlocks';

export interface FindOptions {
  /** Rotation to try (radians); default 0. */
  rot?: number;
  /** Pose nearest to this point wins; default the middle of the map. */
  near?: [number, number];
  /** Spacing of the points tried. */
  step?: number;
  /** Poses to skip (for finding a second, different spot). */
  not?: (pose: Pose) => boolean;
}

/** The valid pose for `kind` nearest `near`, or null if the map has none. Plot kinds take the first empty plot's front. */
export function findPose(state: GameState, kind: BuildingKind, opts: FindOptions = {}): Pose | null {
  if (BUILDING_SPECS[kind].rule === 'plot') {
    for (const plot of state.plots) {
      const pose = plotHousePose(plot, kind);
      if (!opts.not?.(pose) && placementProblem(state, kind, pose) === null) return pose;
    }
    return null;
  }
  const step = opts.step ?? 0.5;
  const rot = opts.rot ?? 0;
  const [nx, ny] = opts.near ?? [state.map.width / 2, state.map.height / 2];
  const poses: Pose[] = [];
  for (let y = step; y < state.map.height; y += step)
    for (let x = step; x < state.map.width; x += step) poses.push({ x, y, rot });
  poses.sort((a, b) => Math.hypot(a.x - nx, a.y - ny) - Math.hypot(b.x - nx, b.y - ny) || a.y - b.y || a.x - b.x);
  return poses.find((p) => !opts.not?.(p) && placementProblem(state, kind, p) === null) ?? null;
}

/** Like `findPose`, but throws when there is no spot, so a test fails loudly. */
export function poseFor(state: GameState, kind: BuildingKind, opts: FindOptions = {}): Pose {
  const pose = findPose(state, kind, opts);
  if (!pose) throw new Error(`No valid pose for ${kind}`);
  return pose;
}

export { buildingObb };

/**
 * A new game with everything cleared away (nodes, buildings, plots, paths, pads) and flat ground, a square lake
 * at (2..6, 2..6) and a square clay pit at (24..29, 18..22): a blank stage for placement rules.
 */
export function bareWorld(seed = 1): GameState {
  const s = createInitialState(seed);
  unlockAll(s);
  s.nodes = [];
  s.buildings = [];
  s.plots = [];
  s.map.paths = [];
  s.map.pads = [];
  s.map.heights = s.map.heights!.map(() => 0);
  s.map.regions = [
    { kind: 'pond', points: [[2, 2], [6, 2], [6, 6], [2, 6]] },
    { kind: 'clay', points: [[24, 18], [29, 18], [29, 22], [24, 22]] },
  ];
  for (const t of s.map.tiles) {
    delete t.street;
    delete t.plotId;
    delete t.buildingId;
  }
  return s;
}

/** Marks a plot beside a path at the click and stands a finished, empty house on it. Throws if the plot is refused. */
export function addHouseOnNewPlot(state: GameState, click: [number, number] = [24.5, 14.5], opts: { familyId?: number } = {}): Building {
  const refusal = markPlot(state, click[0], click[1]);
  if (refusal) throw new Error(`No plot at ${click}: ${refusal}`);
  const plot = state.plots[state.plots.length - 1];
  return addBuilding(state, 'house', plotHousePose(plot, 'house'), { done: true, ...opts });
}
