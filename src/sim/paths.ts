import balance from './balance.json';
import { nearestOnPolyline, polylineLength, rdp, samplePath, type Pt } from './spline';
import { closestOnSegment, obbPointDistance, pointInObb } from './geom';
import { NEIGHBOURS, type GameMap, type Path } from './map';
import { isStump } from './nodes';
import type { GameState } from './state';
import { distanceToRegion } from './world';

const P = balance.paths;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** The smooth polyline of a path, derived from its control points and cached; never saved. */
const sampled = new WeakMap<Path, Pt[]>();

export function pathSamples(path: Path): Pt[] {
  let s = sampled.get(path);
  if (!s) {
    s = samplePath(path.points, P.sampleStep);
    sampled.set(path, s);
  }
  return s;
}

/** Why a path may not pass through (x, y), or null if it may. Stumps never block; they are cleared by `drawPath`. */
export function blockAt(state: GameState, x: number, y: number): string | null {
  const half = P.width / 2;
  const { width, height } = state.map;
  if (x < 0 || y < 0 || x > width || y > height) return 'Paths must stay on the map';
  if (distanceToRegion(state.map, 'pond', x, y) < half) return 'Paths cannot go into the pond';
  for (const b of state.buildings) if (obbPointDistance(b, [x, y]) < half) return 'A building is in the way';
  for (const plot of state.plots) if (obbPointDistance(plot, [x, y]) < half) return 'A house plot is in the way';
  for (const n of state.nodes) {
    if (n.kind !== 'stone' && n.kind !== 'outcrop' && !(n.kind === 'tree' && !isStump(n))) continue;
    if (Math.hypot(n.x - x, n.y - y) < half + P.nodeRadius) return n.kind === 'tree' ? 'A tree is in the way' : 'A stone is in the way';
  }
  return null;
}

/** The first sample of a polyline a path cannot cross, with the reason; null if the whole line is clear. */
export function firstBlockedSample(state: GameState, samples: readonly Pt[]): { index: number; reason: string } | null {
  for (let i = 0; i < samples.length; i++) {
    const reason = blockAt(state, samples[i][0], samples[i][1]);
    if (reason) return { index: i, reason };
  }
  return null;
}

/** Tree stumps lying on a path are cleared away. */
function clearStumps(state: GameState, samples: readonly Pt[]): void {
  const reach = P.width / 2 + P.nodeRadius;
  const onPath = (x: number, y: number) =>
    samples.some((p, i) => {
      const q = closestOnSegment([x, y], samples[Math.max(0, i - 1)], p);
      return Math.hypot(q[0] - x, q[1] - y) < reach;
    });
  state.nodes = state.nodes.filter((n) => !(n.kind === 'tree' && isStump(n) && onPath(n.x, n.y)));
}

interface Snap {
  point: Pt;
  index: number;
  /** Set when the point is exactly an endpoint of that path. */
  endpoint?: 'start' | 'end';
}

/** The nearest point on any path within the snap radius of `p`, if there is one. */
function snapTo(paths: readonly Path[], p: Pt): Snap | null {
  let best: (Snap & { dist: number }) | null = null;
  paths.forEach((path, index) => {
    const line = pathSamples(path);
    const n = nearestOnPolyline(line, p);
    if (n.dist > P.snapRadius || (best && n.dist >= best.dist)) return;
    const length = polylineLength(line);
    const endpoint = n.t < 1e-6 ? 'start' : n.t > length - 1e-6 ? 'end' : undefined;
    best = { point: endpoint === 'start' ? path.points[0] : endpoint === 'end' ? path.points[path.points.length - 1] : [round3(n.point[0]), round3(n.point[1])], index, endpoint, dist: n.dist };
  });
  return best;
}

/** Joins a new path onto the path whose endpoint it ends at. Returns whether it did. */
function extend(state: GameState, control: Pt[], at: 'first' | 'last', snap: Snap | null, other: Snap | null): boolean {
  if (!snap?.endpoint || snap.index === other?.index) return false;
  const target = state.map.paths[snap.index];
  if (target.points.length + control.length - 1 > P.maxPoints) return false;
  // Orient the new path so that it begins at the joint, then glue it on at the matching end of the target.
  const fromJoint = at === 'first' ? control : [...control].reverse();
  const away = fromJoint.slice(1);
  const points = snap.endpoint === 'end' ? [...target.points, ...away] : [...away.reverse(), ...target.points];
  state.map.paths[snap.index] = { ...target, points };
  return true;
}

