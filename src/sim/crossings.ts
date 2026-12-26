import balance from './balance.json';
import type { BridgeDeck, GameMap, Stream } from './map';
import { laidSamples } from './paths';
import { nearestOnStream, segmentCrossesStream, streamDistance } from './streams';
import { terrainHeight } from './terrain';

/** Where a river can be crossed (a bridge the village built, see `bridges.ts`) or a street crosses a creek (stepping stones in a ford). */
export interface Crossing {
  kind: 'bridge' | 'ford';
  /** The middle of the crossing, in world units. */
  x: number;
  y: number;
  /** The way over it, in radians (atan2 of its y over its x). */
  angle: number;
  /** How far it goes through or over the water, from bank to bank. */
  length: number;
  /** The water's width and surface height there. */
  width: number;
  level: number;
  /** How wide the way over it is: the path's width, or a bridge's between its rails. */
  pathWidth: number;
}

/** Every place a line runs through a stream and out on its other side, found along its samples. */
export function streamCrossings(line: readonly [number, number][], stream: Stream, pathWidth: number): Crossing[] {
  const out: Crossing[] = [];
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
      pathWidth,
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
  return out;
}

/** A bridge's deck as a crossing: over the river it lies nearest to. */
export function deckCrossing(map: Pick<GameMap, 'streams'>, deck: Pick<BridgeDeck, 'x' | 'y' | 'rot' | 'w' | 'h'>): Crossing {
  const river = (map.streams ?? [])
    .filter((s) => s.kind === 'river')
    .map((s) => nearestOnStream(s, deck.x, deck.y))
    .reduce<ReturnType<typeof nearestOnStream> | undefined>((best, n) => (best && best.dist <= n.dist ? best : n), undefined);
  return { kind: 'bridge', x: deck.x, y: deck.y, angle: deck.rot, length: deck.w - 2 * D.over, width: (river?.half ?? 0) * 2, level: river?.level ?? 0, pathWidth: deck.h - D.rails };
}

/** Every way over the water: the finished bridges, and the fords where a paved path runs through a creek. A path makes no way over a river by itself. */
export function pathCrossings(map: Pick<GameMap, 'paths' | 'streams' | 'bridges'>): Crossing[] {
  const creeks = (map.streams ?? []).filter((s) => s.kind === 'creek');
  return [
    ...(map.bridges ?? []).map((deck) => deckCrossing(map, deck)),
    ...map.paths.flatMap((path) => creeks.flatMap((creek) => streamCrossings(laidSamples(path), creek, path.width))),
  ];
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
