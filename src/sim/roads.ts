/**
 * What a paved path does for a walker: they go faster on it (`paths.speedBoost`), and they will go a bit out of their way to
 * stay on it (`paths.routePreference`). Only what the builders have laid counts.
 */
import balance from './balance.json';
import { closestOnSegment } from './geom';
import { MinHeap } from './heap';
import type { GameMap, Path } from './map';
import { laidSamples, pointAtLength } from './paths';
import { polylineLength, type Pt } from './spline';

const P = balance.paths;

/** Cells for finding the paths near a point; for sampling only. */
const CELL = 2;
/** How finely a walk is cut up to see which parts of it are on a path. */
const STEP = 0.25;
/** How far apart the points of the path network are. */
const SPACING = 1;

interface Network {
  sig: string;
  /** Stretches of path by the cells they reach. */
  cells: Map<string, [Pt, Pt, number][]>;
  points: Pt[];
  links: number[][];
}

const cache = new WeakMap<GameMap, Network>();

const signature = (paths: readonly Path[]) =>
  paths.map((p) => `${p.id}:${Math.floor(p.built ?? -1)}:${p.points.reduce((t, q) => t + q[0] * 7 + q[1], 0).toFixed(3)}`).join();

function networkOf(map: GameMap): Network | null {
  if (!map.paths.length) return null;
  const sig = signature(map.paths);
  let net = cache.get(map);
  if (net?.sig === sig) return net;
  net = { sig, cells: new Map(), points: [], links: [] };
  const { cells, points, links } = net;
  const owner: number[] = [];
  const join = (a: number, b: number) => {
    links[a].push(b);
    links[b].push(a);
  };
  for (const path of map.paths) {
    const line = laidSamples(path);
    if (line.length < 2) continue;
    const half = path.width / 2;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      for (let cx = Math.floor((Math.min(a[0], b[0]) - half) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + half) / CELL); cx++)
        for (let cy = Math.floor((Math.min(a[1], b[1]) - half) / CELL); cy <= Math.floor((Math.max(a[1], b[1]) + half) / CELL); cy++) {
          const key = `${cx},${cy}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key)!.push([a, b, half]);
        }
    }
    const length = polylineLength(line);
    const n = Math.max(1, Math.ceil(length / SPACING));
    for (let i = 0; i <= n; i++) {
      points.push(pointAtLength(line, (length * i) / n));
      links.push([]);
      owner.push(path.id);
      if (i) join(points.length - 2, points.length - 1);
    }
  }
  // Where paths meet or cross, a walker can turn from one into the other.
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      if (owner[i] !== owner[j] && Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) <= P.snapRadius) join(i, j);
  cache.set(map, net);
  return net;
}

function onPath(net: Network, x: number, y: number): boolean {
  const list = net.cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
  return !!list?.some(([a, b, half]) => {
    const q = closestOnSegment([x, y], a, b);
    return Math.hypot(q[0] - x, q[1] - y) <= half;
  });
}

interface Piece {
  from: Pt;
  to: Pt;
  length: number;
  on: boolean;
}

const cuts = new WeakMap<readonly Pt[], { net: Network | null; pieces: Piece[] }>();

/** A walk cut into stretches that are either on a path or off it. */
function piecesOf(map: GameMap, route: readonly Pt[]): Piece[] {
  const net = networkOf(map);
  const hit = cuts.get(route);
  if (hit && hit.net === net) return hit.pieces;
  const pieces: Piece[] = [];
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = net ? Math.max(1, Math.ceil(length / STEP)) : 1;
    const at = (k: number): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
    let start = 0;
    let on = false;
    for (let k = 0; k < n; k++) {
      const mid = at(k + 0.5);
      const here = !!net && onPath(net, mid[0], mid[1]);
      if (k && here !== on) {
        pieces.push({ from: at(start), to: at(k), length: (length * (k - start)) / n, on });
        start = k;
      }
      on = here;
    }
    pieces.push({ from: at(start), to: b, length: (length * (n - start)) / n, on });
  }
  cuts.set(route, { net, pieces });
  return pieces;
}

const weigh = (map: GameMap, route: readonly Pt[], factor: number): number =>
  piecesOf(map, route).reduce((t, p) => t + (p.on ? p.length / factor : p.length), 0);

/** How long a walk takes, as the distance over grass that takes as long: ground on a path counts for less. */
export const travelLength = (map: GameMap, route: readonly Pt[]): number => weigh(map, route, P.speedBoost);

/** What a walk costs someone choosing their way: a path is liked more than its speed alone is worth. */
export const routeCost = (map: GameMap, route: readonly Pt[]): number => weigh(map, route, P.routePreference);

/** The point a fraction (0..1) of the way through a walk's time: further along where the walk is on a path. */
export function travelAlong(map: GameMap, route: readonly Pt[], fraction: number): Pt {
  const last = route[route.length - 1];
  const total = travelLength(map, route);
  if (total <= 1e-12 || fraction >= 1) return [last[0], last[1]];
  if (fraction <= 0) return [route[0][0], route[0][1]];
  let left = fraction * total;
  for (const p of piecesOf(map, route)) {
    const takes = p.on ? p.length / P.speedBoost : p.length;
    if (left <= takes) {
      const f = takes === 0 ? 1 : left / takes;
      return [p.from[0] + (p.to[0] - p.from[0]) * f, p.from[1] + (p.to[1] - p.from[1]) * f];
    }
    left -= takes;
  }
  return [last[0], last[1]];
}

/**
 * A walk by way of the paths: to a path, along it (and any it meets) and off again to the goal. `leg` finds the way over the
 * ground to get on and off. Null when no path is worth trying.
 */
export function roadRoute(map: GameMap, from: Pt, to: Pt, leg: (a: Pt, b: Pt) => Pt[] | null): Pt[] | null {
  const net = networkOf(map);
  if (!net?.points.length) return null;
  const { points, links } = net;
  const gap = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const direct = gap(from, to);
  // Cheapest way to each point of the network, getting on wherever is best.
  const cost = points.map((p) => gap(from, p));
  const prev = new Int32Array(points.length).fill(-1);
  const open = new MinHeap();
  cost.forEach((c, i) => c < direct && open.push(i, c));
  const done = new Uint8Array(points.length);
  let exit = -1;
  let best = direct;
  for (let cur = open.pop(); cur >= 0 && cost[cur] < best; cur = open.pop()) {
    if (done[cur]) continue;
    done[cur] = 1;
    const out = cost[cur] + gap(points[cur], to);
    if (prev[cur] >= 0 && out < best) [best, exit] = [out, cur];
    for (const j of links[cur]) {
      const c = cost[cur] + gap(points[cur], points[j]) / P.routePreference;
      if (c >= cost[j]) continue;
      cost[j] = c;
      prev[j] = cur;
      open.push(j, c);
    }
  }
  if (exit < 0) return null;
  const along: Pt[] = [];
  for (let i = exit; i >= 0; i = prev[i]) along.push(points[i]);
  along.reverse();
  const on = leg(from, along[0]);
  const off = on && leg(along[along.length - 1], to);
  return off ? [...on!, ...along.slice(1), ...off.slice(1)] : null;
}
