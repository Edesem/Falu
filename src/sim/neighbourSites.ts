/**
 * Where the neighbouring villages are on the map, and finding them. A village is unknown (no marker, no market stall) until
 * any villager's sight reaches its ground.
 */
import balance from './balance.json';
import { exploredWithin } from './fog';
import { obbCircleOverlap } from './geom';
import { homeDoor, villageCentre } from './orders';
import { blockedAt, findPath } from './pathfinding';
import { distanceToPaths } from './paths';
import { bearing } from './places';
import { createRng } from './rng';
import { addLog, type GameState } from './state';
import { inRegion, inWater } from './world';

const N = balance.neighbours;

/** The indexes of the neighbours the village has found. */
export function foundNeighbours(s: GameState): number[] {
  return s.neighbours.flatMap((n, i) => (n.foundOn === undefined ? [] : [i]));
}

/** A village's spot and the edge of its ground, as offsets from its centre. */
const GROUND = [[0, 0], [N.radius, 0], [-N.radius, 0], [0, N.radius], [0, -N.radius]];

/**
 * Gives every neighbour its spot: away from home, apart, clear and dry, under the fog, and somewhere a villager can walk to
 * when the land allows. An old village may have no such ground left (all of it seen, or a small map), so the rules on fog
 * and then distance are dropped in turn; two villages never share a spot.
 */
export function placeNeighbours(s: GameState): void {
  const rng = createRng((s.rngSeed ^ 0x5bd1e995) >>> 0);
  const { width, height } = s.map;
  const centre = villageCentre(s);
  const from = s.villagers[0] ? homeDoor(s, s.villagers[0]) : centre;
  const placed: [number, number][] = [];
  const far = (x: number, y: number, [a, b]: readonly [number, number], d: number) => Math.hypot(x - a, y - b) >= d;
  const clear = (x: number, y: number) =>
    !blockedAt(s, x, y) &&
    // Nothing of the village's own under them: an old save may leave only ground among its houses and streets.
    ![...s.buildings, ...s.plots].some((b) => obbCircleOverlap(b, [x, y], N.radius)) &&
    distanceToPaths(s, x, y) >= N.radius + balance.paths.width / 2 &&
    s.places.every((p) => far(x, y, [p.x, p.y], balance.places.spacing)) &&
    GROUND.every(([dx, dy]) => !inWater(s.map, x + dx, y + dy) && !inRegion(s.map, 'clay', x + dx, y + dy));
  const passes = [
    { fogged: true, home: N.minDistance, apart: N.spacing },
    { fogged: false, home: N.minDistance, apart: N.spacing },
    { fogged: false, home: N.minDistance / 2, apart: N.spacing / 2 },
    { fogged: false, home: 0, apart: N.radius * 2 },
  ];
  for (const n of s.neighbours) {
    let spot: [number, number] | undefined;
    for (const pass of passes) {
      let fallback: [number, number] | undefined;
      let walks = 0;
      for (let i = 0; i < N.tries && !spot; i++) {
        const x = N.edge + rng() * (width - 2 * N.edge);
        const y = N.edge + rng() * (height - 2 * N.edge);
        if (!far(x, y, centre, pass.home) || (pass.fogged && exploredWithin(s, x, y, N.radius)) || !placed.every((p) => far(x, y, p, pass.apart)) || !clear(x, y)) continue;
        fallback ??= [x, y];
        if (walks >= N.pathTries) continue;
        walks++;
        if (findPath(s, from, [x, y], undefined, balance.places.maxChecks)) spot = [x, y];
      }
      // Cut off on every try (water with no bridge yet, thick woods): it is there all the same, for when a way is made.
      spot ??= fallback;
      if (spot) break;
    }
    spot ??= [width - N.edge, height - N.edge];
    placed.push(spot);
    [n.x, n.y] = spot;
  }
}

/** Clears the trees, bushes and stones off the ground the found villages stand on, so none pokes through a house. */
export function clearVillageGround(s: GameState): void {
  const found = s.neighbours.filter((n) => n.foundOn !== undefined);
  s.nodes = s.nodes.filter((node) => node.kind === 'sheep' || found.every((n) => Math.hypot(node.x - n.x, node.y - n.y) > N.radius));
}

/** Finds any neighbour any of whose ground has been seen, and tells of it. Returns whether there was one. */
export function noticeNeighbours(s: GameState): boolean {
  let found = false;
  for (const n of s.neighbours) {
    if (n.foundOn !== undefined || !exploredWithin(s, n.x, n.y, N.radius)) continue;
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
