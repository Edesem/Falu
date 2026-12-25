/**
 * Where the neighbouring villages are on the map, and finding them. A village is unknown (no marker, no market stall) until
 * any villager's sight reaches its ground.
 */
import { buildingDistance, buildingHitsCircle } from './fieldShape';
import balance from './balance.json';
import { exploredWithin } from './fog';
import { obbPointDistance } from './geom';
import type { GameMap } from './map';
import { foundLayouts } from './neighbourLayout';
import { homeDoor, villageCentre } from './orders';
import { blockedAt, findPath } from './pathfinding';
import { distanceToPaths, laidSamples } from './paths';
import { bearing } from './places';
import { createRng } from './rng';
import { distanceToPolyline } from './spline';
import { addLog, type GameState, type Neighbour } from './state';
import { naturalHeight } from './terrain';
import { inRegion, inWater } from './world';

const N = balance.neighbours;

/** The indexes of the neighbours the village has found. */
export function foundNeighbours(s: GameState): number[] {
  return s.neighbours.flatMap((n, i) => (n.foundOn === undefined ? [] : [i]));
}

/** Directions round a circle, for looking at a village's ground. */
const ROUND = Array.from({ length: 12 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
const HALF_PATH = balance.paths.width / 2;

/** How much the land rises from the lowest to the highest of a village's ground. */
export function groundRise(map: GameMap, x: number, y: number, radius: number): number {
  const heights = [0, 0.45, 0.9].flatMap((f) => (f ? ROUND : ROUND.slice(0, 1)).map(([dx, dy]) => naturalHeight(map, x + dx * radius * f, y + dy * radius * f)));
  return Math.max(...heights) - Math.min(...heights);
}

/** The room a rock outcrop needs: a quarry works it, so no village is built over one. */
const ROCK = balance.placement.nodeRadius.outcrop + 0.1;
const outcrops = (s: GameState) => s.nodes.filter((o) => o.kind === 'outcrop');

type Placed = Pick<Neighbour, 'x' | 'y'> & { radius?: number };

/** How far a village's ground can reach at a spot: as far as its size asks, or up to what already stands there. */
function roomAt(s: GameState, x: number, y: number, wanted: number, others: Placed[]): number {
  const to = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
  const room = Math.min(
    wanted,
    x, y, s.map.width - x, s.map.height - y,
    distanceToPaths(s, x, y) - HALF_PATH - 0.1,
    ...[...s.buildings, ...s.plots].map((b) => buildingDistance(b, [x, y]) - 0.1),
    ...s.places.map((p) => to(p) - balance.places.radius),
    ...outcrops(s).map((o) => to(o) - ROCK),
    // Two villages whose ground is still to be settled share what lies between them.
    ...others.map((o) => (o.radius === undefined ? to(o) / 2 : to(o) - o.radius)),
  );
  return Math.max(N.minRadius, Math.floor(room * 10) / 10);
}

/** Gives the villages of a save from before their ground had a size as much as is free round each. */
export function settleGround(s: GameState): void {
  for (const n of s.neighbours) {
    if (n.radius !== undefined) continue;
    const others = s.neighbours.filter((m) => m !== n && m.x >= 0);
    n.radius = n.x < 0 ? N.radius[n.size] : roomAt(s, n.x, n.y, N.radius[n.size], others);
  }
}

/**
 * Gives every neighbour its spot: away from home, apart, clear and dry, under the fog, on fairly level land, and somewhere a
 * villager can walk to when the land allows. An old village may have no such ground left (all of it seen, or a small map), so
 * the rules on level land, fog, distance and room are dropped in turn; two villages never share a spot.
 */
export function placeNeighbours(s: GameState): void {
  const rng = createRng((s.rngSeed ^ 0x5bd1e995) >>> 0);
  const { width, height } = s.map;
  const centre = villageCentre(s);
  const from = s.villagers[0] ? homeDoor(s, s.villagers[0]) : centre;
  const placed: Neighbour[] = [];
  const rocks = outcrops(s);
  const far = (x: number, y: number, [a, b]: readonly [number, number], d: number) => Math.hypot(x - a, y - b) >= d;
  const dry = (x: number, y: number) => !inWater(s.map, x, y) && !inRegion(s.map, 'clay', x, y);
  /** `wet` is how much of its ground, round the edge, may be under water. */
  const clear = (x: number, y: number, r: number, wet: number) =>
    !blockedAt(s, x, y) &&
    // Nothing of the village's own under them: an old save may leave only ground among its houses and streets.
    ![...s.buildings, ...s.plots].some((b) => buildingHitsCircle(b, [x, y], r)) &&
    distanceToPaths(s, x, y) >= r + HALF_PATH &&
    rocks.every((o) => far(x, y, [o.x, o.y], r + ROCK)) &&
    s.places.every((p) => far(x, y, [p.x, p.y], Math.max(balance.places.spacing, r + balance.places.room))) &&
    [[0, 0], ...ROUND.map(([dx, dy]) => [dx * N.minRadius, dy * N.minRadius])].every(([dx, dy]) => dry(x + dx, y + dy)) &&
    [0.65, 0.95].flatMap((f) => ROUND.map(([dx, dy]) => dry(x + dx * r * f, y + dy * r * f))).filter((d) => !d).length <= wet * ROUND.length * 2;
  const passes = [
    { fogged: true, home: N.minDistance, apart: N.spacing, rise: N.rise[0], wet: 0 },
    { fogged: true, home: N.minDistance, apart: N.spacing, rise: N.rise[1], wet: 0.15 },
    { fogged: true, home: N.minDistance, apart: N.spacing / 2, rise: N.rise[2], wet: 0.3 },
    { fogged: true, home: N.minDistance, apart: 0, rise: Infinity, wet: 0.3 },
    { fogged: false, home: N.minDistance, apart: 0, rise: Infinity, wet: 0.5 },
    { fogged: false, home: N.minDistance / 2, apart: 0, rise: Infinity, wet: 1, tight: true },
    { fogged: false, home: 0, apart: 0, rise: Infinity, wet: 1, tight: true },
  ];
  for (const n of s.neighbours) {
    let spot: [number, number] | undefined;
    for (const pass of passes) {
      // Where room is short a village makes do with less ground.
      const r = pass.tight ? N.minRadius : N.radius[n.size];
      const edge = r + N.edge;
      let fallback: [number, number] | undefined;
      let walks = 0;
      for (let i = 0; i < N.tries && !spot; i++) {
        const x = edge + rng() * (width - 2 * edge);
        const y = edge + rng() * (height - 2 * edge);
        if (!far(x, y, centre, pass.home) || (pass.fogged && exploredWithin(s, x, y, r)) || !placed.every((p) => far(x, y, [p.x, p.y], pass.apart + r + p.radius))) continue;
        if (groundRise(s.map, x, y, r) > pass.rise || !clear(x, y, r, pass.wet)) continue;
        fallback ??= [x, y];
        if (walks >= N.pathTries) continue;
        walks++;
        if (findPath(s, from, [x, y], undefined, balance.places.maxChecks)) spot = [x, y];
      }
      // Cut off on every try (water with no bridge yet, thick woods): it is there all the same, for when a way is made.
      spot ??= fallback;
      if (spot) break;
    }
    spot ??= [width - N.minRadius - N.edge, height - N.minRadius - N.edge];
    [n.x, n.y] = spot;
    n.radius = roomAt(s, n.x, n.y, N.radius[n.size], placed);
    placed.push(n);
  }
}

/** Clears the trees, bushes and stones off the ground the found villages are built on, so none pokes through a house. The rest stay. */
export function clearVillageGround(s: GameState): void {
  for (const { neighbour: n, layout } of foundLayouts(s)) {
    const lines = layout.lanes.map(laidSamples);
    const boxes = [...layout.plots, ...layout.pieces.filter((p) => !p.inside)];
    s.nodes = s.nodes.filter((node) => {
      if (node.kind === 'sheep' || Math.hypot(node.x - n.x, node.y - n.y) > n.radius + N.treeGap) return true;
      const at: [number, number] = [node.x, node.y];
      return boxes.every((b) => obbPointDistance(b, at) > N.treeGap) && lines.every((line) => distanceToPolyline(line, at) > HALF_PATH + N.treeGap);
    });
  }
}

/** Finds any neighbour any of whose ground has been seen, and tells of it. Returns whether there was one. */
export function noticeNeighbours(s: GameState): boolean {
  let found = false;
  for (const n of s.neighbours) {
    if (n.foundOn !== undefined || !exploredWithin(s, n.x, n.y, n.radius)) continue;
    n.foundOn = s.day;
    found = true;
    const text = `Found ${n.name}, ${bearing(villageCentre(s), [n.x, n.y])} of the village.`;
    s.news.push(text);
    addLog(s, 'place', text, { chronicle: true });
  }
  if (found) clearVillageGround(s);
  return found;
}

/** What a trader says while no neighbour is known: which way the nearest lies, and nothing about who they are. */
export function villageHint(s: GameState): string | undefined {
  const centre = villageCentre(s);
  const away = (n: { x: number; y: number }) => Math.hypot(n.x - centre[0], n.y - centre[1]);
  const unfound = s.neighbours.filter((n) => n.foundOn === undefined).sort((a, b) => away(a) - away(b));
  // Better one that can be walked to than a nearer one across water.
  const from = s.villagers[0] ? homeDoor(s, s.villagers[0]) : centre;
  const nearest = unfound.find((n) => findPath(s, from, [n.x, n.y], undefined, balance.places.maxChecks)) ?? unfound[0];
  if (!nearest) return undefined;
  const walk = away(nearest) < balance.places.farWalk ? 'a good walk' : 'a long walk';
  return `A trader on the road speaks of a village to the ${bearing(centre, [nearest.x, nearest.y])}, ${walk} from home.`;
}
