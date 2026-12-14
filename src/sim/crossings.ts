import type { GameMap } from './map';
import { pathSamples } from './paths';
import { nearestOnStream, streamDistance } from './streams';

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
}

/** Every place a street runs through a stream, found along the streets' samples. */
export function pathCrossings(map: Pick<GameMap, 'paths' | 'streams'>): Crossing[] {
  const out: Crossing[] = [];
  for (const path of map.paths)
    for (const stream of map.streams ?? []) {
      const line = pathSamples(path);
      let entry: [number, number] | undefined;
      for (let i = 0; i < line.length; i++) {
        const [x, y] = line[i];
        const wet = streamDistance(stream, x, y, 0) < 0;
        if (wet && !entry) entry = i ? line[i - 1] : line[i];
        if (!wet && entry) {
          const exit = line[i];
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
          });
          entry = undefined;
        }
      }
    }
  return out;
}
