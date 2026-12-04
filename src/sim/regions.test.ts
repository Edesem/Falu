import { describe, expect, it } from 'vitest';
import { blobPolygon, chaikin, maskToPolygons, type Point } from './regions';

function area(p: Point[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function contains(p: Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function maskOf(w: number, h: number, on: (x: number, y: number) => boolean): boolean[] {
  const m: boolean[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m.push(on(x, y));
  return m;
}

describe('blobPolygon', () => {
  it('makes n vertices with area close to an ellipse at wobble 0, counter-clockwise', () => {
    const p = blobPolygon({ cx: 10, cy: 8, rx: 5, ry: 3, wobble: 0 }, () => 0.7, 32);
    expect(p).toHaveLength(32);
    expect(area(p)).toBeGreaterThan(0);
    expect(Math.abs(area(p) / (Math.PI * 5 * 3) - 1)).toBeLessThan(0.15);
  });

  it('pushes the rim by wobble times noise', () => {
    const p = blobPolygon({ cx: 0, cy: 0, rx: 4, ry: 4, wobble: 0.5 }, () => 1, 8);
    for (const [x, y] of p) expect(Math.hypot(x, y)).toBeCloseTo(6, 6);
  });
});

describe('maskToPolygons', () => {
  it('wraps a 3x2 block in one polygon holding every cell centre', () => {
    const mask = maskOf(6, 5, (x, y) => x >= 1 && x <= 3 && y >= 1 && y <= 2);
    const polys = maskToPolygons(mask, 6, 5);
    expect(polys).toHaveLength(1);
    expect(area(polys[0])).toBeCloseTo(6, 6);
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 6; x++) expect(contains(polys[0], [x + 0.5, y + 0.5])).toBe(mask[y * 6 + x]);
  });

  it('gives two polygons for two separate blobs', () => {
    const mask = maskOf(8, 3, (x) => x <= 1 || x >= 5);
    expect(maskToPolygons(mask, 8, 3)).toHaveLength(2);
  });

  it('returns the outer ring of a block with a hole and ignores the hole', () => {
    const mask = maskOf(5, 5, (x, y) => x >= 1 && x <= 3 && y >= 1 && y <= 3 && !(x === 2 && y === 2));
    const polys = maskToPolygons(mask, 5, 5);
    expect(polys).toHaveLength(1);
    expect(area(polys[0])).toBeCloseTo(9, 6);
  });

  it('returns nothing for an empty mask', () => {
    expect(maskToPolygons([false, false], 2, 1)).toEqual([]);
  });
});

describe('chaikin', () => {
  it('keeps a polygon counter-clockwise and grows the vertex count', () => {
    const sq: Point[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    const s = chaikin(sq, 2);
    expect(s).toHaveLength(16);
    expect(area(s)).toBeGreaterThan(0);
    expect(area(s)).toBeLessThan(16);
    expect(s.some((p) => p[0] === s[0][0] && p[1] === s[0][1] && p !== s[0])).toBe(false);
  });

  it('is the identity for zero rounds', () => {
    const sq: Point[] = [[0, 0], [1, 0], [1, 1]];
    expect(chaikin(sq, 0)).toEqual(sq);
  });
});
