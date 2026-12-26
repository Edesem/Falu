import { isBuilding, openSites, plotUnbuilt } from './sites';
import { keepWear } from './upkeep';
import { plotOfJob, plotPlaces } from './fields';
import { boxHitsShape, cutShape, DRAWN_NAMES, isDrawn, ringsOf, shapeArea, boxRound, buildingHitsBox, buildingHitsCircle, segmentShapeDistance, shapeDistance, shapeSamples, type Shape } from './fieldShape';
import { exploredBounds, isExplored } from './fog';
import balance from './balance.json';
import { placeBridge, planBridge } from './bridges';
import { buildSpeedFor, effectiveBuildingCost } from './cultures';
import {
  aabbOfObb,
  closestOnSegment,
  type Aabb,
  distanceToPolygon,
  obbCircleOverlap,
  obbCorners,
  obbOverlap,
  obbPointDistance,
  obbPolylineDistance,
  pointInObb,
  pointInPolygon,
  type Obb,
} from './geom';
import {
  BUILDING_SPECS,
  turnKey,
  DEFAULT_HOUSE,
  type Building,
  type BuildingKind,
  type DrawnKind,
  type BuildingSpec,
  type HouseOptions,
  type Path,
  type PlacementRule,
  type Plot,
} from './map';
import { isBareBush, type GameNode } from './nodes';
import { solidBox } from './solid';
import { clearWalks, endOrdersInside, endTask, markBuilt } from './orders';
import { pathSamples } from './paths';
import { placeDef } from './placeCards';
import { streamBox } from './streams';
import { nearestOnPolyline, type NearestOnPolyline, type Pt } from './spline';
import { terrainHeight } from './terrain';
import { landJoins } from './landmass';
import { crossingsOf } from './pathfinding';
import { hallStage } from './progression';
import { lockProblem } from './unlocks';
import { applyUpgradeWork } from './houseUpgrades';
import { creditWork } from './credit';
import { RESOURCES, type GameState, type Resources, type Villager } from './state';

/** Material cost of a building, including house choices. */
export function buildingCost(kind: BuildingKind, house: HouseOptions = DEFAULT_HOUSE): Partial<Resources> {
  const cost: Partial<Resources> = { ...BUILDING_SPECS[kind].cost };
  if (kind !== 'house') return cost;
  if (house.roof === 'shingle') {
    cost.wood = (cost.wood ?? 0) + (cost.reed ?? 0);
    delete cost.reed;
  }
  if (house.size === 'large') {
    for (const r of Object.keys(cost) as (keyof Resources)[]) {
      cost[r] = Math.round(cost[r]! * balance.house.largeCostFactor);
    }
  }
  if (house.porch) cost.wood = (cost.wood ?? 0) + balance.house.porchWood;
  return cost;
}

export function buildPointsFor(kind: BuildingKind, house: HouseOptions = DEFAULT_HOUSE): number {
  const base = BUILDING_SPECS[kind].buildPoints;
  return kind === 'house' && house.size === 'large' ? Math.round(base * balance.house.largeCostFactor) : base;
}

const PL = balance.placement;
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
/** Slack for floating-point rounding when a plot or a path clearance is exactly met. */
const TOLERANCE = 1e-6;

/** Where a building stands: its centre and rotation (radians). */
export interface Pose {
  x: number;
  y: number;
  rot: number;
}

/** The oriented box a building of this kind would fill at the pose. */
export function poseObb(kind: BuildingKind, pose: Pose): Obb {
  const [w, h] = BUILDING_SPECS[kind].size;
  return { x: pose.x, y: pose.y, rot: pose.rot, w, h };
}

export function buildingObb(b: Pick<Building, 'x' | 'y' | 'rot' | 'w' | 'h'>): Obb {
  return { x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h };
}

/** The box a standing building would fill at another pose: it keeps its size, which can be smaller than what is built today. */
function standingObb(b: Building, pose: Pose): Obb {
  return { x: pose.x, y: pose.y, rot: pose.rot, w: b.w, h: b.h };
}

/** The unit vector pointing away from the path, into the plot. */
function depthAxis(rot: number): Pt {
  return [-Math.sin(rot), Math.cos(rot)];
}

/** Where a building of this kind stands at the front of a plot, facing the path. */
export function plotHousePose(plot: Plot, kind: BuildingKind): Pose {
  const [ax, ay] = depthAxis(plot.rot);
  const back = -plot.h / 2 + BUILDING_SPECS[kind].size[1] / 2;
  return { x: round3(plot.x + ax * back), y: round3(plot.y + ay * back), rot: plot.rot };
}

/** Whether something already stands on the plot. */
export function plotBuilt(state: Pick<GameState, 'buildings'>, plot: Plot): boolean {
  // Never a field: the middle of its box can lie on a plot in the corner of an L.
  return state.buildings.some((b) => !isDrawn(b.kind) && pointInObb([b.x, b.y], plot));
}

/** Whether every corner of `inner` lies in `outer`, give or take a hair. */
function boxWithin(inner: Obb, outer: Obb): boolean {
  const grown = { ...outer, w: outer.w + PL.plot.boxSlack, h: outer.h + PL.plot.boxSlack };
  return obbCorners(inner).every((c) => pointInObb(c, grown));
}

const isRock = (n: GameNode) => n.kind === 'stone' || n.kind === 'outcrop';

/** Whether a node stops buildings: stones and outcrops always, trees always, bushes unless they are bare. */
function blocks(n: GameNode): boolean {
  return isRock(n) || !isBareBush(n);
}

/** Does the box lie in the lake, a river or a creek (or touch it)? */
function inWater(state: GameState, o: Obb): boolean {
  const corners = obbCorners(o);
  const inLake = state.map.regions.some(
    (r) =>
      r.kind === 'pond' &&
      (corners.some((c) => pointInPolygon(c, r.points)) || obbPolylineDistance(o, [...r.points, r.points[0]]) < TOLERANCE),
  );
  return inLake || obbStreamDistance(state, o) < TOLERANCE;
}

/**
 * The nearest distance between the box and the water's edge of any river or creek (0 if they touch, never negative).
 * Only streams within about the reed beds' reach are searched: further out it returns Infinity, which is all the placement rules need.
 */
