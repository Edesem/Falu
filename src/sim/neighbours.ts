/** The computer-run villages around yours: made once from the seed and region, saved with the game. */
import balance from './balance.json';
import data from './neighbours.json';
import { createRng } from './rng';
import type { Culture, Neighbour, NeighbourProfile, NeighbourSize, Personality, Specialty } from './state';

const N = balance.neighbours;
const PERSONALITIES: Personality[] = ['proud', 'busy', 'thrifty', 'welcoming', 'quiet'];
const NAMES = data.names as Partial<Record<Culture, { first: string[]; last: string[] }>>;

/** The three a village saved before neighbours were generated already traded with. */
export const LEGACY_NEIGHBOURS: NeighbourProfile[] = [
  { name: 'The Hungarian village over the hill', culture: 'hungarian', specialty: 'food', personality: 'welcoming', size: 'large' },
  { name: 'The Romanian village down the valley', culture: 'romanian', specialty: 'wood', personality: 'quiet', size: 'large' },
  { name: 'The Saxon market town', culture: 'saxon', specialty: 'stone', personality: 'thrifty', size: 'large' },
];

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

/** A key of `weights`, each as likely as its share. */
function weighted<K extends string>(rng: () => number, weights: Partial<Record<K, number>>): K {
  const entries = Object.entries(weights) as [K, number][];
  let at = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) {
    at -= w;
    if (at < 0) return key;
  }
  return entries[entries.length - 1][0];
}

/** The neighbours of a village in `location`. Draws from its own stream, so the village's random draws are not shifted. */
export function generateNeighbours(seed: number, location: string): NeighbourProfile[] {
  const rng = createRng(seed + 211);
  const cultures = (N.cultures as Record<string, Partial<Record<Culture, number>>>)[location];
  const count = N.count.min + Math.floor(rng() * (N.count.max - N.count.min + 1));
  const taken = new Set<string>();
  return Array.from({ length: count }, () => {
    const culture = weighted(rng, cultures);
    const parts = NAMES[culture]!;
    let name: string;
    do name = pick(rng, parts.first) + pick(rng, parts.last);
    while (taken.has(name));
    taken.add(name);
    return {
      name,
      culture,
      specialty: pick(rng, N.specialties as Specialty[]),
      personality: pick(rng, PERSONALITIES),
      size: weighted<NeighbourSize>(rng, N.sizes),
    };
  });
}

/** A neighbour with no spot yet, far off the map so that it is in nobody's way (`placeNeighbours` gives it one). */
export const unplaced = (n: NeighbourProfile): Neighbour => ({ ...n, x: -999, y: -999, radius: N.radius[n.size] });

/**
 * How many of each good each neighbour trades on one market day. The map's total is the same however many
 * neighbours it has: each trades one lot, and the spare lots go to the biggest, up to `market.limitPerGood` each.
 */
export function tradeLimits(neighbours: NeighbourProfile[]): number[] {
  const rank: Record<NeighbourSize, number> = { small: 0, middling: 1, large: 2 };
  const bySize = neighbours.map((_, i) => i).sort((a, b) => rank[neighbours[b].size] - rank[neighbours[a].size]);
  const lots = neighbours.map(() => 1);
  let spare = N.marketLots - neighbours.length;
  const most = balance.market.limitPerGood / N.lot;
  for (const i of bySize) {
    const extra = Math.max(0, Math.min(spare, most - 1));
    lots[i] += extra;
    spare -= extra;
  }
  return lots.map((n) => n * N.lot);
}
