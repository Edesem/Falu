import balance from './balance.json';
import { buildingDistance } from './fieldShape';
import { distanceToPolyline, nearestOnPolyline, polylineLength, rdp, samplePath, type Pt } from './spline';
import { closestOnSegment, obbPointDistance, obbPolylineDistance } from './geom';
import { BUILDING_SPECS, type Building, type GameMap, type Path, type Plot } from './map';
import { isBareBush } from './nodes';
import type { GameState } from './state';
import { isExplored } from './fog';
import { pathCrossings } from './crossings';
import { onDeck } from './decks';
import { landJoins } from './landmass';
import { distanceToRegion } from './world';
import { nearestOnStream, segmentCrossesStream, streamDistance } from './streams';

const P = balance.paths;

/** Slack for floating-point error when deciding that a snapped point is exactly an endpoint (arc length). */
const ENDPOINT_EPS = 1e-6;

/** Slack so a path laid exactly at the clearance is not refused for floating-point error. */
const ROOM_EPS = 1e-6;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** The smooth polyline of a path, derived from its control points and cached; never saved. */
const sampled = new WeakMap<Path, Pt[]>();

/** Bounding box of a path's samples (minX, minY, maxX, maxY). Built from `sampled`, so it lives and dies with it: clear both together. */
const bounded = new WeakMap<Path, [number, number, number, number]>();

export function pathSamples(path: Path): Pt[] {
  let s = sampled.get(path);
  if (!s) {
    s = samplePath(path.points, P.sampleStep);
    sampled.set(path, s);
  }
  return s;
}

const laid = new WeakMap<Path, { sections: number; line: Pt[] }>();

/** The part of a path the builders have paved (all of it for a finished one), in whole sections; empty before the first. */
export function laidSamples(path: Path): Pt[] {
  const line = pathSamples(path);
  if (path.built === undefined) return line;
  const sections = Math.floor(path.built + 1e-9);
  let cut = laid.get(path);
  if (cut?.sections !== sections) {
    const length = sections * P.sectionLength;
    const out: Pt[] = [];
    if (sections > 0) {
      let run = 0;
      out.push(line[0]);
      for (let i = 1; i < line.length; i++) {
        run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (run >= length) break;
        out.push(line[i]);
      }
      out.push(pointAtLength(line, length));
    }
    laid.set(path, (cut = { sections, line: out }));
  }
  return cut.line;
}

/**
 * Distance from (x, y) to a path's centre line, exact when it is within `limit`, and Infinity when the point is provably farther than `limit` (judged by the
 * path's bounding box, cached with its samples). Ground queries ask this of every cell of a big map, almost all far from any path.
 */
export function distanceToPath(path: Path, x: number, y: number, limit = Infinity): number {
  const line = pathSamples(path);
  let box = bounded.get(path);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [px, py] of line) {
      box[0] = Math.min(box[0], px);
      box[1] = Math.min(box[1], py);
      box[2] = Math.max(box[2], px);
      box[3] = Math.max(box[3], py);
    }
    bounded.set(path, box);
  }
  if (line.length > 1 && Math.max(box[0] - x, x - box[2], box[1] - y, y - box[3]) > limit) return Infinity;
  return distanceToPolyline(line, [x, y]);
}