export function obbStreamDistance(state: GameState, o: Obb): number {
  const box = aabbOfObb(o);
  let best = Infinity;
  for (const s of state.map.streams ?? []) {
    const b = streamBox(s);
    const reach = b.half + Math.min(best, PL.reach.pond + 1);
    if (box.maxX < b.minX - reach || box.minX > b.maxX + reach || box.maxY < b.minY - reach || box.minY > b.maxY + reach) continue;
    for (let i = 0; i + 1 < s.points.length; i++) {
      const a = s.points[i];
      const c = s.points[i + 1];
      const half = Math.max(s.widths[i], s.widths[i + 1]) / 2;
      if (Math.max(a[0], c[0]) + half + best < box.minX || Math.min(a[0], c[0]) - half - best > box.maxX) continue;
      if (Math.max(a[1], c[1]) + half + best < box.minY || Math.min(a[1], c[1]) - half - best > box.maxY) continue;
      // A box whose middle lies in the water is in it, however narrow the water.
      const gap = obbPolylineDistance(o, [a, c]);
      if (gap === 0) {
        best = 0;
        continue;
      }
      // The water's edge is measured at the segment's point nearest the box, where the river is as wide as it is there.
      let nearest = a;
      let near = Infinity;
      for (const q of [a, c, ...obbCorners(o).map((k) => closestOnSegment(k, a, c))]) {
        const d = obbPointDistance(o, q);
        if (d < near) [near, nearest] = [d, q];
      }
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const t = len > 0 ? Math.hypot(nearest[0] - a[0], nearest[1] - a[1]) / len : 0;
      const here = (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t) / 2;
      best = Math.min(best, Math.max(0, gap - here));
    }
  }
  return best;
}

/** The nearest distance between the box and the water's edge, lake or stream (0 if they touch). */
function distanceToPond(state: GameState, o: Obb): number {
  let best = obbStreamDistance(state, o);
  for (const r of state.map.regions) {
    if (r.kind !== 'pond') continue;
    for (const c of obbCorners(o)) best = Math.min(best, Math.max(0, distanceToPolygon(c, r.points)));
    for (const v of r.points) best = Math.min(best, obbPointDistance(o, v));
  }
  return best;
}

/** Why a box may not stand here, whatever it is for: off the map, in the lake, or in the way of something. */
export function siteProblem(state: GameState, o: Obb, rule: PlacementRule | 'plot-site', walls?: [number, number]): string | null {
  const corners = obbCorners(o);
  const { width, height } = state.map;
  if (corners.some(([x, y]) => x < 0 || y < 0 || x > width || y > height)) return 'Must stay on the map';
  if (corners.some(([x, y]) => !isExplored(state, x, y))) return 'Unexplored ground: send someone to look first';
  if (rule !== 'overRiver' && inWater(state, o)) return 'Cannot build on the water';
  for (const b of state.buildings) {
    if (buildingHitsBox(b, o, PL.gap)) return rule === 'plot' ? 'This plot is already built on' : 'Needs free open land';
  }
  // A house goes inside its own plot, so plots only get in the way of everything else.
  if (rule !== 'plot') for (const p of state.plots) if (obbOverlap(o, p, PL.gap)) return 'A house plot is in the way';
  // A path may lead right up to a bridge.
  if (rule !== 'overRiver') for (const path of state.map.paths) {
    if (obbPolylineDistance(o, pathSamples(path)) < path.width / 2 + PL.pathClearance - TOLERANCE) return 'Too close to the path';
  }
  for (const p of state.places) if (obbCircleOverlap(o, [p.x, p.y], balance.places.radius)) return `The ${placeDef(p.kind)?.name.toLowerCase()} is in the way`;
  // An unknown village is under the fog, where nothing can be placed anyway.
  for (const n of state.neighbours) if (n.foundOn !== undefined && obbCircleOverlap(o, [n.x, n.y], n.radius)) return 'Another village lies there';
  const box = aabbOfObb(o);
  for (const n of state.nodes) {
    const r = PL.nodeRadius[n.kind];
    if (n.x < box.minX - r || n.x > box.maxX + r || n.y < box.minY - r || n.y > box.maxY + r) continue;
    // A quarry goes right down among the rocks it is to work.
    if (rule === 'onStone' && isRock(n)) continue;
    // A hut among the trees only needs a gap for its walls: the trees round them stay, for its woodcutters to take.
    if (walls && n.kind === 'tree') {
      if (obbCircleOverlap({ ...o, w: walls[0], h: walls[1] }, [n.x, n.y], balance.orders.collision.radius.tree)) return nodeInTheWay(n);
      continue;
    }
    if (blocks(n) && obbCircleOverlap(o, [n.x, n.y], r)) return nodeInTheWay(n);
  }
  return null;
}

/** Spacing of the points tried across a drawn field for fog. */
const FOG_STEP = 0.5;

/** Whether two outlines share ground, not just an edge. */
function sharesGround(a: Shape, b: Shape): boolean {
  const rest = cutShape(a, b);
  return !rest || shapeArea(a) - rest.reduce((t, r) => t + shapeArea(r), 0) > 0.01;
}

/**
 * `siteProblem` for a new piece of drawn ground, by its own outline. Others of its kind are not looked at: a piece is what
 * is left of the drawing once they are taken out of it. Drawn ground of another kind may border it, not lie under it.
 */
export function shapeSiteProblem(state: GameState, rings: Shape, kind: DrawnKind): string | null {
  const { width, height } = state.map;
  if (rings[0].some(([x, y]) => x < 0 || y < 0 || x > width || y > height)) return 'Must stay on the map';
  for (const [x, y] of shapeSamples(rings, FOG_STEP)) if (!isExplored(state, x, y)) return 'Unexplored ground: send someone to look first';
  if (shapeInWater(state, rings)) return 'Cannot build on the water';
  for (const b of state.buildings) {
    if (b.kind === kind) continue;
    if (isDrawn(b.kind) ? sharesGround(rings, ringsOf(b)) : boxHitsShape(buildingObb(b), rings, PL.gap)) return 'Needs free open land';
  }
  for (const p of state.plots) if (boxHitsShape(p, rings, PL.gap)) return 'A house plot is in the way';
  for (const path of state.map.paths) {
    const line = pathSamples(path);
    const room = path.width / 2 + PL.pathClearance - TOLERANCE;
    for (let i = 0; i + 1 < line.length; i++) if (segmentShapeDistance(line[i], line[i + 1], rings) < room) return 'Too close to the path';
  }
  for (const p of state.places) if (shapeDistance([p.x, p.y], rings) <= balance.places.radius) return `The ${placeDef(p.kind)?.name.toLowerCase()} is in the way`;
  for (const n of state.neighbours) if (n.foundOn !== undefined && shapeDistance([n.x, n.y], rings) <= n.radius) return 'Another village lies there';
  const box = aabbOfObb(boxRound(rings, 0));
  for (const n of state.nodes) {
    const r = PL.nodeRadius[n.kind];
    if (n.x < box.minX - r || n.x > box.maxX + r || n.y < box.minY - r || n.y > box.maxY + r) continue;
    if (blocks(n) && shapeDistance([n.x, n.y], rings) <= r) return nodeInTheWay(n);
  }
  return null;
}