/**
 * Draws a path through control points (world units), free and instant. Refuses with a reason when the curve
 * would leave the map; see the freemap plan, section 2.4.
 */
export function drawPath(state: GameState, points: readonly Pt[]): string | null {
  if (points.length < 2) return 'A path needs at least two points';
  if (points.length > P.maxPoints) return 'That path has too many points';
  const control: Pt[] = points.map(([x, y]) => [round3(x), round3(y)]);
  // An end that comes close to another path snaps onto it.
  const first = snapTo(state.map.paths, control[0]);
  const last = snapTo(state.map.paths, control[control.length - 1]);
  if (first) control[0] = first.point;
  if (last) control[control.length - 1] = last.point;
  const samples = samplePath(control, P.sampleStep);
  if (polylineLength(samples) < P.minLength) return 'That path is too short';
  const blocked = firstBlockedSample(state, samples);
  if (blocked) return blocked.reason;
  clearStumps(state, samples);
  if (extend(state, control, 'first', first, last) || extend(state, control, 'last', last, first)) {
    refreshStreetTiles(state);
    return null;
  }
  state.map.paths.push({ id: state.nextId++, points: control, width: P.width });
  refreshStreetTiles(state);
  return null;
}

/** Distance from a point to the nearest path's centre line (Infinity if there is none). */
export function distanceToPaths(state: Pick<GameState, 'map'>, x: number, y: number): number {
  let best = Infinity;
  for (const path of state.map.paths) best = Math.min(best, nearestOnPolyline(pathSamples(path), [x, y]).dist);
  return best;
}

/** The tiles (as `y * width + x`) whose centres lie within `reach` of a polyline. */
export function tilesNearPolyline(line: readonly Pt[], reach: number, width: number, height: number, into = new Set<number>()): Set<number> {
  for (let i = 0; i < Math.max(1, line.length - 1); i++) {
    const a = line[i];
    const b = line[Math.min(i + 1, line.length - 1)];
    if (!a) break;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - reach));
    const x1 = Math.min(width - 1, Math.floor(Math.max(a[0], b[0]) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - reach));
    const y1 = Math.min(height - 1, Math.floor(Math.max(a[1], b[1]) + reach));
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        const c: Pt = [tx + 0.5, ty + 0.5];
        const q = closestOnSegment(c, a, b);
        if (Math.hypot(q[0] - c[0], q[1] - c[1]) <= reach) into.add(ty * width + tx);
      }
  }
  return into;
}

/** The street tiles the given paths make: those whose centres lie within half a path's width. */
function streetTiles(map: Pick<GameMap, 'paths' | 'width' | 'height'>, skip?: number): Set<number> {
  const out = new Set<number>();
  for (const path of map.paths) if (path.id !== skip) tilesNearPolyline(pathSamples(path), path.width / 2, map.width, map.height, out);
  return out;
}

/** Tiles whose centres lie inside an oriented box, as indices into the map's tiles. */
function tilesInBox(map: Pick<GameMap, 'width' | 'height'>, o: { x: number; y: number; rot: number; w: number; h: number }): number[] {
  const reach = Math.hypot(o.w, o.h) / 2;
  const out: number[] = [];
  for (let ty = Math.max(0, Math.floor(o.y - reach)); ty <= Math.min(map.height - 1, Math.floor(o.y + reach)); ty++)
    for (let tx = Math.max(0, Math.floor(o.x - reach)); tx <= Math.min(map.width - 1, Math.floor(o.x + reach)); tx++)
      if (pointInObb([tx + 0.5, ty + 0.5], o)) out.push(ty * map.width + tx);
  return out;
}

/**
 * The tiles are still what the ground and the scenery read: a tile carries the id of the plot and of the building whose box
 * holds its centre, and is a street tile when a path covers its centre and nothing else stands there.
 * Run after every change to the paths, plots or buildings.
 */
export function refreshStreetTiles(state: Pick<GameState, 'map' | 'plots' | 'buildings'>): void {
  const { tiles } = state.map;
  for (const t of tiles) {
    delete t.plotId;
    delete t.buildingId;
  }
  for (const p of state.plots) for (const i of tilesInBox(state.map, p)) tiles[i].plotId = p.id;
  for (const b of state.buildings) for (const i of tilesInBox(state.map, b)) tiles[i].buildingId = b.id;
  const covered = streetTiles(state.map);
  tiles.forEach((t, i) => {
    if (covered.has(i) && t.plotId === undefined && t.buildingId === undefined) t.street = true;
    else delete t.street;
  });
}