/** Why a path may not pass through (x, y), or null if it may. Picked-clean bushes never block; they are cleared by `drawPath`. */
export function blockAt(state: GameState, x: number, y: number, pathWidth = P.width): string | null {
  const half = pathWidth / 2;
  const { width, height } = state.map;
  if (x < 0 || y < 0 || x > width || y > height) return 'Paths must stay on the map';
  if (!isExplored(state, x, y)) return 'Unexplored ground: send someone to look first';
  if (distanceToRegion(state.map, 'pond', x, y) < half) return 'Paths cannot go into the pond';
  // Placement keeps a clearance between a path's edge and a box, so the path must leave the same room.
  const room = half + balance.placement.pathClearance;
  // A bridge is there to be led over.
  for (const b of state.buildings) if (b.kind !== 'bridge' && buildingDistance(b, [x, y]) < room - ROOM_EPS) return 'A building is in the way';
  for (const plot of state.plots) if (obbPointDistance(plot, [x, y]) < room - ROOM_EPS) return 'A house plot is in the way';
  for (const n of state.neighbours) if (n.foundOn !== undefined && Math.hypot(n.x - x, n.y - y) < n.radius + half) return 'Another village lies there';
  for (const n of state.nodes) {
    if (n.kind !== 'stone' && n.kind !== 'outcrop' && n.kind !== 'sheep' && !(n.kind === 'tree' || (n.kind === 'bush' && !isBareBush(n)))) continue;
    if (Math.hypot(n.x - x, n.y - y) < half + P.nodeRadius) return n.kind === 'tree' ? 'A tree is in the way' : n.kind === 'bush' ? 'A bush is in the way' : n.kind === 'sheep' ? 'A sheep is in the way' : 'A stone is in the way';
  }
  return null;
}

const ENDS_IN_WATER = 'A path must start and end on dry land, not in a river or creek';

/** The first sample of a polyline a path cannot cross, with the reason; null if the whole line is clear. */
export function firstBlockedSample(state: GameState, samples: readonly Pt[], pathWidth = P.width): { index: number; reason: string } | null {
  const streams = state.map.streams ?? [];
  // A path may cross a creek (a ford) but not run along inside it, and a river only on a bridge that stands: how long the current stretch in water is, and how wide that water.
  let wetLength = 0;
  let wetWidth = 0;
  let wetSine = 1;
  let wetStart = 0;
  // The streams the stretch went into the water by, and those of its latest wet sample.
  let entered: typeof streams = [];
  let latest: typeof streams = [];
  for (let i = 0; i < samples.length; i++) {
    const reason = blockAt(state, samples[i][0], samples[i][1], pathWidth);
    if (reason) return { index: i, reason };
    if (!streams.length) continue;
    let width = 0;
    let sine = 1;
    const wet: typeof streams = [];
    for (const s of streams) {
      if (streamDistance(s, samples[i][0], samples[i][1], 0) >= 0) continue;
      wet.push(s);
      const near = nearestOnStream(s, samples[i][0], samples[i][1]);
      width = Math.max(width, near.half * 2);
      // How square the street runs to the stream here (1 straight across, 0 along it).
      const a = s.points[near.index];
      const b = s.points[near.index + 1];
      const prev = samples[Math.max(0, i - 1)];
      const along = Math.hypot(samples[i][0] - prev[0], samples[i][1] - prev[1]) * Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (along > 0) sine = Math.min(sine, Math.abs((samples[i][0] - prev[0]) * (b[1] - a[1]) - (samples[i][1] - prev[1]) * (b[0] - a[0])) / along);
    }
    if (wet.length && onDeck(state.map, samples[i])) {
      if (i === 0 || i === samples.length - 1) return { index: i, reason: ENDS_IN_WATER };
      width = 0;
    } else if (wet.some((s) => s.kind === 'river')) return { index: i, reason: 'A path cannot cross a river by itself: build a bridge there first, then lead the path over it' };
    if (width === 0) {
      // A stretch that went into the water and came out on the same side is running along the bank, not crossing.
      if (wetLength > 0) {
        const from = Math.max(0, wetStart - 1);
        // Only the water the stretch was entered or left by counts: cutting across some other stream on the way is not a crossing.
        const crossed = [...entered, ...latest].some((s) => samples.slice(from, i + 1).some((p, k, w) => k > 0 && segmentCrossesStream(s, w[k - 1], p)));
        if (!crossed) return { index: i, reason: 'A path may cross a river or creek, but not run along in the water' };
      }
      wetLength = 0;
      wetWidth = 0;
      wetSine = 1;
      continue;
    }
    if (wetLength === 0) {
      wetStart = i;
      entered = wet;
    }
    latest = wet;
    wetLength += i ? Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]) : 0;
    wetWidth = Math.max(wetWidth, width);
    // Slanted crossings run further through the water, down to a slant of `crossingAngle`; shallower than that is running along.
    wetSine = Math.min(wetSine, Math.max(sine, Math.sin((P.crossingAngle * Math.PI) / 180)));
    if (i === 0 || i === samples.length - 1) return { index: i, reason: ENDS_IN_WATER };
    if (wetLength > wetWidth / wetSine + P.crossingSlack) return { index: i, reason: 'A path may cross a river or creek, but not run along in the water' };
  }
  return null;
}

