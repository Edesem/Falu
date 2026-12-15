import { describe, expect, it } from 'vitest';
import { REGIONS } from '../sim/newGame';
import { GRID_H, GRID_W, LOCATIONS, RIVERS, REGION_LABELS, TERRAIN, decodeTerrain, toGrid } from './transylvaniaMap';

describe('decodeTerrain', () => {
  it('decodes run-length rows', () => {
    expect(Array.from(decodeTerrain('a2b1/c3'))).toEqual([0, 0, 1, 2, 2, 2]);
  });
  it('the shipped grid is 120 rows of 144 cells', () => {
    expect(GRID_W).toBe(144);
    expect(GRID_H).toBe(120);
    expect(TERRAIN.length).toBe(144 * 120);
  });
});

describe('projection', () => {
  it('maps the window corners to the grid corners', () => {
    expect(toGrid(47.95, 21.6)).toEqual([0, 0]);
    const [x, y] = toGrid(45.2, 26.4);
    expect(x).toBeCloseTo(144);
    expect(y).toBeCloseTo(120);
  });
});

describe('locations', () => {
  it('has one location per region pair', () => {
    expect(Object.keys(LOCATIONS).length).toBe(REGIONS.length);
    REGIONS.forEach((_, i) => expect(LOCATIONS[i]).toBeTruthy());
  });
  it('puts every location on land', () => {
    for (const l of Object.values(LOCATIONS)) {
      const [x, y] = toGrid(l.lat, l.lon);
      expect(TERRAIN[Math.floor(y) * GRID_W + Math.floor(x)]).toBeGreaterThanOrEqual(1);
    }
  });
  it('keeps locations at least 6 cells apart', () => {
    const pts = Object.values(LOCATIONS).map((l) => toGrid(l.lat, l.lon));
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])).toBeGreaterThanOrEqual(6);
  });
  it('has five region labels and five rivers', () => {
    expect(REGION_LABELS.length).toBe(5);
    expect(RIVERS.length).toBe(5);
  });
});
