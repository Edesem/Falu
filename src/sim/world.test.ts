import { distanceToRegion, inRegion } from './world';
import type { GameMap } from './map';

const square: [number, number][] = [
  [2, 2],
  [6, 2],
  [6, 6],
  [2, 6],
];
const map = { regions: [{ kind: 'pond', points: square }] } as unknown as Pick<GameMap, 'regions'>;

describe('region queries', () => {
  it('inRegion is true inside a region of that kind only', () => {
    expect(inRegion(map, 'pond', 4, 4)).toBe(true);
    expect(inRegion(map, 'pond', 7, 4)).toBe(false);
    expect(inRegion(map, 'clay', 4, 4)).toBe(false);
  });

  it('distanceToRegion is negative inside, positive outside and Infinity with no such region', () => {
    expect(distanceToRegion(map, 'pond', 4, 4)).toBeCloseTo(-2);
    expect(distanceToRegion(map, 'pond', 4, 3)).toBeCloseTo(-1);
    expect(distanceToRegion(map, 'pond', 9, 4)).toBeCloseTo(3);
    expect(distanceToRegion(map, 'pond', 9, 9)).toBeCloseTo(Math.hypot(3, 3));
    expect(distanceToRegion(map, 'clay', 4, 4)).toBe(Infinity);
  });
});