function shapeInWater(state: GameState, rings: Shape): boolean {
  for (const r of state.map.regions) {
    if (r.kind !== 'pond') continue;
    if (rings.some((ring) => ring.some((c) => pointInPolygon(c, r.points)))) return true;
    if (r.points.some((a, i) => segmentShapeDistance(a, r.points[(i + 1) % r.points.length], rings) < TOLERANCE)) return true;
  }
  return (state.map.streams ?? []).some((st) =>
    st.points.some((a, i) => i + 1 < st.points.length && segmentShapeDistance(a, st.points[i + 1], rings) < Math.max(st.widths[i], st.widths[i + 1]) / 2),
  );
}

/** Why a new piece of reed bed is too far from any water, or null. */
export function reedWaterProblem(state: GameState, rings: Shape): string | null {
  const reach = PL.reach.pond;
  const lake = state.map.regions.some((r) => r.kind === 'pond' && r.points.some((a, i) => segmentShapeDistance(a, r.points[(i + 1) % r.points.length], rings) <= reach));
  const stream = (state.map.streams ?? []).some((st) =>
    st.points.some((a, i) => i + 1 < st.points.length && segmentShapeDistance(a, st.points[i + 1], rings) - Math.max(st.widths[i], st.widths[i + 1]) / 2 <= reach),
  );
  return lake || stream ? null : NOT_BY_WATER;
}

const nodeInTheWay = (n: GameNode): string =>
  n.kind === 'tree' ? 'A tree is in the way' : n.kind === 'bush' ? 'A bush is in the way' : n.kind === 'sheep' ? 'A sheep is in the way' : 'A stone is in the way';

/** Why nothing may stand on this ground, whatever it is, or null when it is free. */
export const groundProblem = (state: GameState, o: Obb): string | null => siteProblem(state, o, 'open');

/** Why nothing new can be put at a spot the water cuts off from the village's barn, or null: nobody could walk there to work. */
export function cutOffProblem(state: GameState, x: number, y: number): string | null {
  const hall = state.buildings.find((b) => b.kind === 'villageHall');
  return !hall || landJoins(state.map, crossingsOf(state.map), [hall.x, hall.y], [x, y]) ? null : 'No way across the water: build a bridge over it first';
}

/** Returns null if the building can stand at the pose, otherwise the reason it can't. */
export function placementProblem(state: GameState, kind: BuildingKind, pose: Pose): string | null {
  const locked = lockProblem(state, kind);
  if (locked) return locked;
  if (kind === 'bridge') return planBridge(state, pose.x, pose.y, pose.rot).problem;
  const spec = BUILDING_SPECS[kind];
  const o = poseObb(kind, pose);
  return siteProblem(state, o, spec.rule, spec.walls) ?? ruleProblem(state, kind, pose) ?? cutOffProblem(state, pose.x, pose.y);
}

const NOT_BY_WATER = 'Must be next to the pond, a river or a creek';

/** Why the pose breaks the kind's own siting rule (on clay, beside the water, at the front of a plot), or null. */
function ruleProblem(state: GameState, kind: BuildingKind, pose: Pose, o: Obb = poseObb(kind, pose)): string | null {
  const spec = BUILDING_SPECS[kind];
  switch (spec.rule) {
    case 'open':
    case 'onStone':
    case 'overRiver':
    case 'amongTrees':
      return null;
    case 'onClay': {
      const corners = obbCorners(o);
      const onClay = state.map.regions.some((r) => r.kind === 'clay' && corners.every((c) => pointInPolygon(c, r.points)));
      return onClay ? null : 'Must go on clay ground';
    }
    case 'nearPond':
      return distanceToPond(state, o) <= PL.reach.pond ? null : NOT_BY_WATER;
    case 'nearStreet':
      return state.map.paths.some((p) => obbPolylineDistance(o, pathSamples(p)) <= PL.reach.street) ? null : 'Must be next to the street';
    case 'plot': {
      const plot = state.plots.find((p) => boxWithin(o, p));
      if (!plot) return 'Must go at the front of a house plot';
      if (plotBuilt(state, plot)) return 'This plot is already built on';
      if (plotUnbuilt(plot)) return 'The plot has to be built first';
      const front = plotHousePose(plot, kind);
      const tol = PL.plot.poseTolerance;
      const turn = Math.abs(Math.atan2(Math.sin(pose.rot - front.rot), Math.cos(pose.rot - front.rot)));
      return Math.hypot(pose.x - front.x, pose.y - front.y) <= tol && turn <= tol ? null : 'Must go at the front of a house plot';
    }
  }
}

/** The angle of the path a building of the kind at (x, y) turned by `rot` stands near, if any is within street reach. */
function pathAngleNear(state: GameState, kind: BuildingKind, x: number, y: number, rot: number): number | undefined {
  if (!PL.alignToPath) return undefined;
  const o = poseObb(kind, { x, y, rot });
  let near: { dist: number; tangent: Pt } | undefined;
  for (const path of state.map.paths) {
    const dist = obbPolylineDistance(o, pathSamples(path));
    if (dist <= PL.reach.street && (!near || dist < near.dist)) near = { dist, tangent: nearestOnPolyline(pathSamples(path), [x, y]).tangent };
  }
  return near ? Math.atan2(near.tangent[1], near.tangent[0]) : undefined;
}

/**
 * Turns a pointer position into a pose. House plots take a house to their front and its rotation; near a path the building
 * turns relative to it, in `placement.rotationStep` steps from the path's angle; anywhere else the rotation rounds to `placement.rotationStep` degrees.
 */
