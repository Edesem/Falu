import { createRng } from './rng';
import {
  aabbOfObb,
  cellCentresInside,
  closestOnSegment,
  distanceToPolygon,
  edgeGrid,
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

describe('cellCentresInside', () => {
  /** The reference: every cell of the range whose centre `pointInPolygon` puts inside, row by row. */
  const brute = (poly: [number, number][], x0: number, x1: number, y0: number, y1: number) => {
    const out: [number, number][] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (pointInPolygon([x + 0.5, y + 0.5], poly)) out.push([x, y]);
    return out;
  };

  it('matches pointInPolygon on every cell centre, for random ragged polygons', () => {
    const rng = createRng(12);
    for (let k = 0; k < 300; k++) {
      const cx = rng() * 30;
      const cy = rng() * 30;
      const n = 3 + Math.floor(rng() * 40);
      const poly: [number, number][] = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        const r = 1 + rng() * 9;
        return [Math.round((cx + Math.cos(a) * r) * 1000) / 1000, Math.round((cy + Math.sin(a) * r) * 1000) / 1000];
      });
      expect(cellCentresInside(poly, 0, 39, 0, 39)).toEqual(brute(poly, 0, 39, 0, 39));
    }
  });

  it('counts centres lying exactly on an edge or a vertex as inside, as pointInPolygon does', () => {
    // Edges along cell centre lines, vertices on cell centres, a slanted edge through centres, and a self-touching shape.
    const polys: [number, number][][] = [
      [[2.5, 2.5], [6.5, 2.5], [6.5, 6.5], [2.5, 6.5]],
      [[0.5, 0.5], [8.5, 4.5], [0.5, 8.5]],
      [[1, 1], [9, 1], [9, 9], [5.5, 5.5], [1, 9]],
      [[3.5, 0], [7, 3.5], [3.5, 7], [0, 3.5]],
    ];
    for (const poly of polys) {
      expect(cellCentresInside(poly, 0, 10, 0, 10)).toEqual(brute(poly, 0, 10, 0, 10));
      expect(cellCentresInside([...poly].reverse(), 0, 10, 0, 10)).toEqual(brute([...poly].reverse(), 0, 10, 0, 10));
    }
  });

  it('keeps to the range it is given', () => {
    const square: [number, number][] = [[-5, -5], [20, -5], [20, 20], [-5, 20]];
    expect(cellCentresInside(square, 2, 4, 1, 2)).toEqual(brute(square, 2, 4, 1, 2));
    expect(cellCentresInside(square, 3, 2, 0, 5)).toEqual([]);
  });
});

describe('distanceToPolygon on big polygons (edge grid)', () => {
  /** The plain scan over every edge, kept here as the reference the indexed query must match bit for bit. */
  const reference = (p: [number, number], poly: [number, number][]) => {
    let d = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j];
      const b = poly[i];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const ex = p[0] - (a[0] + dx * t);
      const ey = p[1] - (a[1] + dy * t);
      d = Math.min(d, Math.sqrt(ex * ex + ey * ey));
    }
    return pointInPolygon(p, poly) ? -d : d;
  };
  /** A ragged ring of `n` vertices, like a lake outline, rounded to thousandths as the maps are. */
  const ragged = (rng: () => number, n: number, cx: number, cy: number, r: number): [number, number][] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (0.55 + 0.45 * rng());
      return [Math.round((cx + Math.cos(a) * rr) * 1000) / 1000, Math.round((cy + Math.sin(a) * 1.4 * rr) * 1000) / 1000];
    });

  it('gives exactly the plain scan, inside, outside, far away and right on the outline', () => {
    const rng = createRng(77);
    for (let k = 0; k < 40; k++) {
      const n = 32 + Math.floor(rng() * 400);
      const poly = ragged(rng, n, 50 + rng() * 10, 40 + rng() * 10, 4 + rng() * 25);
      if (k % 2) poly.reverse();
      const probes: [number, number][] = [];
      for (let q = 0; q < 400; q++) probes.push([rng() * 140 - 20, rng() * 120 - 20]);
      // Vertices, edge midpoints and points a hair off them.
      for (let i = 0; i < n; i += 7) {
        const a = poly[i];
        const b = poly[(i + 1) % n];
        probes.push([a[0], a[1]], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [a[0] + 1e-10, a[1]], [a[0], a[1] - 1e-7]);
      }
      // Rows through vertices, where the even-odd count is fussiest.
      for (let i = 0; i < n; i += 11) probes.push([poly[i][0] - 3, poly[i][1]], [poly[i][0] + 3, poly[i][1]]);
      for (const p of probes) {
        const want = reference(p, poly);
        const got = distanceToPolygon(p, poly);
        if (!Object.is(got, want)) throw new Error(`at ${p}: ${got} instead of ${want} (polygon ${k}, ${n} vertices)`);
      }
    }
  });

  it('answers as the plain scan does for points far away or not finite', () => {
    const rng = createRng(9);
    const poly = ragged(rng, 200, 30, 30, 12);
    const far: [number, number][] = [[1e7, 3], [-1e9, -1e9], [30, 1e12], [Infinity, 30], [30, -Infinity], [NaN, 30], [Infinity, Infinity]];
    for (const p of far) expect(Object.is(distanceToPolygon(p, poly), reference(p, poly))).toBe(true);
  });

  it('keeps the grid small, and the answers exact, for a long flat polygon', () => {
    // 40 vertices within a hair of one horizontal line, 100 units long.
    const poly: [number, number][] = [];
    for (let i = 0; i < 20; i++) poly.push([i * 5, 0]);
    for (let i = 19; i >= 0; i--) poly.push([i * 5 + 0.0001, 0.0002]);
    // A few cells per edge, not the thousands that cells sized by the polygon's tiny area would take.
    const { cols, rows } = edgeGrid(poly);
    expect(cols * rows).toBeLessThanOrEqual(8 * poly.length);
    const rng = createRng(4);
    for (let q = 0; q < 300; q++) {
      const p: [number, number] = [rng() * 120 - 10, rng() * 4 - 2];
      expect(Object.is(distanceToPolygon(p, poly), reference(p, poly))).toBe(true);
    }
  });

  it('handles a polygon with repeated vertices and a zero-length edge', () => {
    const rng = createRng(5);
    const poly = ragged(rng, 60, 20, 20, 10);
    poly.splice(10, 0, [poly[10][0], poly[10][1]]);
    poly.splice(30, 0, [poly[30][0], poly[30][1]], [poly[30][0], poly[30][1]]);
    for (let q = 0; q < 500; q++) {
      const p: [number, number] = [rng() * 50 - 5, rng() * 60 - 10];
      expect(Object.is(distanceToPolygon(p, poly), reference(p, poly))).toBe(true);
    }
    for (const v of poly) expect(Object.is(distanceToPolygon(v, poly), reference(v, poly))).toBe(true);
  });
});