/** Picked-clean bushes lying on a path are cleared away. */
function clearBareBushes(state: GameState, samples: readonly Pt[], pathWidth: number): void {
  const reach = pathWidth / 2 + P.nodeRadius;
  const onPath = (x: number, y: number) =>
    samples.some((p, i) => {
      const q = closestOnSegment([x, y], samples[Math.max(0, i - 1)], p);
      return Math.hypot(q[0] - x, q[1] - y) < reach;
    });
  state.nodes = state.nodes.filter((n) => !(isBareBush(n) && onPath(n.x, n.y)));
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
    const endpoint = n.t < ENDPOINT_EPS ? 'start' : n.t > length - ENDPOINT_EPS ? 'end' : undefined;
    best = { point: endpoint === 'start' ? path.points[0] : endpoint === 'end' ? path.points[path.points.length - 1] : [round3(n.point[0]), round3(n.point[1])], index, endpoint, dist: n.dist };
  });
  return best;
}

/** Joins a new path onto the path whose endpoint it ends at. Returns whether it did (not if the joined curve would be blocked). */
function extend(state: GameState, control: Pt[], at: 'first' | 'last', snap: Snap | null, other: Snap | null): boolean {
  if (!snap?.endpoint || snap.index === other?.index) return false;
  const target = state.map.paths[snap.index];
  if (target.built !== undefined) return false;
  if (target.points.length + control.length - 1 > P.maxPoints) return false;
  // Orient the new path so that it begins at the joint, then glue it on at the matching end of the target.
  const fromJoint = at === 'first' ? control : [...control].reverse();
  const away = fromJoint.slice(1);
  const points = snap.endpoint === 'end' ? [...target.points, ...away] : [...away.reverse(), ...target.points];
  // Joining re-fits the target's old last segment, which can bend into something: draw a separate path then.
  if (firstBlockedSample(state, samplePath(points, P.sampleStep))) return false;
  state.map.paths[snap.index] = { ...target, points };
  return true;
}

/**
 * Draws a path through control points (world units), free. With `planned` it is only marked out, for builders to pave (`roadwork.ts`). Refuses with a reason when the curve
 * would leave the map; see the freemap plan, section 2.4. Its ends snap to nearby paths unless `snap` is off (the brush snaps as it
 * paints, and must not put back what the eraser took off an end).
 */
export function drawPath(state: GameState, points: readonly Pt[], { planned = false, width = P.width, snap = true } = {}): string | null {
  if (points.length < 2) return 'A path needs at least two points';
  if (points.length > P.maxPoints) return 'That path has too many points';
  const control: Pt[] = points.map(([x, y]) => [round3(x), round3(y)]);
  // An end that comes close to another path snaps onto it.
  const first = snap ? snapTo(state.map.paths, control[0]) : null;
  const last = snap ? snapTo(state.map.paths, control[control.length - 1]) : null;
  if (first) control[0] = first.point;
  if (last) control[control.length - 1] = last.point;
  const samples = samplePath(control, P.sampleStep);
  if (polylineLength(samples) < P.minLength) return 'That path is too short';
  const blocked = firstBlockedSample(state, samples, width);
  if (blocked) return blocked.reason;
  clearBareBushes(state, samples, width);
  // A path still to be paved stays on its own: what is laid of it is counted from its first point.
  if (planned) state.map.paths.push({ id: state.nextId++, points: control, width, built: 0 });
  else if (extend(state, control, 'first', first, last) || extend(state, control, 'last', last, first)) return null;
  else state.map.paths.push({ id: state.nextId++, points: control, width });
  return null;
}