export function snapPose(state: GameState, kind: BuildingKind, x: number, y: number, rot: number): Pose {
  const spec = BUILDING_SPECS[kind];
  if (spec.rule === 'plot') {
    let best: { pose: Pose; d: number } | undefined;
    for (const plot of state.plots) {
      if (plotBuilt(state, plot)) continue;
      const pose = plotHousePose(plot, kind);
      const d = Math.hypot(pose.x - x, pose.y - y);
      if (d <= PL.plot.snapReach && (!best || d < best.d)) best = { pose, d };
    }
    if (best) return best.pose;
  }
  const step = (PL.rotationStep * Math.PI) / 180;
  const along = pathAngleNear(state, kind, x, y, rot);
  // Aligned to the path, but the player's turn is kept (in whole steps from the path's angle), so each key press still turns it.
  if (along !== undefined) return { x, y, rot: along + Math.round((rot - along) / step) * step };
  return { x, y, rot: Math.round(rot / step) * step };
}

/**
 * The pose a click at (x, y) with rotation `rot` really gets: the pointer rounded to a thousandth, snapped, and the result
 * rounded again. The preview and `placeBuilding` both use it, so what is shown is what is decided.
 */
export function resolvePose(state: GameState, kind: BuildingKind, x: number, y: number, rot: number): Pose {
  const snapped = snapPose(state, kind, round3(x), round3(y), round3(rot));
  return { x: round3(snapped.x), y: round3(snapped.y), rot: round3(snapped.rot) };
}

/** The turns tried at each lattice point. */
const ROTATIONS = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4];

/** The part of the map where a building of the kind can possibly go, so the search skips the rest. */
function searchBounds(state: GameState, kind: BuildingKind): Aabb {
  const { width, height } = state.map;
  const whole = { minX: 0, minY: 0, maxX: width, maxY: height };
  const spec = BUILDING_SPECS[kind];
  const reach = Math.hypot(spec.size[0], spec.size[1]) / 2;
  const around = (points: readonly Pt[], margin: number): Aabb => ({
    minX: Math.min(...points.map((p) => p[0])) - margin,
    minY: Math.min(...points.map((p) => p[1])) - margin,
    maxX: Math.max(...points.map((p) => p[0])) + margin,
    maxY: Math.max(...points.map((p) => p[1])) + margin,
  });
  const regionPoints = (k: 'pond' | 'clay') => state.map.regions.filter((r) => r.kind === k).flatMap((r) => r.points);
  const waterPoints = () => [...regionPoints('pond'), ...(state.map.streams ?? []).flatMap((st) => st.points)];
  let points: Pt[];
  let margin: number;
  if (spec.rule === 'onClay') [points, margin] = [regionPoints('clay'), 0];
  else if (spec.rule === 'nearPond') [points, margin] = [waterPoints(), PL.reach.pond + reach + 1];
  else if (spec.rule === 'nearStreet') [points, margin] = [state.map.paths.flatMap((p) => pathSamples(p)), PL.reach.street + reach];
  else return whole;
  return points.length ? around(points, margin) : { minX: 1, minY: 1, maxX: 0, maxY: 0 };
}

/**
 * Candidate poses over the map, on a lattice and four turns; the same every time. A point looked at and passed over
 * gives null, so whoever counts the work (`searchSpots`) counts that too.
 */
function* candidatePoses(state: GameState, kind: BuildingKind, step: number = PL.lattice): Generator<Pose | null> {
  if (BUILDING_SPECS[kind].rule === 'plot') {
    for (const plot of state.plots) yield plotHousePose(plot, kind);
    return;
  }
  if (kind === 'bridge') {
    for (const river of state.map.streams ?? []) {
      if (river.kind !== 'river') continue;
      for (let i = 0; i < river.points.length; i += 2) yield isExplored(state, ...river.points[i]) ? { x: river.points[i][0], y: river.points[i][1], rot: 0 } : null;
    }
    return;
  }
  const near = searchBounds(state, kind);
  // Every corner must stand on ground that has been seen, so the middle lies among it too. Early on the rest of the map is fog.
  const seen = exploredBounds(state);
  const box: Aabb = { minX: Math.max(near.minX, seen.minX), minY: Math.max(near.minY, seen.minY), maxX: Math.min(near.maxX, seen.maxX), maxY: Math.min(near.maxY, seen.maxY) };
  const x0 = Math.max(step, Math.ceil(box.minX / step) * step);
  const y0 = Math.max(step, Math.ceil(box.minY / step) * step);
  for (const rot of ROTATIONS)
    for (let y = y0; y <= box.maxY && y < state.map.height; y += step)
      for (let x = x0; x <= box.maxX && x < state.map.width; x += step) yield { x, y, rot };
  // Near a path a click lines the building up with the path at whatever angle it runs, not just at the fixed turns.
  if (PL.alignToPath && state.map.paths.length > 0)
    for (let y = y0; y <= box.maxY && y < state.map.height; y += step)
      for (let x = x0; x <= box.maxX && x < state.map.width; x += step) {
        const along = pathAngleNear(state, kind, x, y, 0);
        yield along === undefined ? null : { x, y, rot: round3(along) };
      }
}

/** Optional observers of `hasSpot`'s work, so a test can see what was recomputed rather than answered from the memo. */
export interface SpotProbe {
  /** The memo key was worked out (one pass over the state's nodes). */
  onKey?: () => void;
  /** The map was scanned for poses for a kind (not answered from the memo). */
  onScan?: (kind: BuildingKind) => void;
}

const spotMemo = new WeakMap<GameState, { key: string; found: Map<BuildingKind, boolean> }>();

/**
 * What a state looks like to `hasSpot`: only what can change where a building may go (buildings, plots, paths, pads, the
 * blocking nodes, the unlocked kinds), never the day, the stores or the people.
 */
export function spotKey(state: GameState): string {
  // One pass: an order-sensitive rolling hash (FNV-1a style) over every node's id and blocking flag, so two different
  // sets with the same count and the same id sum still differ.
  let hash = 0x811c9d5c;
  for (const n of state.nodes) {
    hash = Math.imul(hash ^ (n.id * 2 + (blocks(n) ? 1 : 0)), 0x01000193);
    hash ^= hash >>> 15;
  }
  const paths = state.map.paths.map((p) => `${p.id}:${p.points.length}:${p.width}`).join(',') + `~${crossingsOf(state.map).length}`;
  return [state.nextId, state.buildings.length, turnKey(state.buildings), state.plots.length, state.plots.filter(plotUnbuilt).length, state.map.pads.length, state.progression.taken.length, state.nodes.length, hash >>> 0, paths].join('|');
}

