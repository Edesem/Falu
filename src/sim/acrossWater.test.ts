import { addPlot, hasSpot, moveProblem, placementProblem } from './building';
import { addBridge, planBridge } from './bridges';
import { markBuilt } from './orders';
import { finishedBridge } from './testing/bridge';
import { isExplored, lookRound } from './fog';
import { erasePaths, removePath } from './paths';
import { planField } from './fieldWork';
import type { GameState } from './state';
import { bareWorld } from './testing/testPose';

/** A bare world with the barn at (20, 40) and a river from edge to edge at x = 40. */
function split(kind: 'river' | 'creek' = 'river'): GameState {
  const s = bareWorld();
  const points = Array.from({ length: s.map.height + 1 }, (_, y): [number, number] => [40, y]);
  s.map.streams = [{ kind, points, widths: points.map(() => 5), levels: points.map(() => -0.3) }];
  s.buildings = [
    { id: 9001, kind: 'villageHall', x: 20, y: 40, rot: 0, w: 4, h: 3, progress: 1, required: 1, done: true },
    { id: 9002, kind: 'storehouse', x: 20, y: 50, rot: 0, w: 3, h: 2, progress: 1, required: 1, done: true },
  ];
  s.nodes = [];
  Object.assign(s.resources, { wood: 900, stone: 900, clay: 900, reed: 900 });
  return s;
}
const NEEDS = /bridge/;
const square: [number, number][] = [[55, 40], [61, 40], [61, 46], [55, 46]];

describe('building across water', () => {
  it('is refused on the far bank of a river with no bridge, and allowed on the near one', () => {
    const s = split();
    expect(placementProblem(s, 'storehouse', { x: 60, y: 40, rot: 0 })).toMatch(NEEDS);
    expect(placementProblem(s, 'storehouse', { x: 28, y: 40, rot: 0 })).toBeNull();
  });

  it('is allowed once a bridge stands over the river', () => {
    const s = split();
    // A path run into the river (an old one) is no way over it.
    s.map.paths = [{ id: 1, points: [[34, 30], [46, 30]], width: 1 }];
    expect(placementProblem(s, 'storehouse', { x: 60, y: 40, rot: 0 })).toMatch(NEEDS);
    finishedBridge(s, 40, 30);
    expect(placementProblem(s, 'storehouse', { x: 60, y: 40, rot: 0 })).toBeNull();
  });

  it('is refused for fields, moved buildings and house plots too', () => {
    const s = split();
    expect(planField(s, square)).toMatchObject({ problem: expect.stringMatching(NEEDS) });
    expect(moveProblem(s, 9002, { x: 60, y: 40, rot: 0 })).toMatch(NEEDS);
    s.map.paths = [{ id: 1, points: [[55, 30], [70, 30]], width: 1 }];
    expect(addPlot(s, { x: 62, y: 31.9, rot: 0, w: 2, h: 2.5 }, 1)).toMatch(NEEDS);
  });

  it('never blocks a village that has no barn to walk from', () => {
    const s = split();
    s.buildings = [];
    expect(placementProblem(s, 'storehouse', { x: 60, y: 40, rot: 0 })).toBeNull();
  });
});

describe('a ford something depends on', () => {
  const settled = () => {
    const s = split('creek');
    s.map.paths = [
      { id: 1, points: [[34, 30], [46, 30]], width: 1 },
      // The barn's own street: it must stand beside one.
      { id: 9, points: [[15, 42.5], [25, 42.5]], width: 1 },
    ];
    // The hut needs no street beside it, so only the water speaks for the ford.
    s.buildings = s.buildings.filter((b) => b.kind === 'villageHall');
    s.buildings.push({ id: 9003, kind: 'woodcutterHut', x: 60, y: 40, rot: 0, w: 3, h: 2, progress: 1, required: 1, done: true });
    return s;
  };

  it('cannot be removed or erased while it is the only way to a building', () => {
    const s = settled();
    expect(removePath(s, 1)).toMatch(/crossing/);
    expect(erasePaths(s, [{ trail: [[40, 30], [41, 30]], radius: 1 }])).toMatch(/crossing/);
    expect(s.map.paths).toHaveLength(2);
  });

  it('can be removed when there is another, or nothing beyond it', () => {
    const s = settled();
    s.map.paths.push({ id: 2, points: [[34, 60], [46, 60]], width: 1 });
    expect(removePath(s, 1)).toBeNull();
    s.buildings.pop();
    expect(removePath(s, 2)).toBeNull();
  });
});

describe('the build menu', () => {
  it('looks again once a bridge site has become a bridge', () => {
    const s = split();
    // The only ground seen is over the river.
    const cols = Math.ceil(s.map.width / 2.5);
    s.explored = s.explored.map((_, i) => ((i % cols) * 2.5 > 46 ? 1 : 0));
    const site = addBridge(s, planBridge(s, 40, 30, 0).box);
    expect(hasSpot(s, 'storehouse')).toBe(false);
    markBuilt(s, site);
    expect(hasSpot(s, 'storehouse')).toBe(true);
  });
});

describe('looking over a river', () => {
  it('shows the other bank to whoever stands on this one, so that it can be bridged', () => {
    const s = split();
    s.map.streams![0].widths = s.map.streams![0].widths.map(() => 7);
    s.explored = s.explored.map(() => 0);
    lookRound(s, 36, 20);
    for (const x of [38, 40, 42, 44, 45]) expect(isExplored(s, x, 20)).toBe(true);
    expect(isExplored(s, 52, 20)).toBe(false);
  });

  it('shows no more than before away from the water', () => {
    const s = split();
    s.explored = s.explored.map(() => 0);
    lookRound(s, 15, 20);
    expect(isExplored(s, 23, 20)).toBe(false);
  });
});
