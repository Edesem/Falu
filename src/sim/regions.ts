/** Free-map regions: noisy blob outlines, polygons traced around grid masks, and corner-cutting smoothing. */

export type Point = [number, number];

export interface BlobParams {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** How far the rim may move in or out, as a fraction of the radius (as in terrain.ts `blob`). */
  wobble: number;
}

/**
 * A ragged ellipse as a counter-clockwise polygon of `n` vertices. The rim at angle `a` sits at
 * radius `(1 + wobble * noise(a))` times the ellipse radii, so `noise` should return values in [-1, 1]
 * and be continuous around the circle (angle 0 and 2*PI should agree) for a closed, smooth rim.
 */
export function blobPolygon(params: BlobParams, noise: (angle: number) => number, n: number): Point[] {
  const { cx, cy, rx, ry, wobble } = params;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wobble * noise(a);
    out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return out;
}

function signedArea(p: Point[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Drops vertices that lie on a straight run between their neighbours. */
function dropCollinear(p: Point[]): Point[] {
  return p.filter((c, i) => {
    const a = p[(i + p.length - 1) % p.length];
    const b = p[(i + 1) % p.length];
    return (c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0]) !== 0;
  });
}

/**
 * Traces a polygon around each 4-connected group of `true` cells in a `width` x `height` row-major mask.
 * Cell (x, y) covers [x, x+1] x [y, y+1]. Polygons follow the cell edges (a staircase; smooth them with
 * `chaikin`) and are counter-clockwise (positive shoelace area). Only each group's outer ring is returned:
 * holes inside a group are ignored, so the polygon covers them. Groups come out in row-major order of
 * their first cell.
 */
export function maskToPolygons(mask: boolean[], width: number, height: number): Point[][] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === true;
  const seen = new Uint8Array(width * height);
  const polygons: Point[][] = [];

  for (let y0 = 0; y0 < height; y0++) {
    for (let x0 = 0; x0 < width; x0++) {
      if (!on(x0, y0) || seen[y0 * width + x0]) continue;
      // Flood-fill the group.
      const cells: Point[] = [];
      const stack: Point[] = [[x0, y0]];
      seen[y0 * width + x0] = 1;
      while (stack.length) {
        const [x, y] = stack.pop()!;
        cells.push([x, y]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (on(nx, ny) && !seen[ny * width + nx]) {
            seen[ny * width + nx] = 1;
            stack.push([nx, ny]);
          }
        }
      }

      // Boundary edges, directed with the group on the left.
      const next = new Map<number, Point[]>();
      const key = (p: Point) => p[1] * (width + 1) + p[0];
      const add = (a: Point, b: Point) => {
        const list = next.get(key(a));
        if (list) list.push(b);
        else next.set(key(a), [b]);
      };
      for (const [x, y] of cells) {
        if (!on(x, y - 1)) add([x, y], [x + 1, y]);
        if (!on(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
        if (!on(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
        if (!on(x - 1, y)) add([x, y + 1], [x, y]);
      }

      // Chain the edges into closed loops; the outer ring is the one with the largest positive area.
      let best: Point[] = [];
      let bestArea = 0;
      for (const [k, list] of next) {
        while (list.length) {
          const start: Point = [k % (width + 1), Math.floor(k / (width + 1))];
          const loop: Point[] = [start];
          let cur = list.pop()!;
          while (cur[0] !== start[0] || cur[1] !== start[1]) {
            loop.push(cur);
            cur = next.get(key(cur))!.pop()!;
          }
          const a = signedArea(loop);
          if (a > bestArea) {
            best = loop;
            bestArea = a;
          }
        }
      }
      polygons.push(dropCollinear(best));
    }
  }
  return polygons;
}

/**
 * Chaikin corner cutting of a closed polygon: each round replaces every vertex with two points a quarter
 * of the way along its adjoining edges, doubling the vertex count. Orientation is preserved.
 */
export function chaikin(points: Point[], rounds: number): Point[] {
  let p = points;
  for (let r = 0; r < rounds; r++) {
    const out: Point[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = out;
  }
  return p;
}