/** Distance from a point to the nearest paved path's centre line (Infinity if there is none). */
export function distanceToPaths(state: Pick<GameState, 'map'>, x: number, y: number): number {
  let best = Infinity;
  for (const path of state.map.paths) {
    const line = laidSamples(path);
    if (line.length > 1) best = Math.min(best, distanceToPolyline(line, [x, y]));
  }
  return best;
}

/** Whether (x, y) is within `room` of the edge of paved path, however wide that path is. */
export function nearPavedPath(state: Pick<GameState, 'map'>, x: number, y: number, room: number): boolean {
  return state.map.paths.some((path) => {
    const line = laidSamples(path);
    return line.length > 1 && distanceToPolyline(line, [x, y]) < path.width / 2 + room;
  });
}

const PL = balance.placement;

/** The path (other than the skipped one) nearest a plot's front and within its reach, if any. */
function servingPath(state: Pick<GameState, 'map'>, plot: Plot, skip: number): Path | undefined {
  const dirX = -Math.sin(plot.rot);
  const dirY = Math.cos(plot.rot);
  const front: Pt = [plot.x - (dirX * plot.h) / 2, plot.y - (dirY * plot.h) / 2];
  let best: { path: Path; dist: number } | undefined;
  for (const path of state.map.paths) {
    if (path.id === skip) continue;
    const dist = nearestOnPolyline(pathSamples(path), front).dist;
    if (dist <= path.width / 2 + PL.pathClearance + PL.plot.frontReach && (!best || dist < best.dist)) best = { path, dist };
  }
  return best?.path;
}

/** Whether a building that must stand near a street would still have one (other than the skipped path) in reach. */
function streetServed(state: Pick<GameState, 'map'>, b: Building, skip: number): boolean {
  return state.map.paths.some((p) => p.id !== skip && obbPolylineDistance(b, pathSamples(p)) <= PL.reach.street);
}

/** Why the map's paths or bridges cannot become these: something would lose its only way over the water to the village's barn. Null when they can. */
export function strandedWithout(state: GameState, next: Partial<Pick<GameMap, 'paths' | 'bridges'>>): string | null {
  const hall = state.buildings.find((b) => b.kind === 'villageHall');
  if (!hall || !state.map.streams?.length) return null;
  const [now, then] = [pathCrossings(state.map), pathCrossings({ paths: state.map.paths, bridges: state.map.bridges, streams: state.map.streams, ...next })];
  const cut = (at: { x: number; y: number }) => landJoins(state.map, now, [hall.x, hall.y], [at.x, at.y]) && !landJoins(state.map, then, [hall.x, hall.y], [at.x, at.y]);
  return state.buildings.some(cut) || state.plots.some(cut) ? `What stands across the water depends on this ${next.paths ? 'crossing' : 'bridge'}` : null;
}

/** Takes a path away, unless a house plot, a building that must be near a street or something over the water needs it. Plots move to the nearest path left. */
export function removePath(state: GameState, pathId: number): string | null {
  if (!state.map.paths.some((p) => p.id === pathId)) return 'No such path';
  const heirs = new Map<Plot, number>();
  for (const plot of state.plots) {
    if (plot.pathId !== pathId) continue;
    const heir = servingPath(state, plot, pathId);
    if (!heir) return 'A house plot depends on this path';
    heirs.set(plot, heir.id);
  }
  if (state.buildings.some((b) => BUILDING_SPECS[b.kind].rule === 'nearStreet' && !streetServed(state, b, pathId))) {
    return 'A building that must stand next to a street depends on this path';
  }
  const rest = state.map.paths.filter((p) => p.id !== pathId);
  const stranded = strandedWithout(state, { paths: rest });
  if (stranded) return stranded;
  for (const [plot, id] of heirs) plot.pathId = id;
  state.map.paths = rest;
  return null;
}

