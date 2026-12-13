import {
  catmullRomCentripetal,
  distanceToPolyline,
  nearestOnPolyline,
  polylineLength,
  rdp,
  resample,
  samplePath,
  type Pt,
} from './spline';

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const cr = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0;
}

describe('catmullRomCentripetal', () => {
  const ctrl: Pt[] = [
    [0, 0],
    [5, 3],
    [9, -2],
    [14, 4],
    [20, 0],
  ];

  it('passes through every control point', () => {
    const line = catmullRomCentripetal(ctrl, 0.5, 8);
    for (const c of ctrl) {
      expect(Math.min(...line.map((p) => dist(p, c)))).toBeLessThan(1e-9);
    }
    expect(line[0]).toEqual(ctrl[0]);
    expect(line[line.length - 1]).toEqual(ctrl[4]);
  });

  it('treats 2 points as a straight line', () => {
    const line = catmullRomCentripetal([[0, 0], [10, 5]], 0.5, 4);
    expect(line.length).toBeGreaterThanOrEqual(2);
    for (const p of line) expect(Math.abs(p[1] - p[0] / 2)).toBeLessThan(1e-9);
  });

  it('handles duplicate points without NaN', () => {
    const line = catmullRomCentripetal([[0, 0], [0, 0], [4, 4], [4, 4], [8, 0]], 0.5, 6);
    for (const p of line) {
      expect(Number.isFinite(p[0])).toBe(true);
      expect(Number.isFinite(p[1])).toBe(true);
    }
    expect(catmullRomCentripetal([[1, 1], [1, 1]], 0.5, 6).flat().every(Number.isFinite)).toBe(true);
    expect(catmullRomCentripetal([[1, 1]], 0.5, 6)).toEqual([[1, 1]]);
    expect(catmullRomCentripetal([], 0.5, 6)).toEqual([]);
  });

  it('has no self-loop or cusp on a zig-zag input', () => {
    const zig: Pt[] = [[0, 0], [10, 1], [0, 2], [10, 3], [0, 4], [10, 5]];
    const line = catmullRomCentripetal(zig, 0.5, 16);
    for (let i = 0; i < line.length - 1; i++) {
      for (let j = i + 2; j < line.length - 1; j++) {
        expect(segmentsCross(line[i], line[i + 1], line[j], line[j + 1])).toBe(false);
      }
    }
    // x never reverses within a span between control points (no cusp): y is monotonic overall
    for (let i = 1; i < line.length; i++) expect(line[i][1]).toBeGreaterThanOrEqual(line[i - 1][1] - 1e-9);
  });
});

describe('polylineLength', () => {
  it('sums segment lengths', () => {
    expect(polylineLength([[0, 0], [3, 4], [3, 10]])).toBeCloseTo(11);
    expect(polylineLength([[1, 1]])).toBe(0);
  });
});

describe('resample', () => {
  it('spaces points evenly except the final segment and keeps endpoints', () => {
    const line: Pt[] = [[0, 0], [10, 0], [10, 7.3]];
    const out = resample(line, 1.5);
    expect(out[0]).toEqual([0, 0]);
    expect(out[out.length - 1]).toEqual([10, 7.3]);
    // even by arc length (chords across the corner are shorter)
    for (let i = 1; i < out.length - 1; i++) {
      expect(Math.abs(nearestOnPolyline(line, out[i]).t - i * 1.5)).toBeLessThan(1e-6);
      expect(nearestOnPolyline(line, out[i]).dist).toBeLessThan(1e-6);
    }
    const straight = resample([[0, 0], [10, 0]], 1.5);
    for (let i = 1; i < straight.length - 1; i++) {
      expect(Math.abs(dist(straight[i - 1], straight[i]) - 1.5)).toBeLessThan(1e-6);
    }
    expect(dist(straight[straight.length - 2], straight[straight.length - 1])).toBeLessThanOrEqual(1.5 + 1e-6);
  });

  it('handles short and degenerate input', () => {
    expect(resample([[2, 2]], 1)).toEqual([[2, 2]]);
    expect(resample([[0, 0], [0.4, 0]], 1)).toEqual([[0, 0], [0.4, 0]]);
    expect(resample([[1, 1], [1, 1]], 1)).toEqual([[1, 1]]);
  });
});

describe('rdp', () => {
  it('drops collinear points', () => {
    expect(rdp([[0, 0], [1, 0], [2, 0], [3, 0]], 0.01)).toEqual([[0, 0], [3, 0]]);
  });

  it('keeps corners above epsilon and drops them below', () => {
    const pts: Pt[] = [[0, 0], [5, 0], [5, 5]];
    expect(rdp(pts, 1)).toEqual(pts);
    expect(rdp([[0, 0], [5, 0.2], [10, 0]], 1)).toEqual([[0, 0], [10, 0]]);
  });
});

describe('nearestOnPolyline', () => {
  const line: Pt[] = [[0, 0], [10, 0], [10, 10]];

  it('returns point, arc length, distance and unit tangent', () => {
    const r = nearestOnPolyline(line, [4, 3]);
    expect(r.point[0]).toBeCloseTo(4);
    expect(r.point[1]).toBeCloseTo(0);
    expect(r.t).toBeCloseTo(4);
    expect(r.dist).toBeCloseTo(3);
    expect(r.tangent[0]).toBeCloseTo(1);
    expect(r.tangent[1]).toBeCloseTo(0);
    const s = nearestOnPolyline(line, [12, 6]);
    expect(s.t).toBeCloseTo(16);
    expect(s.dist).toBeCloseTo(2);
    expect(s.tangent[1]).toBeCloseTo(1);
  });

  it('clamps beyond the ends', () => {
    const r = nearestOnPolyline(line, [-5, 0]);
    expect(r.t).toBe(0);
    expect(r.dist).toBeCloseTo(5);
  });
});

describe('samplePath', () => {
  it('is deterministic and evenly spaced', () => {
    const ctrl: Pt[] = [[0, 0], [8, 6], [16, -3], [24, 2]];
    const a = samplePath(ctrl, 0.5);
    const b = samplePath(ctrl, 0.5);
    expect(a).toEqual(b);
    expect(a[0]).toEqual(ctrl[0]);
    expect(a[a.length - 1]).toEqual(ctrl[3]);
    const dense = catmullRomCentripetal(ctrl, 0.5, Math.max(4, Math.ceil(polylineLength(ctrl) / 0.5)));
    for (let i = 1; i < a.length - 1; i++) {
      expect(dist(a[i - 1], a[i])).toBeLessThanOrEqual(0.5 + 1e-6);
      expect(dist(a[i - 1], a[i])).toBeGreaterThan(0.4);
    }
    expect(nearestOnPolyline(dense, a[10]).dist).toBeLessThan(0.01);
  });
});

describe('distanceToPolyline', () => {
  const line: Pt[] = [[0, 0], [4, 0], [4, 3], [4, 3], [1, 7]];
  it('agrees with nearestOnPolyline().dist, including past the ends and on a repeated vertex', () => {
    for (const p of [[2, 1], [-3, 0], [6, 2], [4, 3], [0, 9], [2.5, 5]] as Pt[]) {
      expect(distanceToPolyline(line, p)).toBeCloseTo(nearestOnPolyline(line, p).dist, 12);
    }
  });
  it('treats a single point as a point and an empty line as 0, like nearestOnPolyline', () => {
    expect(distanceToPolyline([[1, 1]], [4, 5])).toBeCloseTo(5);
    expect(distanceToPolyline([], [4, 5])).toBe(0);
  });
});