/**
 * Whether the building could go anywhere on the map, for the build menu. Looks at a lattice of poses at four turns,
 * and remembers the answer until something that affects placement changes.
 */
export function hasSpot(state: GameState, kind: BuildingKind, probe?: SpotProbe): boolean {
  return hasSpots(state, [kind], probe)[kind] ?? false;
}

/** `hasSpot` for several kinds at once: the memo key, a pass over every node, is worked out once and shared. */
export function hasSpots(state: GameState, kinds: readonly BuildingKind[], probe?: SpotProbe): Partial<Record<BuildingKind, boolean>> {
  const search = searchSpots(state, kinds, probe);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

/** How many poses `searchSpots` tries between pauses: about a millisecond's work at most. */
const POSES_PER_PAUSE = 32;

/**
 * `hasSpots` in small steps. A kind that fits nowhere has the whole map tried for it, which can take the best part of a second,
 * so the build menu runs a few steps at a time between frames. A search that the state changes under still ends, with an
 * answer that may be out of date; it is remembered only for the state it began with.
 */
export function* searchSpots(state: GameState, kinds: readonly BuildingKind[], probe?: SpotProbe): Generator<void, Partial<Record<BuildingKind, boolean>>> {
  const key = spotKey(state);
  probe?.onKey?.();
  let memo = spotMemo.get(state);
  if (!memo || memo.key !== key) spotMemo.set(state, (memo = { key, found: new Map() }));
  const result: Partial<Record<BuildingKind, boolean>> = {};
  let tried = 0;
  const fits = function* (kind: BuildingKind, step: number): Generator<void, boolean> {
    for (const pose of candidatePoses(state, kind, step)) {
      if (pose && placementProblem(state, kind, pose) === null) return true;
      if (++tried % POSES_PER_PAUSE === 0) yield;
    }
    return false;
  };
  for (const kind of kinds) {
    if (lockProblem(state, kind)) {
      result[kind] = false;
      continue;
    }
    let found = memo.found.get(kind);
    if (found === undefined) {
      probe?.onScan?.(kind);
      found = yield* fits(kind, PL.lattice);
      // A narrow site (a clay patch) can fall between the coarse lattice's points: look finer.
      const rule = BUILDING_SPECS[kind].rule;
      if (!found && rule === 'onClay') found = yield* fits(kind, PL.fineLattice);
      memo.found.set(kind, found);
    }
    result[kind] = found;
  }
  return result;
}

export function canAfford(state: GameState, cost: Partial<Resources>): boolean {
  return RESOURCES.every((r) => state.resources[r] >= (cost[r] ?? 0));
}

/** Picked-clean bushes under a box are cleared away (one would otherwise fruit again inside the walls). */
export function clearBareBushes(state: GameState, ground: Parameters<typeof buildingHitsCircle>[0]): GameNode[] {
  const cleared: GameNode[] = [];
  state.nodes = state.nodes.filter((n) => {
    const gone = isBareBush(n) && buildingHitsCircle(ground, [n.x, n.y], PL.nodeRadius[n.kind]);
    if (gone) cleared.push(n);
    return !gone;
  });
  return cleared;
}

/** Whether a building, a plot or a path now covers a node's spot, so it cannot be put back there. */
function occupied(state: GameState, n: GameNode): boolean {
  const r = PL.nodeRadius[n.kind];
  const at: Pt = [n.x, n.y];
  return (
    state.buildings.some((b) => buildingHitsCircle(b, at, r)) ||
    state.plots.some((p) => obbCircleOverlap(p, at, r)) ||
    state.map.paths.some((p) => nearestOnPolyline(pathSamples(p), at).dist < p.width / 2 + r)
  );
}

/** The bushes a site cleared grow where they stood, once it is called off and nothing else has taken their spot. */
export function restoreCleared(state: GameState, b: Building): void {
  if (b.cleared) state.nodes.push(...b.cleared.filter((n) => !occupied(state, n)));
}

/** Levels the ground under a building: a pad at the mean height of its corners, or at the level of a pad it touches. */
function addPad(state: GameState, b: Building): void {
  const o = buildingObb(b);
  const touching = state.map.pads.find((p) => obbOverlap(o, p, PL.pad.join));
  const heights = obbCorners(o).map(([cx, cy]) => terrainHeight(state.map, cx, cy));
  const level = touching ? touching.level : round3(heights.reduce((t, v) => t + v, 0) / heights.length);
  state.map.pads.push({ ...o, level, blend: PL.pad.blend, ownerId: b.id });
}

/** Turns a building's levelled ground with it, taking the height of a neighbour's pad it now touches (as `addPad` does). */
function turnPad(state: GameState, b: Building): void {
  const own = state.map.pads.find((p) => p.ownerId === b.id);
  if (!own) return;
  own.rot = b.rot;
  const touching = state.map.pads.find((p) => p !== own && obbOverlap(buildingObb(b), p, PL.pad.join));
  if (touching) own.level = touching.level;
}

/** How wide the plot under a house is, if it stands on one. */
export function plotWidthAt(state: Pick<GameState, 'plots'>, at: Pick<Pose, 'x' | 'y'>): number | undefined {
  return state.plots.find((p) => pointInObb([at.x, at.y], p))?.w;
}

export function addBuilding(
  state: GameState,
  kind: BuildingKind,
  pose: Pose,
  opts: { done?: boolean; familyId?: number; house?: HouseOptions; paid?: Partial<Resources>; /** For a bridge, which is as big as its river asks for: its size and the work it takes. */ size?: [number, number]; points?: number } = {},
): Building {
  const spec = BUILDING_SPECS[kind];
  const house = kind === 'house' ? { ...(opts.house ?? DEFAULT_HOUSE) } : undefined;
  const required = opts.points ?? buildPointsFor(kind, house);
  const size = opts.size ?? spec.size;
  const b: Building = {
    id: state.nextId++,
    kind,
    x: pose.x,
    y: pose.y,
    rot: pose.rot,
    w: size[0],
    h: size[1],
    required,
    progress: opts.done ? required : 0,
    done: !!opts.done,
    familyId: opts.familyId,
    house,
  };
  if (opts.paid) b.paid = opts.paid;
  if (kind === 'house') b.plotWidth = plotWidthAt(state, b);
  state.buildings.push(b);
  const cleared = clearBareBushes(state, buildingObb(b));
  // A site that is called off puts them back; a finished building keeps the ground it cleared.
  if (!b.done && cleared.length) b.cleared = cleared;
  if (!spec.decoration && kind !== 'bridge') addPad(state, b);
  return b;
}

/** Player places a building: snaps and checks the spot and the materials, then starts a construction site. */
export function placeBuilding(
  state: GameState,
  kind: BuildingKind,
  x: number,
  y: number,
  rot: number,
  house?: HouseOptions,
): string | null {
  const locked = lockProblem(state, kind);
  if (locked) return locked;
  if (kind === 'bridge') return placeBridge(state, x, y, rot);
  const pose = resolvePose(state, kind, x, y, rot);
  const problem = placementProblem(state, kind, pose);
  if (problem) return problem;
  // A Saxon village lays only shingle roofs, so that is what the house costs and is built with.
  if (kind === 'house' && state.identity === 'saxon') house = { ...(house ?? DEFAULT_HOUSE), roof: 'shingle' };
  const cost = effectiveBuildingCost(state, kind, house);
  if (!canAfford(state, cost)) return 'Not enough materials';
  for (const r of RESOURCES) state.resources[r] -= cost[r] ?? 0;
  const b = addBuilding(state, kind, pose, { house, paid: cost });
  endOrdersInside(state, b);
  return null;
}

const redraw = (kind: DrawnKind) => `Redraw the ${DRAWN_NAMES[kind]} instead`;

/** What moving a building costs: a share of what was paid for it, or of its plain price if it came with the village. */
export function moveCost(state: GameState, b: Building): Partial<Resources> {
  const spec = BUILDING_SPECS[b.kind];
  if (spec.movable) return {};
  const paid = b.paid ?? effectiveBuildingCost(state, b.kind, b.house);
  const fee: Partial<Resources> = {};
  for (const r of RESOURCES) if (paid[r]) fee[r] = Math.ceil(paid[r]! * PL.move.costShare);
  return fee;
}

/** Why a standing building cannot be set down at the pose, or null. Its own spot never blocks it. */
export function moveProblem(state: GameState, buildingId: number, pose: Pose): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return 'No such building';
  if (!b.done || BUILDING_SPECS[b.kind].founding) return 'That cannot be moved';
  if (isDrawn(b.kind)) return redraw(b.kind);
  if (b.kind === 'bridge') return 'A bridge cannot be moved: remove it and build another';
  if (!BUILDING_SPECS[b.kind].movable) {
    if (b.upgrade || (b.tower && b.tower.builtOn === undefined)) return 'Wait until the work on it is done';
    if (b.x === pose.x && b.y === pose.y && b.rot === pose.rot) return 'It already stands there';
  }
  // Not the unlock check: the building already stands.
  const others = { ...state, buildings: state.buildings.filter((x) => x !== b) };
  const box = standingObb(b, pose);
  const problem = siteProblem(others, box, BUILDING_SPECS[b.kind].rule, BUILDING_SPECS[b.kind].walls) ?? ruleProblem(others, b.kind, pose, box) ?? cutOffProblem(state, pose.x, pose.y);
  if (problem) return problem;
  return canAfford(state, moveCost(state, b)) ? null : 'Not enough materials';
}

