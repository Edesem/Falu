import type { GameState } from '../state';

/** Puts a river all round a point, so nobody can walk there until it is bridged. */
export function ringRiver(s: GameState, x: number, y: number, radius = 3): void {
  const points = Array.from({ length: 41 }, (_, i): [number, number] => [x + Math.cos((i / 20) * Math.PI) * radius, y + Math.sin((i / 20) * Math.PI) * radius]);
  s.map.streams = [...(s.map.streams ?? []), { kind: 'river', points, widths: points.map(() => 1.5), levels: points.map(() => 0) }];
}
