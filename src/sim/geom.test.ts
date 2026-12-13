import {
  aabbOfObb,
  closestOnSegment,
  distanceToPolygon,
  obbCircleOverlap,
  obbCorners,
  obbOverlap,
  obbPointDistance,
  obbPolylineDistance,
  pointInObb,
  pointInPolygon,
  polygonArea,
  type Obb,
  type Pt,
} from './geom';

const square: Pt[] = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
];
const lShape: Pt[] = [
  [0, 0],
  [4, 0],
  [4, 2],
  [2, 2],
  [2, 4],
  [0, 4],
];
const box = (x: number, y: number, rot = 0, w = 2, h = 2): Obb => ({ x, y, rot, w, h });

describe('closestOnSegment', () => {
  it('clamps to endpoints', () => {
    expect(closestOnSegment([-3, 1], [0, 0], [10, 0])).toEqual([0, 0]);
    expect(closestOnSegment([15, 1], [0, 0], [10, 0])).toEqual([10, 0]);
  });
  it('projects onto the interior', () => {
    expect(closestOnSegment([4, 3], [0, 0], [10, 0])).toEqual([4, 0]);
  });
  it('handles a degenerate segment', () => {
    expect(closestOnSegment([5, 5], [1, 1], [1, 1])).toEqual([1, 1]);
  });
});

describe('pointInPolygon', () => {
  it('counts a point a hair outside an edge as outside, and one within 1e-10 of it as on it', () => {
    expect(pointInPolygon([2, -1e-6], square)).toBe(false);
    expect(pointInPolygon([2, -1e-10], square)).toBe(true);
  });
  it('convex', () => {
    expect(pointInPolygon([2, 2], square)).toBe(true);
    expect(pointInPolygon([5, 2], square)).toBe(false);
  });
  it('concave', () => {
    expect(pointInPolygon([1, 3], lShape)).toBe(true);
    expect(pointInPolygon([3, 3], lShape)).toBe(false);
  });
  it('on edge and vertex counts as inside', () => {
    expect(pointInPolygon([2, 0], square)).toBe(true);
    expect(pointInPolygon([4, 4], square)).toBe(true);
    expect(pointInPolygon([4, 3], square)).toBe(true);
  });
});

describe('distanceToPolygon', () => {
  it('is positive outside', () => {
    expect(distanceToPolygon([6, 2], square)).toBeCloseTo(2);
    expect(distanceToPolygon([7, 8], square)).toBeCloseTo(5);
  });
  it('is negative inside', () => {
    expect(distanceToPolygon([1, 2], square)).toBeCloseTo(-1);
  });
  it('is zero on the edge', () => {
    expect(distanceToPolygon([2, 0], square)).toBeCloseTo(0);
  });
});

describe('polygonArea', () => {
  it('is positive for CCW and negative for CW', () => {
    expect(polygonArea(square)).toBeCloseTo(16);
    expect(polygonArea([...square].reverse())).toBeCloseTo(-16);
    expect(polygonArea(lShape)).toBeCloseTo(12);
  });
  it('is zero for fewer than 3 points', () => {
    expect(polygonArea([[0, 0], [1, 1]])).toBe(0);
  });
});

describe('obbCorners', () => {
  it('rot 0', () => {
    const c = obbCorners(box(0, 0, 0, 4, 2));
    expect(c).toHaveLength(4);
    const xs = c.map((p) => p[0]).sort((a, b) => a - b);
    const ys = c.map((p) => p[1]).sort((a, b) => a - b);
    expect(xs).toEqual([-2, -2, 2, 2]);
    expect(ys).toEqual([-1, -1, 1, 1]);
  });
  it('rot 90 swaps extents', () => {
    const c = obbCorners(box(1, 1, Math.PI / 2, 4, 2));
    const xs = c.map((p) => p[0]);
    const ys = c.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(0);
    expect(Math.max(...xs)).toBeCloseTo(2);
    expect(Math.min(...ys)).toBeCloseTo(-1);
    expect(Math.max(...ys)).toBeCloseTo(3);
  });
});