/** One pass of the eraser: everything within `radius` of the trail it was dragged along. */
export interface Erasure {
  trail: Pt[];
  radius: number;
}

export const isErased = (erasures: readonly Erasure[], p: Pt): boolean => erasures.some((e) => distanceToPolyline(e.trail, p) <= e.radius);

/**
 * The stretches of a sampled line the eraser left alone, each with how far along the line it starts. An end it cut never stays in
 * a river or creek, and what is too short to be a path is dropped.
 */
export function unerased(state: GameState, samples: readonly Pt[], erasures: readonly Erasure[]): { samples: Pt[]; start: number }[] {
  const wet = (p: Pt) => !!state.map.streams?.some((s) => streamDistance(s, p[0], p[1], 0) < 0);
  const gone = samples.map((p) => isErased(erasures, p));
  const along = [0];
  for (let i = 1; i < samples.length; i++) along.push(along[i - 1] + Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]));
  const out: { samples: Pt[]; start: number }[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (gone[i]) continue;
    let from = i;
    while (i + 1 < samples.length && !gone[i + 1]) i++;
    let to = i;
    if (from > 0) while (from <= to && wet(samples[from])) from++;
    if (to < samples.length - 1) while (to >= from && wet(samples[to])) to--;
    const run = samples.slice(from, to + 1);
    if (run.length > 1 && polylineLength(run) >= P.minLength) out.push({ samples: run, start: along[from] });
  }
  return out;
}

/** The control points of a stretch cut out of a longer line. */
export const refit = (samples: readonly Pt[]): Pt[] => rdp(samples, P.cutTolerance).map(([x, y]) => [round3(x), round3(y)]);

/**
 * Rubs the erased stretches off the paths on the map, except those in `keep`. A cut path keeps what was paved of each piece. Refused,
 * changing nothing, when a house plot or a building that must be near a street would be left without one.
 */
export function erasePaths(state: GameState, erasures: readonly Erasure[], keep: ReadonlySet<number> = new Set()): string | null {
  if (!erasures.length) return null;
  const touched = new Set<number>();
  let nextId = state.nextId;
  const paths = state.map.paths.flatMap((path): Path[] => {
    const samples = pathSamples(path);
    if (keep.has(path.id) || !samples.some((p) => isErased(erasures, p))) return [path];
    touched.add(path.id);
    const paved = path.built === undefined ? Infinity : path.built * P.sectionLength;
    return unerased(state, samples, erasures).map((run, i) => {
      // The first piece keeps the old id, so what stands beside it still knows its street.
      const piece: Path = { id: i === 0 ? path.id : nextId++, points: refit(run.samples), width: path.width };
      const laidHere = Math.max(0, paved - run.start);
      if (laidHere < polylineLength(pathSamples(piece)) - 1e-9) piece.built = laidHere / P.sectionLength;
      return piece;
    });
  });
  const after = { map: { ...state.map, paths } };
  const heirs = new Map<Plot, number>();
  for (const plot of state.plots) {
    if (!touched.has(plot.pathId)) continue;
    const heir = servingPath(after, plot, -1);
    if (!heir) return 'A house plot depends on this path';
    heirs.set(plot, heir.id);
  }
  if (state.buildings.some((b) => BUILDING_SPECS[b.kind].rule === 'nearStreet' && streetServed(state, b, -1) && !streetServed(after, b, -1))) {
    return 'A building that must stand next to a street depends on this path';
  }
  const stranded = strandedWithout(state, { paths });
  if (stranded) return stranded;
  for (const [plot, id] of heirs) plot.pathId = id;
  state.map.paths = paths;
  state.nextId = nextId;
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