/**
 * Moves a building. A movable thing (the sign) is simply set down elsewhere. Anything else is taken down by the builders
 * and then raised again at the new spot, for a share of its price; until it stands again it does nothing.
 */
export function moveBuilding(state: GameState, buildingId: number, x: number, y: number, rot: number): string | null {
  const b = state.buildings.find((o) => o.id === buildingId);
  if (!b) return 'No such building';
  const pose = resolvePose(state, b.kind, x, y, rot);
  const problem = moveProblem(state, buildingId, pose);
  if (problem) return problem;
  // A new id, at the end of the list: the caches of walking routes and free room, and the view, all see a change.
  if (BUILDING_SPECS[b.kind].movable) {
    const moved = { ...b, ...pose, id: state.nextId++ };
    state.buildings = [...state.buildings.filter((o) => o !== b), moved];
    clearBareBushes(state, buildingObb(moved));
    endOrdersInside(state, moved);
    return null;
  }
  const fee = moveCost(state, b);
  for (const r of RESOURCES) state.resources[r] -= fee[r] ?? 0;
  const points = buildPointsFor(b.kind, b.house);
  // The old one is first in the builders' queue of the two. It keeps no family or tower: those go with the new one.
  const old: Building = {
    id: state.nextId++,
    kind: b.kind,
    x: b.x,
    y: b.y,
    rot: b.rot,
    w: b.w,
    h: b.h,
    house: b.house,
    plotWidth: b.plotWidth,
    progress: 0,
    required: points * PL.move.takeDownShare,
    done: false,
  };
  const moved: Building = {
    ...b,
    ...pose,
    id: state.nextId++,
    progress: 0,
    required: points * PL.move.rebuildShare,
    done: false,
    plotWidth: b.kind === 'house' ? plotWidthAt(state, pose) : undefined,
    moveFrom: { id: old.id, x: b.x, y: b.y, rot: b.rot, fee },
  };
  old.takeDown = moved.id;
  keepWear(moved, b);
  delete moved.crew;
  for (const p of state.map.pads) if (p.ownerId === b.id) p.ownerId = old.id;
  state.buildings = [...state.buildings.filter((o) => o !== b), old, moved];
  const cleared = clearBareBushes(state, buildingObb(moved));
  if (cleared.length) moved.cleared = cleared;
  if (!BUILDING_SPECS[b.kind].decoration) addPad(state, moved);
  endOrdersInside(state, moved);
  return null;
}

/** Puts the old building back as it was, while it is not yet down, and gives back what the move cost. */
function callOffMove(state: GameState, moved: Building): string | null {
  const from = moved.moveFrom!;
  const old = state.buildings.find((o) => o.id === from.id);
  if (!old) return 'The old one is already down: it has to be built here';
  for (const r of RESOURCES) state.resources[r] += from.fee[r] ?? 0;
  for (const v of state.villagers) if (v.task?.type === 'build' && (v.task.buildingId === old.id || v.task.buildingId === moved.id)) endTask(state, v);
  const points = buildPointsFor(moved.kind, moved.house);
  const back: Building = { ...moved, id: state.nextId++, x: from.x, y: from.y, rot: from.rot, plotWidth: old.plotWidth, progress: points, required: points, done: true };
  keepWear(back, moved);
  delete back.moveFrom;
  delete back.cleared;
  delete back.crew;
  state.buildings = [...state.buildings.filter((o) => o !== old && o !== moved), back];
  state.map.pads = state.map.pads.filter((p) => p.ownerId !== moved.id);
  for (const p of state.map.pads) if (p.ownerId === old.id) p.ownerId = back.id;
  if (moved.cleared) state.nodes.push(...moved.cleared.filter((n) => !occupied(state, n)));
  endOrdersInside(state, back);
  return null;
}