describe('obbOverlap', () => {
  it('overlapping', () => {
    expect(obbOverlap(box(0, 0), box(1, 1))).toBe(true);
  });
  it('touching does not overlap', () => {
    expect(obbOverlap(box(0, 0), box(2, 0))).toBe(false);
  });
  it('separated', () => {
    expect(obbOverlap(box(0, 0), box(5, 0))).toBe(false);
  });
  it('gap param demands clearance', () => {
    expect(obbOverlap(box(0, 0), box(2.5, 0), 1)).toBe(true);
    expect(obbOverlap(box(0, 0), box(3.5, 0), 1)).toBe(false);
  });
  it('45-degree crossing', () => {
    const a = box(0, 0, 0, 6, 1);
    const b = box(0, 0, Math.PI / 4, 6, 1);
    expect(obbOverlap(a, b)).toBe(true);
  });
  it('rotated box separated diagonally', () => {
    const a = box(0, 0, 0, 2, 2);
    const b = box(2.2, 2.2, Math.PI / 4, 2, 2);
    expect(obbOverlap(a, b)).toBe(false);
  });
});

describe('obbCircleOverlap', () => {
  it('circle inside', () => {
    expect(obbCircleOverlap(box(0, 0), [0, 0], 0.1)).toBe(true);
  });
  it('circle near a face', () => {
    expect(obbCircleOverlap(box(0, 0), [1.5, 0], 0.6)).toBe(true);
    expect(obbCircleOverlap(box(0, 0), [1.5, 0], 0.4)).toBe(false);
  });
  it('circle near a corner', () => {
    expect(obbCircleOverlap(box(0, 0), [2, 2], 1.4)).toBe(false);
    expect(obbCircleOverlap(box(0, 0), [2, 2], 1.5)).toBe(true);
  });
  it('respects rotation', () => {
    expect(obbCircleOverlap(box(0, 0, Math.PI / 4), [1.5, 0], 0.2)).toBe(true);
  });
});

describe('obbPolylineDistance', () => {
  const line: Pt[] = [
    [5, -10],
    [5, 10],
  ];
  it('separated', () => {
    expect(obbPolylineDistance(box(0, 0), line)).toBeCloseTo(4);
  });
  it('is 0 when intersecting', () => {
    expect(obbPolylineDistance(box(5, 0), line)).toBe(0);
  });
  it('is 0 when the polyline is entirely inside', () => {
    expect(obbPolylineDistance(box(0, 0, 0, 10, 10), [[0, 0], [1, 1]])).toBe(0);
  });
  it('uses all segments', () => {
    const bent: Pt[] = [
      [10, 10],
      [10, 3],
      [3, 0],
    ];
    expect(obbPolylineDistance(box(0, 0), bent)).toBeCloseTo(2);
  });
  it('handles a single-point polyline', () => {
    expect(obbPolylineDistance(box(0, 0), [[4, 0]])).toBeCloseTo(3);
  });
});

describe('aabbOfObb', () => {
  it('rot 0', () => {
    expect(aabbOfObb(box(1, 2, 0, 4, 2))).toEqual({ minX: -1, minY: 1, maxX: 3, maxY: 3 });
  });
  it('rot 45 grows', () => {
    const b = aabbOfObb(box(0, 0, Math.PI / 4, 2, 2));
    expect(b.maxX).toBeCloseTo(Math.SQRT2);
    expect(b.minY).toBeCloseTo(-Math.SQRT2);
  });
});

describe('pointInObb', () => {
  it('works with rotation', () => {
    const o = box(0, 0, Math.PI / 2, 4, 2);
    expect(pointInObb([0, 1.9], o)).toBe(true);
    expect(pointInObb([1.9, 0], o)).toBe(false);
  });
});

describe('obbPointDistance', () => {
  it('is 0 inside and measures to the nearest edge or corner outside, in the box frame', () => {
    const o: Obb = { x: 5, y: 5, rot: Math.PI / 2, w: 4, h: 2 };
    expect(obbPointDistance(o, [5, 5])).toBe(0);
    // Rotated a quarter turn, the box is 2 wide (x) and 4 tall (y).
    expect(obbPointDistance(o, [7, 5])).toBeCloseTo(1);
    expect(obbPointDistance(o, [5, 9])).toBeCloseTo(2);
    expect(obbPointDistance(o, [7, 8])).toBeCloseTo(Math.hypot(1, 1));
  });
});
