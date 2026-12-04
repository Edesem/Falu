import { addBuilding, markPlot } from '../sim/building';
import { createFullVillage } from '../sim/state';
import { removeTarget } from './removeTarget';

describe('removeTarget', () => {
  const village = () => {
    const s = createFullVillage();
    expect(markPlot(s, 22.5, 12.9)).toBeNull();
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

  it('finds nothing in open country', () => {
    expect(removeTarget(village(), 3, 3)).toBeNull();
  });
});