/** The state without whatever is already in a box's way, one thing at a time, so that only new obstacles are found. */
function withoutBlockers(state: GameState, box: Obb): GameState {
  const free = <T>(list: T[], alone: (item: T) => Partial<GameState>) =>
    list.filter((item) => siteProblem({ ...state, buildings: [], plots: [], places: [], neighbours: [], nodes: [], map: { ...state.map, paths: [] }, ...alone(item) }, box, 'open') === null);
  return {
    ...state,
    buildings: free(state.buildings, (b) => ({ buildings: [b] })),
    plots: free(state.plots, (p) => ({ plots: [p] })),
    places: free(state.places, (p) => ({ places: [p] })),
    neighbours: free(state.neighbours, (n) => ({ neighbours: [n] })),
    nodes: free(state.nodes, (n) => ({ nodes: [n] })),
    map: { ...state.map, paths: free(state.map.paths, (p) => ({ map: { ...state.map, paths: [p] } })) },
  };
}

/**
 * Turns a finished building where it stands by whole placement steps (positive is clockwise on the map), for free. A house
 * cannot be turned: it runs back into its plot, with its gate and fence on the street.
 */
export function rotateBuilding(state: GameState, buildingId: number, steps: number): string | null {
  const b = state.buildings.find((o) => o.id === buildingId);
  if (!b) return 'No such building';
  if (!b.done) return 'Only a finished building can be turned';
  if (b.kind === 'house') return 'A house faces the street, so it cannot be turned';
  if (isDrawn(b.kind)) return redraw(b.kind);
  if (b.kind === 'bridge') return 'A bridge lies across its river, so it cannot be turned';
  // Kept finer than a pointer pose, so a full circle of presses comes back to the start.
  const rot = Math.round(((b.rot + (steps * PL.rotationStep * Math.PI) / 180) % (2 * Math.PI)) * 1e6) / 1e6;
  const pose = { x: b.x, y: b.y, rot };
  const others = { ...state, buildings: state.buildings.filter((o) => o !== b) };
  // Not the unlock check: the building already stands. Only what the turn newly breaks counts, so something that crept up
  // on it, or a hut whose forest has since been felled, does not pin it for ever.
  const clear = withoutBlockers(others, buildingObb(b));
  const newly = (check: (at: Pose) => string | null) => {
    const after = check(pose);
    return after === check(b) ? null : after;
  };
  const problem = newly((at) => siteProblem(clear, standingObb(b, at), BUILDING_SPECS[b.kind].rule, BUILDING_SPECS[b.kind].walls)) ?? newly((at) => ruleProblem(others, b.kind, at, standingObb(b, at)));
  if (problem) return problem;
  b.rot = rot;
  turnPad(state, b);
  clearBareBushes(state, buildingObb(b));
  endOrdersInside(state, b, 'the turned building');
  return null;
}

/** Calls off a construction site that has not been finished: the materials come back and the ground is left as it was. */
export function cancelSite(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return 'No such building site';
  if (b.done) return 'That building is already finished';
  const moving = b.takeDown === undefined ? b : state.buildings.find((o) => o.id === b.takeDown);
  if (moving?.moveFrom) return callOffMove(state, moving);
  const cost = b.paid ?? effectiveBuildingCost(state, b.kind, b.house);
  for (const r of RESOURCES) state.resources[r] += Math.floor((cost[r] ?? 0) * PL.cancelRefund);
  for (const v of state.villagers) if (v.task?.type === 'build' && v.task.buildingId === b.id) endTask(state, v);
  state.buildings = state.buildings.filter((x) => x !== b);
  restoreCleared(state, b);
  state.map.pads = state.map.pads.filter((p) => p.ownerId !== b.id);
  return null;
}

/** Takes a finished decoration back: the cost comes back by the same share as for a called-off site (`placement.cancelRefund`) and the spot is free again. */
export function removeDecoration(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return 'No such building';
  if (!BUILDING_SPECS[b.kind].decoration) return 'That is not a decoration';
  if (!b.done) return cancelSite(state, buildingId);
  const cost = b.paid ?? effectiveBuildingCost(state, b.kind, b.house);
  for (const r of RESOURCES) state.resources[r] += Math.floor((cost[r] ?? 0) * PL.cancelRefund);
  state.buildings = state.buildings.filter((x) => x !== b);
  state.map.pads = state.map.pads.filter((p) => p.ownerId !== b.id);
  // Deeds count what stands, so building and removing cannot do one. A node already taken stays taken.
  if (state.built[b.kind]) state.built[b.kind]! -= 1;
  return null;
}

/**
 * The plots (or other boxes, `size` wide and deep, `setback` further from the path) that could stand square to a path at `point` (path tangent `tangent`) on one side (+1 or -1), with their
 * fronts just clear of the path, the first at the closest and each next a hair further out. Where the path curves toward
 * the plot its corners come closer than its middle, so the caller takes the first candidate that is clear.
 */
export function* plotCandidates(point: Pt, tangent: Pt, side: 1 | -1, pathWidth: number, size: [number, number] = [PL.plot.width, balance.map.plotDepth], setback = 0): Generator<Obb> {
  const [tx, ty] = tangent;
  const depth: Pt = [-ty * side, tx * side];
  const rot = round3(Math.atan2(-depth[0], depth[1]));
  const [w, h] = size;
  for (let k = 0; k < PL.plot.candidateCount; k++) {
    const front = pathWidth / 2 + PL.pathClearance + PL.plot.candidateStart + setback + k * PL.plot.candidateStep;
    yield {
      x: round3(point[0] + depth[0] * (front + h / 2)),
      y: round3(point[1] + depth[1] * (front + h / 2)),
      rot,
      w,
      h,
    };
  }
}

