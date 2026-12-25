import { coverage, splatPaths } from './pathSplat';

const PX = 10;
const W = 200;
const H = 100;

function buffers() {
  return { dist: new Float32Array(W * H).fill(Infinity), along: new Float32Array(W * H) };
}
const full = { x0: 0, y0: 0, x1: W, y1: H };
const at = (x: number, y: number) => y * W + x;

describe('coverage', () => {
  it('is 1 well inside and 0 well outside', () => {
    expect(coverage(0, 1, 0.2)).toBe(1);
    expect(coverage(2, 1, 0.2)).toBe(0);
  });
  it('is 0.5 at the half width with neutral noise', () => {
    expect(coverage(1, 1, 0.2)).toBeCloseTo(0.5, 5);
  });
  it('is monotonic non-increasing in distance and soft only within hw +- soft', () => {
    let prev = 1;
    for (let d = 0; d <= 2; d += 0.01) {
      const c = coverage(d, 1, 0.2);
      expect(c).toBeLessThanOrEqual(prev + 1e-9);
      prev = c;
      if (d < 0.79) expect(c).toBe(1);
      if (d > 1.21) expect(c).toBe(0);
    }
  });
  it('noise shifts the edge', () => {
    // Higher noise pushes the effective distance out, shrinking coverage.
    expect(coverage(1, 1, 0.2, 1)).toBeLessThan(coverage(1, 1, 0.2, 0));
  });
});

describe('splatPaths', () => {
  const base = { halfWidth: 1, soft: 0.2, px: PX, width: W, height: H };

  it('paints each line at its own half width', () => {
    const out = buffers();
    splatPaths({ ...base, polylines: [[[2, 2], [18, 2]], [[2, 8], [18, 8]]], halfWidths: [1.5, 0.5], rect: full }, out);
    // Distances are told as against the base half width, so one threshold serves every line.
    expect(coverage(out.dist[at(100, 32)], 1, 0.2)).toBe(1);
    expect(coverage(out.dist[at(100, 93)], 1, 0.2)).toBe(0);
    expect(coverage(out.dist[at(100, 82)], 1, 0.2)).toBe(1);
  });

  it('writes ~0 distance on the centreline and leaves far pixels untouched', () => {
    const out = buffers();
    splatPaths({ ...base, polylines: [[[2, 5], [18, 5]]], rect: full }, out);
    expect(out.dist[at(100, 50)]).toBeCloseTo(0, 5);
    expect(out.dist[at(100, 60)]).toBeCloseTo(1, 5);
    expect(out.dist[at(100, 80)]).toBe(Infinity);
  });

  it('pixel at halfWidth + 1 unit is outside coverage', () => {
    const out = buffers();
    splatPaths({ ...base, polylines: [[[2, 5], [18, 5]]], rect: full }, out);
    // 2 units off the centreline = halfWidth + 1; unwritten or far, either way coverage 0.
    const d = out.dist[at(100, 70)];
    expect(coverage(d, 1, 0.2)).toBe(0);
  });

  it('writes nothing outside the rect', () => {
    const out = buffers();
    const rect = { x0: 50, y0: 40, x1: 120, y1: 60 };
    splatPaths({ ...base, polylines: [[[2, 5], [18, 5]]], rect }, out);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const inside = x >= rect.x0 && x < rect.x1 && y >= rect.y0 && y < rect.y1;
        if (!inside) expect(out.dist[at(x, y)]).toBe(Infinity);
      }
    expect(out.dist[at(100, 50)]).toBeCloseTo(0, 5);
  });

  it('along increases along the path, across segments', () => {
    const out = buffers();
    splatPaths({ ...base, polylines: [[[2, 5], [10, 5], [10, 9]]], rect: full }, out);
    const a1 = out.along[at(30, 50)];
    const a2 = out.along[at(80, 50)];
    const a3 = out.along[at(100, 70)];
    expect(a1).toBeCloseTo(1, 5);
    expect(a2).toBeCloseTo(6, 5);
    expect(a3).toBeCloseTo(10, 5);
    expect(a1).toBeLessThan(a2);
    expect(a2).toBeLessThan(a3);
  });

  it('multiple polylines keep the per-pixel minimum', () => {
    const out = buffers();
    splatPaths(
      {
        ...base,
        polylines: [
          [[2, 5], [18, 5]],
          [[2, 6], [18, 6]],
        ],
        rect: full,
      },
      out,
    );
    expect(out.dist[at(100, 50)]).toBeCloseTo(0, 5);
    expect(out.dist[at(100, 60)]).toBeCloseTo(0, 5);
    expect(out.dist[at(100, 55)]).toBeCloseTo(0.5, 5);
  });

  it('handles a single-point polyline and empty input', () => {
    const out = buffers();
    splatPaths({ ...base, polylines: [[[5, 5]], []], rect: full }, out);
    expect(out.dist[at(50, 50)]).toBeCloseTo(0, 5);
  });
});
