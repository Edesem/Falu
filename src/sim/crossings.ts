import balance from './balance.json';
import type { GameMap } from './map';
import { laidSamples } from './paths';
import { nearestOnStream, segmentCrossesStream, streamDistance } from './streams';
import { terrainHeight } from './terrain';

/** Where a street crosses a river (a plank bridge) or a creek (stepping stones in a ford). */
export interface Crossing {
  kind: 'bridge' | 'ford';
  /** The middle of the crossing, in world units. */
  x: number;
  y: number;
  /** The street's direction there, in radians (atan2 of its y over its x). */
  angle: number;
  /** How far the street runs through the water, from bank to bank. */
  length: number;
  /** The water's width and surface height there. */
  width: number;
  level: number;
  /** How wide the path crossing it is. */
  pathWidth: number;
}

/** Every place a street runs through a stream, found along the streets' samples. */
export function pathCrossings(map: Pick<GameMap, 'paths' | 'streams'>): Crossing[] {
  const out: Crossing[] = [];
  for (const path of map.paths) {
    const line = laidSamples(path);
    for (const stream of map.streams ?? []) {
      const add = (entry: [number, number], exit: [number, number]) => {
        const cx = (entry[0] + exit[0]) / 2;
        const cy = (entry[1] + exit[1]) / 2;
        const near = nearestOnStream(stream, cx, cy);
        out.push({
          kind: stream.kind === 'river' ? 'bridge' : 'ford',
          x: cx,
          y: cy,
          angle: Math.atan2(exit[1] - entry[1], exit[0] - entry[0]),
          length: Math.hypot(exit[0] - entry[0], exit[1] - entry[1]),
          width: near.half * 2,
          level: near.level,
          pathWidth: path.width,
        });
      };
      let from = -1;
      for (let i = 0; i < line.length; i++) {
        const wet = streamDistance(stream, line[i][0], line[i][1], 0) < 0;
        if (wet && from < 0) from = Math.max(0, i - 1);
        if (!wet && from >= 0) {
          // A stretch that goes in and comes out on the same side is not a crossing.
          if (line.slice(from, i + 1).some((p, k, w) => k && segmentCrossesStream(stream, w[k - 1], p))) add(line[from], line[i]);
          from = -1;
        } else if (!wet && from < 0 && i && segmentCrossesStream(stream, line[i - 1], line[i])) {
          // A narrow creek can fall between two samples, both dry.
          add(line[i - 1], line[i]);
        }
      }
    }
  }
  return out;
}

const D = balance.paths.deck;

/** How long a bridge or ford is from end to end: it reaches past the water on to both banks. */
export const deckSpan = (c: Crossing) => c.length + 2 * (c.kind === 'bridge' ? D.over : 0);

/**
 * The height of what is walked on, by how far along a crossing from its middle. A bridge springs from the ground at
 * both its ends and arches clear of the water; a ford's stones just show above it.
 */
export function deckProfile(map: GameMap, c: Crossing): (along: number) => number {
  if (c.kind === 'ford') return () => c.level + D.ford;
  const half = deckSpan(c) / 2;
  const ground = (side: number) => terrainHeight(map, c.x + Math.cos(c.angle) * half * side, c.y + Math.sin(c.angle) * half * side);
  const [from, to] = [ground(-1), ground(1)];
  const rise = Math.max(D.arch, c.level + D.clear - (from + to) / 2);
  return (along) => {
    const t = Math.min(1, Math.max(0, along / (2 * half) + 0.5));
    return from + (to - from) * t + rise * 4 * t * (1 - t) + D.thick;
  };
}

/** The height someone stands at: the ground, or the deck of a bridge or the stones of a ford over it. `crossings` are the map's (see `crossingsOf`). */
export function standHeight(map: GameMap, crossings: readonly Crossing[], x: number, y: number): number {
  let h = terrainHeight(map, x, y);
  for (const c of crossings) {
    const dx = x - c.x;
    const dy = y - c.y;
    const half = deckSpan(c) / 2;
    if (Math.abs(dx) > half + c.pathWidth || Math.abs(dy) > half + c.pathWidth) continue;
    const along = dx * Math.cos(c.angle) + dy * Math.sin(c.angle);
    const across = -dx * Math.sin(c.angle) + dy * Math.cos(c.angle);
    if (Math.abs(along) <= half && Math.abs(across) <= c.pathWidth / 2 + D.side) h = Math.max(h, deckProfile(map, c)(along));
  }
  return h;
}
