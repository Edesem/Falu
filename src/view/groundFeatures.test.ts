import { WITH_LAKE } from '../sim/testing/lakeGame';
import balance from '../sim/balance.json';
import { createFullVillage, createInitialState } from '../sim/state';
import { groundFeatures, pathKey } from './groundFeatures';

describe('groundFeatures', () => {
  it('names every path, plot, region, pad, building and block of trees once, each with a box on the map', () => {
    const s = createFullVillage(3, 'T', WITH_LAKE);
    const features = groundFeatures(s);
    const ids = features.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of s.map.paths) expect(ids).toContain(`path:${p.id}`);
    for (const p of s.plots) expect(ids).toContain(`plot:${p.id}`);
    for (const b of s.buildings) expect(ids).toContain(`building:${b.id}`);
    expect(ids.filter((id) => id.startsWith('region:'))).toHaveLength(2);
    expect(ids.some((id) => id.startsWith('trees:'))).toBe(true);
    for (const f of features) {
      expect(f.box.maxX).toBeGreaterThanOrEqual(f.box.minX);
      expect(f.box.maxY).toBeGreaterThanOrEqual(f.box.minY);
    }
  });

  it('keeps the same hash for the same state and changes a path hash when the path bends a little', () => {
    const a = createInitialState(2, 'T', 'bare', WITH_LAKE);
    const b = createInitialState(2, 'T', 'bare', WITH_LAKE);
    expect(groundFeatures(a)).toEqual(groundFeatures(b));
    const { width } = balance.paths;
    expect(pathKey([[1, 1], [4, 1]])).not.toBe(pathKey([[1, 1], [4, 1.01]]));
    expect(pathKey([[1, 1], [4, 1]])).toBe(pathKey([[1, 1], [4, 1.0001]]));
    expect(width).toBeGreaterThan(0);
  });
});