/** Why a plot box cannot go beside the path, or null if it can. Changes nothing. */
function plotProblem(state: GameState, box: Obb, pathId: number): string | null {
  const path = state.map.paths.find((p) => p.id === pathId);
  if (!path || obbPolylineDistance(box, pathSamples(path)) > path.width / 2 + PL.pathClearance + PL.plot.frontReach) return 'Plots must stand beside a path';
  return siteProblem(state, box, 'plot-site') ?? cutOffProblem(state, box.x, box.y);
}

/** Puts a plot down, if its box is clear. Bare bushes under it are cleared. */
export function addPlot(state: GameState, box: Obb, pathId: number): string | null {
  const problem = plotProblem(state, box, pathId);
  if (problem) return problem;
  state.plots.push({ id: state.nextId++, ...box, pathId });
  clearBareBushes(state, box);
  clearWalks(state, box, 'the new plot');
  return null;
}

/**
 * The plot a click at (x, y) would mark, or why it would be refused. A click within `placement.plot.frontReach` of a path
 * snaps to its nearest point; the plot stands square to the path there, on the side that was clicked, with its front just
 * clear of the path. Changes nothing, so the view can show it as a preview.
 */
export function planPlot(state: GameState, x: number, y: number): { box: Obb; pathId: number } | { problem: string } {
  let best: { path: Path; near: NearestOnPolyline } | undefined;
  for (const path of state.map.paths) {
    const near = nearestOnPolyline(pathSamples(path), [x, y]);
    if (near.dist <= PL.plot.frontReach + TOLERANCE && (!best || near.dist < best.near.dist)) best = { path, near };
  }
  if (!best) return { problem: 'Plots must start beside a path' };
  const { path, near } = best;
  const side = (x - near.point[0]) * -near.tangent[1] + (y - near.point[1]) * near.tangent[0] >= 0 ? 1 : -1;
  let problem: string | null = 'Plots need free open land beside a path';
  for (const box of plotCandidates(near.point, near.tangent, side, path.width)) {
    problem = plotProblem(state, box, path.id);
    if (problem === null) return { box, pathId: path.id };
    if (problem !== 'Too close to the path') break;
  }
  return { problem: problem === 'Too close to the path' ? 'Plots need free open land' : problem };
}

/** Marks a house plot beside a path; see `planPlot` for where it goes. */
export function markPlot(state: GameState, x: number, y: number): string | null {
  const plan = planPlot(state, x, y);
  return 'problem' in plan ? plan.problem : addPlot(state, plan.box, plan.pathId);
}

/** Player marks a plot: the wood is paid now and a villager has to build it before a house can stand on it. */
export function startPlot(state: GameState, x: number, y: number): string | null {
  const plan = planPlot(state, x, y);
  if ('problem' in plan) return plan.problem;
  const cost: Partial<Resources> = PL.plot.cost;
  if (!canAfford(state, cost)) return 'Not enough materials';
  const refusal = addPlot(state, plan.box, plan.pathId);
  if (refusal) return refusal;
  for (const r of RESOURCES) state.resources[r] -= cost[r] ?? 0;
  Object.assign(state.plots[state.plots.length - 1], { required: PL.plot.buildPoints, progress: 0, paid: { ...cost } });
  return null;
}

/** Takes an empty house plot away; one not built yet gives its wood back. */
export function removePlot(state: GameState, plotId: number): string | null {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) return 'No such plot';
  if (plotBuilt(state, plot)) return 'A house stands on this plot';
  for (const r of RESOURCES) state.resources[r] += Math.floor((plot.paid?.[r] ?? 0) * PL.cancelRefund);
  for (const v of state.villagers) if (v.task?.type === 'build' && v.task.buildingId === plot.id) endTask(state, v);
  state.plots = state.plots.filter((p) => p !== plot);
  return null;
}

export type Stage = 'foundation' | 'walls' | 'roof' | 'whitewash' | 'done';

export function constructionStage(b: Building): Stage {
  if (b.done) return 'done';
  const f = b.progress / b.required;
  if (f < 0.25) return 'foundation';
  if (f < 0.5) return 'walls';
  if (f < 0.75) return 'roof';
  return 'whitewash';
}

/** Builders' daily work goes to the oldest unfinished site first, spilling over to the next. */
export function applyBuilderWork(state: GameState, points: number, hands: readonly Villager[] = []): void {
  for (const site of openSites(state)) {
    if (points <= 0) break;
    const speed = isBuilding(site) ? buildSpeedFor(state, site.kind) : 1;
    const spent = Math.min(points, (site.required - site.progress) / speed);
    if (isBuilding(site)) creditWork(state, site, hands, spent * speed);
    site.progress += spent * speed;
    points -= spent;
    if (site.progress >= site.required - 1e-9) markBuilt(state, site);
  }
  // House upgrades come after the sites, so a new house is never kept waiting for a gate.
  if (points <= 0) return;
  const growing = state.buildings.filter((b) => b.upgrade).map((b) => ({ b, was: solidBox(b) }));
  applyUpgradeWork(state, points);
  // A house made large, or set back for a porch under thatch, reaches further back: whoever was sent to, or left waiting on, that ground moves off it.
  for (const { b, was } of growing) if (!b.upgrade && (solidBox(b).h > was.h || solidBox(b).w > was.w)) endOrdersInside(state, b);
}

/** How many workers a job can take, from finished buildings (Infinity if unlimited). */
export function jobCapacity(state: GameState, job: string): number {
  if (job === 'fisher') return balance.fishersPerPond;
  const plot = plotOfJob(job);
  if (plot) return plotPlaces(state, plot); // by their size, not their number
  let limited = false;
  let cap = 0;
  for (const kind of Object.keys(BUILDING_SPECS) as BuildingKind[]) {
    const slots = BUILDING_SPECS[kind].jobs?.[job as keyof NonNullable<BuildingSpec['jobs']>];
    if (slots === undefined) continue;
    limited = true;
    cap += slots * state.buildings.filter((b) => b.kind === kind && b.done).length;
  }
  return limited ? cap : Infinity;
}

export function storageCap(state: GameState): number {
  // A storehouse being moved still holds its goods: they are not thrown away for the days it takes.
  const extra = state.buildings
    .filter((b) => b.done || b.moveFrom)
    .reduce((sum, b) => sum + (BUILDING_SPECS[b.kind].storage ?? 0), 0);
  const hall = state.buildings.some((b) => b.kind === 'villageHall' && b.done) ? hallStage(state).storage : 0;
  return balance.storage.base + extra + hall;
}
