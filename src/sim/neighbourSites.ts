/**
 * Where the neighbouring villages are on the map, and finding them. A village is unknown (no marker, no market stall) until
 * any villager's sight reaches its ground.
 */
import balance from './balance.json';
import { isExplored } from './fog';
import { homeDoor, villageCentre } from './orders';
import { blockedAt, findPath } from './pathfinding';
import { bearing } from './places';
import { createRng } from './rng';
import { addLog, type GameState } from './state';
import { inRegion, inWater } from './world';

const N = balance.neighbours;

/** The indexes of the neighbours the village has found. */
export function foundNeighbours(s: GameState): number[] {
  return s.neighbours.flatMap((n, i) => (n.foundOn === undefined ? [] : [i]));
}

/** Gives every neighbour its spot: away from home, apart, dry, and somewhere a villager can walk to when the land allows. */
export function placeNeighbours(s: GameState): void {
  const rng = createRng((s.rngSeed ^ 0x5bd1e995) >>> 0);
  const { width, height } = s.map;
  const centre = villageCentre(s);
  const from = s.villagers[0] ? homeDoor(s, s.villagers[0]) : centre;
  const placed: [number, number][] = [];
  const far = (x: number, y: number, [a, b]: readonly [number, number], d: number) => Math.hypot(x - a, y - b) >= d;
  const dry = (x: number, y: number) =>
    [[0, 0], [N.radius, 0], [-N.radius, 0], [0, N.radius], [0, -N.radius]].every(([dx, dy]) => !inWater(s.map, x + dx, y + dy) && !inRegion(s.map, 'clay', x + dx, y + dy));
  for (const n of s.neighbours) {
    let spot: [number, number] | undefined;
    let fallback: [number, number] | undefined;
    let walks = 0;
    for (let i = 0; i < N.tries && !spot; i++) {
      const x = N.edge + rng() * (width - 2 * N.edge);
      const y = N.edge + rng() * (height - 2 * N.edge);
      if (!far(x, y, centre, N.minDistance) || isExplored(s, x, y) || !placed.every((p) => far(x, y, p, N.spacing)) || !dry(x, y)) continue;
      fallback ??= [x, y];
      if (walks >= N.pathTries || blockedAt(s, x, y)) continue;
      walks++;
      if (findPath(s, from, [x, y], undefined, balance.places.maxChecks)) spot = [x, y];
    }
    // Cut off on every try (water with no bridge yet, thick woods): it is there all the same, for when a way is made.
    spot ??= fallback ?? [width - N.edge, height - N.edge];
    placed.push(spot);
    [n.x, n.y] = spot;
  }
}

/** Finds any neighbour whose ground has been seen, and tells of it. Returns whether there was one. */
export function noticeNeighbours(s: GameState): boolean {
  let found = false;
  for (const n of s.neighbours) {
    if (n.foundOn !== undefined || !isExplored(s, n.x, n.y)) continue;
    n.foundOn = s.day;
    found = true;
    const text = `Found ${n.name}, ${bearing(villageCentre(s), [n.x, n.y])} of the village.`;
    s.news.push(text);
    addLog(s, 'place', text, { chronicle: true });
  }
  return found;
}

/** What a trader says while no neighbour is known: which way the nearest lies, and nothing about who they are. */
export function villageHint(s: GameState): string | undefined {
  const centre = villageCentre(s);
  const away = (n: { x: number; y: number }) => Math.hypot(n.x - centre[0], n.y - centre[1]);
  const [nearest] = s.neighbours.filter((n) => n.foundOn === undefined).sort((a, b) => away(a) - away(b));
  if (!nearest) return undefined;
  const walk = away(nearest) < balance.places.farWalk ? 'a good walk' : 'a long walk';
  return `A trader on the road speaks of a village to the ${bearing(centre, [nearest.x, nearest.y])}, ${walk} from home.`;
}