/** Whether every house plot still has a path (other than the skipped one) within reach of its front. */
function plotsServed(state: Pick<GameState, 'map' | 'plots'>, skip: number): boolean {
  const others = state.map.paths.filter((p) => p.id !== skip);
  return state.plots.every((plot) => {
    const dirX = -Math.sin(plot.rot);
    const dirY = Math.cos(plot.rot);
    const front: Pt = [plot.x - (dirX * plot.h) / 2, plot.y - (dirY * plot.h) / 2];
    return others.some((p) => nearestOnPolyline(pathSamples(p), front).dist <= p.width / 2 + balance.placement.pathClearance + balance.placement.plot.frontReach);
  });
}

/** Takes a path away, unless a house plot needs it to reach a street. */
export function removePath(state: GameState, pathId: number): string | null {
  if (!state.map.paths.some((p) => p.id === pathId)) return 'No such path';
  if (!plotsServed(state, pathId)) return 'A house plot depends on this path';
  state.map.paths = state.map.paths.filter((p) => p.id !== pathId);
  refreshStreetTiles(state);
  return null;
}

/** The point at arc length `t` along a polyline (clamped to its ends). */
export function pointAtLength(line: readonly Pt[], t: number): Pt {
  if (line.length === 0) return [0, 0];
  let rest = Math.max(0, t);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (rest <= len && len > 0) return [a[0] + ((b[0] - a[0]) * rest) / len, a[1] + ((b[1] - a[1]) * rest) / len];
    rest -= len;
  }
  return [line[line.length - 1][0], line[line.length - 1][1]];
}

/** Half the length of the stub a lone street tile becomes. */
const STUB = 0.3;
/** How far the simplified chain of an old street may stray from the tile centres it replaces. */
const MIGRATE_EPSILON = 0.1;

/**
 * Old street tiles as paths: the graph of 4-connected tiles is split into chains at junctions and ends, each chain runs
 * through the tile centres and is simplified (rdp), and a lone tile becomes a short stub. Every tile centre ends up within
 * half a path's width of a path.
 */
export function pathsFromStreetTiles(tiles: readonly { street?: boolean }[], width: number, nextId: () => number): Path[] {
  const street = new Set<number>();
  tiles.forEach((t, i) => t.street && street.add(i));
  const neighbours = (i: number) =>
    NEIGHBOURS.map(([dx, dy]) => [(i % width) + dx, Math.floor(i / width) + dy] as const)
      .filter(([x, y]) => x >= 0 && y >= 0 && x < width && street.has(y * width + x))
      .map(([x, y]) => y * width + x);
  const degree = new Map([...street].map((i) => [i, neighbours(i).length]));
  const edge = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const used = new Set<string>();
  const chains: number[][] = [];

  const walk = (start: number, first: number): number[] => {
    const chain = [start, first];
    used.add(edge(start, first));
    let prev = start;
    let cur = first;
    while (degree.get(cur) === 2 && cur !== start) {
      const next = neighbours(cur).find((n) => n !== prev && !used.has(edge(cur, n)));
      if (next === undefined) break;
      used.add(edge(cur, next));
      chain.push(next);
      prev = cur;
      cur = next;
    }
    return chain;
  };
  const order = [...street].sort((a, b) => a - b);
  for (const start of order.filter((i) => degree.get(i) !== 2))
    for (const nb of neighbours(start)) if (!used.has(edge(start, nb))) chains.push(walk(start, nb));
  // What is left is closed loops of tiles with two neighbours each.
  for (const start of order) for (const nb of neighbours(start)) if (!used.has(edge(start, nb))) chains.push(walk(start, nb));

  const centre = (i: number): Pt => [(i % width) + 0.5, Math.floor(i / width) + 0.5];
  const half = P.width / 2;
  const covers = (points: Pt[], chain: number[]) => {
    const line = samplePath(points, P.sampleStep);
    return chain.every((i) => nearestOnPolyline(line, centre(i)).dist <= half);
  };
  const out: Path[] = [];
  for (const chain of chains) {
    const all = chain.map(centre);
    let points = rdp(all, MIGRATE_EPSILON);
    if (!covers(points, chain)) points = rdp(all, 0);
    out.push({ id: nextId(), points: points.map(([x, y]) => [round3(x), round3(y)]), width: P.width });
  }
  for (const i of order.filter((t) => degree.get(t) === 0)) {
    const [cx, cy] = centre(i);
    out.push({ id: nextId(), points: [[cx - STUB, cy], [cx + STUB, cy]], width: P.width });
  }
  return out;
}
