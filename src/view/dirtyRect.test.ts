import balance from '../sim/balance.json';
import { createInitialState } from '../sim/state';
import { aabbOfObb } from '../sim/geom';
import { pathSamples } from '../sim/paths';
import { dirtyRect } from './dirtyRect';
import { groundFeatures, groundSignature } from './groundFeatures';

const { width, softEdge } = balance.paths;
const MARGIN = softEdge + 1;

function stage() {
  const s = createInitialState(2);
  s.map.paths = [{ id: 1, points: [[10.5, 10.5], [14.5, 10.5]], width }];
  return s;
}

describe('which part of the ground to repaint', () => {
  it('repaints nothing when no feature changed', () => {
    const s = stage();
    expect(dirtyRect(groundFeatures(s), groundFeatures(s))).toBeNull();
    expect(dirtyRect(groundFeatures(s), groundFeatures(structuredClone(s)))).toBeNull();
  });

  it('repaints only the new path with the soft edge and a unit around it', () => {
    const s = stage();
    const before = groundFeatures(s);
    const points: [number, number][] = [[20.5, 20.5], [24.5, 21.5]];
    s.map.paths.push({ id: 2, points, width });
    const line = pathSamples(s.map.paths[1]);
    const xs = line.map((p) => p[0]);
    const ys = line.map((p) => p[1]);
    const rect = dirtyRect(before, groundFeatures(s))!;
    expect(rect.minX).toBeCloseTo(Math.min(...xs) - width / 2 - MARGIN, 6);
    expect(rect.maxX).toBeCloseTo(Math.max(...xs) + width / 2 + MARGIN, 6);
    expect(rect.minY).toBeCloseTo(Math.min(...ys) - width / 2 - MARGIN, 6);
    expect(rect.maxY).toBeCloseTo(Math.max(...ys) + width / 2 + MARGIN, 6);
  });

  it('covers where a path was as well as where it is when it bends or goes', () => {
    const s = stage();
    const before = groundFeatures(s);
    s.map.paths[0] = { ...s.map.paths[0], points: [[10.5, 10.5], [14.5, 12.5]] };
    const bent = dirtyRect(before, groundFeatures(s))!;
    expect(bent.minX).toBeLessThanOrEqual(10.5 - width / 2 - MARGIN + 1e-9);
    expect(bent.maxY).toBeGreaterThanOrEqual(12.5 + width / 2 + MARGIN - 1e-9);
    s.map.paths = [];
    const gone = dirtyRect(before, groundFeatures(s))!;
    expect(gone.maxX).toBeCloseTo(14.5 + width / 2 + MARGIN, 6);
    expect(gone.minY).toBeCloseTo(10.5 - width / 2 - MARGIN, 6);
  });

  it('is the union when two features changed, and a plot box counts', () => {
    const s = stage();
    const before = groundFeatures(s);
    s.plots.push({ id: 900, x: 30, y: 5, rot: 0.4, w: 1.2, h: 3, pathId: 1 });
    s.map.paths.push({ id: 2, points: [[2.5, 20.5], [4.5, 20.5]], width });
    const rect = dirtyRect(before, groundFeatures(s))!;
    const plot = aabbOfObb(s.plots[s.plots.length - 1]);
    expect(rect.minX).toBeLessThanOrEqual(2.5 - width / 2 - MARGIN + 1e-9);
    expect(rect.maxX).toBeGreaterThanOrEqual(plot.maxX + MARGIN - 1e-9);
    expect(rect.minY).toBeLessThanOrEqual(plot.minY - MARGIN + 1e-9);
    expect(rect.maxY).toBeGreaterThanOrEqual(20.5 + width / 2 + MARGIN - 1e-9);
  });

  it('notices a tree appearing or disappearing', () => {
    const s = stage();
    const before = groundFeatures(s);
    s.nodes.push({ id: 7777, kind: 'tree', x: 5.2, y: 6.1, amount: 30 });
    const rect = dirtyRect(before, groundFeatures(s))!;
    expect(rect.minX).toBeLessThan(5.2);
    expect(rect.maxX).toBeGreaterThan(5.2);
    expect(rect.maxY - rect.minY).toBeLessThan(12);
  });
});

describe('groundSignature', () => {
  it('changes when a path bends a little, and by season', () => {
    const a = stage();
    const b = stage();
    b.map.paths[0].points = [[10.5, 10.5], [14.5, 10.6]];
    expect(groundSignature(a, 'summer')).not.toBe(groundSignature(b, 'summer'));
    expect(groundSignature(a, 'summer')).toBe(groundSignature(a, 'summer'));
    expect(groundSignature(a, 'summer')).not.toBe(groundSignature(a, 'winter'));
  });
});
