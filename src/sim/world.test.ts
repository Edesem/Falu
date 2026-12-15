import { bankPoint, distanceToRegion, inRegion, nearRegion, isOpenGround, obstaclesOverlapping, treesNear } from './world';
import { createInitialState } from './state';
import { addBuilding, markPlot } from './building';
import { applyCommand } from './commands';
import { bareWorld } from './testing/testPose';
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

describe('ground queries', () => {
  const stage = () => {
    const s = bareWorld();
    expect(applyCommand(s, { type: 'drawPath', points: [[8, 16], [22, 16]] })).toBeNull();
    expect(markPlot(s, 15, 16.8)).toBeNull();
    addBuilding(s, 'field', { x: 15, y: 25, rot: 0 }, { done: true });
    return s;
  };

  it('isOpenGround is false on a path, a plot, a building and in the pond, and true on open meadow', () => {
    const s = stage();
    expect(isOpenGround(s, 15, 16)).toBe(false);
    expect(isOpenGround(s, s.plots[0].x, s.plots[0].y)).toBe(false);
    expect(isOpenGround(s, 15, 25)).toBe(false);
    expect(isOpenGround(s, 4, 4)).toBe(false);
    expect(isOpenGround(s, 26, 20)).toBe(false);
    expect(isOpenGround(s, 12, 8)).toBe(true);
    expect(isOpenGround(s, -1, 8)).toBe(false);
  });

  it('isOpenGround is false under a tree', () => {
    const s = stage();
    s.nodes = [{ id: 1, kind: 'tree', x: 12, y: 8, amount: 30 }];
    expect(isOpenGround(s, 12.2, 8)).toBe(false);
    expect(isOpenGround(s, 14, 8)).toBe(true);
  });

  it('treesNear lists the tree nodes within the radius', () => {
    const s = stage();
    s.nodes = [
      { id: 1, kind: 'tree', x: 12, y: 8, amount: 30 },
      { id: 2, kind: 'tree', x: 13, y: 8, amount: 30 },
      { id: 3, kind: 'stone', x: 12, y: 8.5, amount: 5 },
    ];
    expect(treesNear(s, 12, 8, 0.5).map((n) => n.id)).toEqual([1]);
    expect(treesNear(s, 12, 8, 1.5).map((n) => n.id)).toEqual([1, 2]);
  });

  it('obstaclesOverlapping finds the plots and buildings a box overlaps', () => {
    const s = stage();
    expect(obstaclesOverlapping(s, { x: 15, y: 25, rot: 0, w: 1, h: 1 }).map((o) => o.kind)).toEqual(['building']);
    expect(obstaclesOverlapping(s, { x: s.plots[0].x, y: s.plots[0].y, rot: 0, w: 1, h: 1 }).map((o) => o.kind)).toEqual(['plot']);
    expect(obstaclesOverlapping(s, { x: 5, y: 12, rot: 0, w: 1, h: 1 })).toEqual([]);
  });
});

describe('nearRegion', () => {
  it('agrees with distanceToRegion <= r everywhere on generated maps, for ponds and clay', () => {
    for (const seed of [1, 4, 9]) {
      const { map } = createInitialState(seed);
      for (let y = -2; y < map.height + 2; y += 0.7)
        for (let x = -2; x < map.width + 2; x += 0.7)
          for (const kind of ['pond', 'clay'] as const)
            for (const r of [0, 0.5, 2.5])
              if (nearRegion(map, kind, x, y, r) !== distanceToRegion(map, kind, x, y) <= r) throw new Error(`${kind} r=${r} at ${x},${y} (seed ${seed})`);
    }
  });

  it('is false when the map has no region of the kind', () => {
    expect(nearRegion({ regions: [] }, 'pond', 1, 1, 100)).toBe(false);
  });
});
