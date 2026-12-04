import balance from './balance.json';
import { obbOverlap, obbCorners } from './geom';
import { clearPlotsOfPaths } from './legacy';
import { placementProblem, plotHousePose } from './building';
import { bareWorld } from './testing/testPose';
import type { Plot } from './map';

const need = balance.paths.width / 2 + balance.placement.pathClearance;

/** A path along y = 10 and a plot standing straight back from it whose front is `closer` too near the path. */
function setup() {
  const s = bareWorld();
  s.map.paths = [{ id: 1, points: [[10, 10], [20, 10]], width: balance.paths.width }];
  const plot = (id: number, x: number, h: number, y0: number): Plot => ({
    id, x, y: y0 + h / 2, rot: 0, w: balance.placement.plot.width, h, pathId: 1,
  });
  return { s, plot };
}

describe('old plots too close to a path', () => {
  it('drops a plot that cannot be pushed back and would be left shallower than a house', () => {
    const { s, plot } = setup();
    const near = plot(1, 15, 1, 10 + need - 0.3); // front 0.3 too close
    const behind = plot(2, 15, 3, near.y + near.h / 2 + balance.placement.gap); // right behind it, so no room to push
    const out = clearPlotsOfPaths(s, [near, behind]);
    expect(out.map((p) => p.id)).toEqual([2]);
  });

  it('shortens a deep plot that cannot be pushed back, leaving room for a house, and compares with adjusted neighbours', () => {
    const { s, plot } = setup();
    const near = plot(1, 15, 3, 10 + need - 0.3);
    const behind = plot(2, 15, 3, near.y + near.h / 2 + balance.placement.gap);
    const out = clearPlotsOfPaths(s, [near, behind]);
    expect(out).toHaveLength(2);
    s.plots = out;
    for (const p of out) {
      expect(p.h).toBeGreaterThanOrEqual(1);
      expect(placementProblem(s, 'house', plotHousePose(p, 'house'))).toBeNull();
    }
    expect(obbOverlap(out[0], out[1], balance.placement.gap)).toBe(false);
    for (const p of out) expect(obbCorners(p).every(([, y]) => y <= s.map.height)).toBe(true);
  });
});
