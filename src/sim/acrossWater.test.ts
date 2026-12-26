import { addPlot, moveProblem, placementProblem } from './building';
import { planField } from './fieldWork';
import type { GameState } from './state';
import { bareWorld } from './testing/testPose';

/** A bare world with the barn at (20, 40) and a river from edge to edge at x = 40. */
function split(): GameState {
  const s = bareWorld();
  const points = Array.from({ length: s.map.height + 1 }, (_, y): [number, number] => [40, y]);
  s.map.streams = [{ kind: 'river', points, widths: points.map(() => 5), levels: points.map(() => -0.3) }];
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

  it('is allowed once a laid path bridges the river', () => {
    const s = split();
    s.map.paths = [{ id: 1, points: [[34, 30], [46, 30]], width: 1 }];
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
