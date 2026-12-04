import { bankPoint, distanceToRegion, inRegion } from './world';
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

describe('bankPoint', () => {
  it('is on dry land just beyond a vertex of the region, away from its centre', () => {
    const r = map.regions[0];
    const [x, y] = bankPoint(r, 0, 0.3);
    expect(inRegion(map, 'pond', x, y)).toBe(false);
    expect(x).toBeLessThan(2);
    expect(y).toBeLessThan(2);
    expect(distanceToRegion(map, 'pond', x, y)).toBeLessThan(0.6);
  });
});
