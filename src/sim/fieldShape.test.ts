import {
  boxHitsShape,
  boxRound,
  cutShape,
  furrowDirection,
  inShape,
  joinShapes,
  ringsOf,
  shapeArea,
  shapeDistance,
  shapeProblem,
  tidyShape,
} from './fieldShape';
import type { Pt } from './geom';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const box = (x: number, y: number, w: number, h: number): Pt[][] => [rect(x, y, w, h)];

/** One shape with one ring and the given area, and no corner left on a straight edge. */
function single(shapes: Pt[][][] | null, area: number, rings = 1): Pt[][] {
  expect(shapes).not.toBeNull();
  expect(shapes).toHaveLength(1);
  const [s] = shapes!;
  expect(s).toHaveLength(rings);
  expect(shapeArea(s)).toBeCloseTo(area, 2);
  for (const ring of s) {
    for (let i = 0; i < ring.length; i++) {
      const [a, b, c] = [ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      expect(Math.abs(cross)).toBeGreaterThan(1e-6);
    }
  }
  return s;
}

describe('field shapes', () => {
  it('reads a plain box field as its four corners', () => {
    const rings = ringsOf({ x: 10, y: 10, rot: 0, w: 3, h: 3 });
    expect(rings).toHaveLength(1);
    expect(shapeArea(rings)).toBeCloseTo(9, 6);
    expect(ringsOf({ x: 0, y: 0, rot: 0, w: 1, h: 1, shape: box(5, 5, 1, 1) })).toEqual(box(5, 5, 1, 1));
  });

  it('measures the area without the holes, and knows what is inside', () => {
    const holed = [rect(0, 0, 6, 6), rect(2, 2, 2, 2)];
    expect(shapeArea(holed)).toBeCloseTo(32, 6);
    expect(inShape([1, 1], holed)).toBe(true);
    expect(inShape([3, 3], holed)).toBe(false);
    expect(shapeDistance([1, 3], holed)).toBeCloseTo(-1, 6);
    expect(shapeDistance([3, 3], holed)).toBeCloseTo(1, 6);
    expect(shapeDistance([8, 3], holed)).toBeCloseTo(2, 6);
  });

  it('finds the tight box along a furrow direction, and the direction of the longest edge', () => {
    const b = boxRound([rect(1, 2, 4, 2)], 0);
    expect(b).toMatchObject({ x: 3, y: 3, rot: 0, w: 4, h: 2 });
    const turned = boxRound([rect(1, 2, 4, 2)], Math.PI / 2);
    expect(turned.w).toBeCloseTo(2, 2);
    expect(turned.h).toBeCloseTo(4, 2);
    expect(furrowDirection(rect(0, 0, 2, 5))).toBeCloseTo(Math.PI / 2, 6);
    expect(furrowDirection(rect(0, 0, 5, 2))).toBeCloseTo(0, 6);
  });

  it('tidies repeated and in-line corners and slivers away', () => {
    const messy: Pt[][] = [[[0, 0], [1, 0], [2, 0], [2, 0], [2, 2], [0, 2], [0, 1]], [[1, 1], [1.001, 1], [1, 1.001]]];
    const tidy = tidyShape(messy);
    expect(tidy).toHaveLength(1);
    expect(tidy[0]).toHaveLength(4);
  });

  it('refuses drawings that are no field', () => {
    expect(shapeProblem([[0, 0], [1, 1]])).toMatch(/three corners/);
    expect(shapeProblem([[0, 0], [3, 3], [3, 0], [0, 3]])).toMatch(/cross/);
    expect(shapeProblem(rect(0, 0, 0.2, 0.2))).toMatch(/small/);
    expect(shapeProblem(rect(0, 0, 3, 3))).toBeNull();
    expect(shapeProblem(Array.from({ length: 41 }, (_, i): Pt => [Math.cos(i * 0.15) * 5, Math.sin(i * 0.15) * 5]))).toMatch(/corners/);
  });

  describe('joining', () => {
    it('makes one ring of two parts that share a whole edge', () => {
      expect(single(joinShapes(box(0, 0, 3, 3), box(3, 0, 3, 3)), 18)[0]).toHaveLength(4);
    });

    it('makes one ring of parts that share part of an edge', () => {
      expect(single(joinShapes(box(0, 0, 3, 3), box(3, 1, 2, 3)), 15)[0]).toHaveLength(8);
    });

    it('leaves no corner along a slanted shared edge', () => {
      const a: Pt[][] = [[[0, 0], [3, 0], [4, 3], [0, 3]]];
      const b: Pt[][] = [[[3, 0], [6, 0], [6, 3], [4, 3]]];
      expect(single(joinShapes(a, b), 18)[0]).toHaveLength(4);
    });

    it('welds edges that only nearly touch', () => {
      expect(single(joinShapes(box(0, 0, 3, 3), box(3.03, 0.02, 3, 3)), 18.09)[0].length).toBeLessThanOrEqual(8);
      // A corner resting a hair off the middle of the other's edge.
      const near: Pt[][] = [[[3.02, 0.5], [5, 0.5], [5, 2.5], [2.98, 2.5]]];
      single(joinShapes(box(0, 0, 3, 3), near), 13);
    });

    it('joins overlapping parts without counting anything twice', () => {
      expect(single(joinShapes(box(0, 0, 3, 3), box(2, 0, 3, 3)), 15)[0]).toHaveLength(4);
    });

    it('keeps parts that only share a corner apart', () => {
      expect(joinShapes(box(0, 0, 3, 3), box(3, 3, 3, 3))).toHaveLength(2);
    });

    it('joins three at once', () => {
      single(joinShapes(box(3, 0, 3, 3), box(0, 0, 3, 3), box(6, 0, 3, 3)), 27);
    });
  });

  describe('cutting', () => {
    it('takes an edge off', () => {
      single(cutShape(box(0, 0, 6, 3), box(4, -1, 4, 5)), 12);
    });

    it('takes a corner off', () => {
      expect(single(cutShape(box(0, 0, 3, 3), box(2, 2, 2, 2)), 8)[0]).toHaveLength(6);
    });

    it('leaves a hole when cut in the middle', () => {
      single(cutShape(box(0, 0, 6, 6), box(2, 2, 2, 2)), 32, 2);
    });

    it('falls into two when cut right across', () => {
      const pieces = cutShape(box(0, 0, 9, 3), box(3, -1, 3, 5))!;
      expect(pieces).toHaveLength(2);
      expect(pieces.reduce((t, p) => t + shapeArea(p), 0)).toBeCloseTo(18, 2);
    });

    it('leaves nothing when all is cut', () => {
      expect(cutShape(box(0, 0, 3, 3), box(-1, -1, 5, 5))).toEqual([]);
      expect(cutShape(box(0, 0, 3, 3), box(0, 0, 3, 3))).toEqual([]);
    });

    it('takes a tool that nearly matches an edge as matching it', () => {
      single(cutShape(box(0, 0, 6, 3), box(3.02, -0.03, 3, 3.02)), 9.06); // the cut snaps to the field, which does not move
    });
  });

  it('knows whether a box touches a shape: inside, round it, across, or clear in a hole', () => {
    const holed = [rect(0, 0, 8, 8), rect(2, 2, 4, 4)];
    const o = (x: number, y: number, w: number) => ({ x, y, rot: 0, w, h: w });
    expect(boxHitsShape(o(1, 1, 0.5), holed)).toBe(true); // wholly inside the field
    expect(boxHitsShape(o(4, 4, 20), holed)).toBe(true); // the field wholly inside it
    expect(boxHitsShape(o(8, 4, 1), holed)).toBe(true); // across an edge
    expect(boxHitsShape(o(4, 4, 2), holed)).toBe(false); // in the hole
    expect(boxHitsShape(o(4, 4, 2), holed, 1.1)).toBe(true); // but not with that much room
    expect(boxHitsShape(o(12, 4, 2), holed)).toBe(false);
  });
});
