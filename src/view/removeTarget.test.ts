import { addBuilding, markPlot } from '../sim/building';
import type { GameNode } from '../sim/nodes';
import { createFullVillage } from '../sim/state';
import { drawPath } from '../sim/paths';
import { finishedBridge } from '../sim/testing/bridge';
import { bareWorld } from '../sim/testing/testPose';
import { removeSpot, removeTarget } from './removeTarget';

describe('removeTarget', () => {
  const village = () => {
    const s = createFullVillage();
    expect(markPlot(s, 21.5, 12.9)).toBeNull();
    return s;
  };

  it('picks a path by its distance from the ground point, not by a grid square', () => {
    const s = village();
    const [path] = s.map.paths;
    expect(removeTarget(s, 24.4, 13.9)).toEqual({ type: 'removePath', pathId: path.id });
  });

  it('picks an empty plot by the plot box, before the path beside it', () => {
    const s = village();
    const plot = s.plots[s.plots.length - 1];
    expect(removeTarget(s, plot.x, plot.y)).toEqual({ type: 'removePlot', plotId: plot.id });
  });

  it('picks an unfinished building site inside its rotated box', () => {
    const s = village();
    const site = addBuilding(s, 'storehouse', { x: 20, y: 20, rot: Math.PI / 4 }, {});
    // Inside the turned box near a corner that an unturned box would miss.
    const along = site.w / 2 - 0.05;
    const p: [number, number] = [20 + along * Math.cos(Math.PI / 4), 20 + along * Math.sin(Math.PI / 4)];
    expect(removeTarget(s, p[0], p[1])).toEqual({ type: 'cancelSite', buildingId: site.id });
    // Outside the turned box, though inside its unturned bounding square.
    const corner = site.w / 2 - 0.02;
    expect(removeTarget(s, 20 + corner, 20 + corner)).toBeNull();
  });

  it('picks a path on a bridge before the bridge, which cannot go first', () => {
    const s = bareWorld();
    const points = Array.from({ length: 81 }, (_, i): [number, number] => [40, i / 2]);
    s.map.streams = [{ kind: 'river', points, widths: points.map(() => 5), levels: points.map(() => -0.2) }];
    const b = finishedBridge(s, 40, 20);
    expect(drawPath(s, [[34, 20], [46, 20]])).toBeNull();
    expect(removeTarget(s, 40, 20)).toEqual({ type: 'removePath', pathId: s.map.paths[0].id });
    s.map.paths = [];
    expect(removeTarget(s, 40, 20)).toEqual({ type: 'removeBridge', buildingId: b.id });
  });

  it('finds nothing in open country', () => {
    expect(removeTarget(village(), 3, 3)).toBeNull();
  });

  const bush: GameNode = { id: 9000, kind: 'bush', x: 3, y: 3, amount: 5 };

  it('picks a berry bush, but not a stone or a bush still under the fog', () => {
    const s = village();
    s.explored = s.explored.map(() => 1);
    s.nodes = [bush, { id: 9001, kind: 'stone', x: 6, y: 3, amount: 5 }];
    expect(removeTarget(s, 3.2, 3)).toEqual({ type: 'clearBush', id: 9000 });
    expect(removeTarget(s, 3.8, 3)).toBeNull();
    expect(removeTarget(s, 6, 3)).toBeNull();
    s.explored = s.explored.map(() => 0);
    expect(removeTarget(s, 3.2, 3)).toBeNull();
  });

  it('takes a click on the leaves for the bush, not for the ground seen behind them', () => {
    const s = village();
    s.nodes = [bush, { id: 9001, kind: 'stone', x: 6, y: 3, amount: 5 }];
    expect(removeSpot(s, 9000, [3, 2])).toEqual([3, 3]);
    expect(removeSpot(s, 9001, [6, 2])).toEqual([6, 2]);
    expect(removeSpot(s, undefined, [3, 2])).toEqual([3, 2]);
  });
});
