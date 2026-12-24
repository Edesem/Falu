import { WITH_LAKE } from './testing/lakeGame';
import balance from './balance.json';
import { lockAll } from './unlocks';
import { type GameState } from './state';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenInitialState as createInitialState } from './testing/openMap';
import { addBuilding, markPlot, placementProblem, plotHousePose } from './building';
import { isOpenGround } from './world';
import { blockAt, distanceToPath, distanceToPaths, drawPath, pathSamples, removePath } from './paths';

const P = balance.paths;

/** A bare map: no streets, buildings, plots or nodes, so each test sets up exactly the obstacle it needs. */
function emptyState(seed = 3): GameState {
  const s = createInitialState(seed, 'T', 'bare', WITH_LAKE);
  s.map.paths = [];
  s.buildings = [];
  s.plots = [];
  s.nodes = [];
  return s;
}

/** Open meadow with no pond in sight, found by looking along a row of the clearing. */
function dryRow(s: GameState): { x: number; y: number } {
  const c = s.map.clearing!;
  return { x: c.x + 1, y: c.y + Math.floor(c.h / 2) + 0.5 };
}

describe('drawPath: shape of the request', () => {
  it('draws a valid path and gives it an id', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + 4, y]])).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    expect(s.map.paths[0].width).toBe(P.width);
    expect(s.map.paths[0].id).toBeGreaterThan(0);
  });

  it('refuses fewer than two points', () => {
    const s = emptyState();
    expect(drawPath(s, [])).toMatch(/two points/i);
    expect(drawPath(s, [[10, 10]])).toMatch(/two points/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('refuses too many points', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const many = Array.from({ length: P.maxPoints + 1 }, (_, i): [number, number] => [x + i * 0.01, y]);
    expect(drawPath(s, many)).toMatch(/too many/i);
  });

  it('refuses a path that is too short', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + P.minLength / 2, y]])).toMatch(/too short/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('refuses a path that leaves the map', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [s.map.width + 3, y]])).toMatch(/map/i);
  });

  it('rounds control points to a thousandth', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x + 0.123456, y + 0.0004], [x + 4.987654, y + 0.0006]])).toBeNull();
    for (const [px, py] of s.map.paths[0].points) {
      expect(Math.round(px * 1000) / 1000).toBe(px);
      expect(Math.round(py * 1000) / 1000).toBe(py);
    }
    expect(s.map.paths[0].points[0][0]).toBe(Math.round((x + 0.123456) * 1000) / 1000);
  });
});

describe('drawPath: obstacles', () => {
  it('refuses a path that crosses the pond', () => {
    const s = emptyState();
    const pond = s.map.regions.find((r) => r.kind === 'pond')!.points;
    const cx = pond.reduce((t, p) => t + p[0], 0) / pond.length;
    const cy = pond.reduce((t, p) => t + p[1], 0) / pond.length;
    const toX = cx + 1.5 < s.map.width ? cx + 1.5 : cx - 1.5;
    expect(drawPath(s, [[cx, cy], [toX, cy]])).toMatch(/pond/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('refuses a path that runs along the pond shore closer than half its width', () => {
    const s = emptyState();
    const pond = s.map.regions.find((r) => r.kind === 'pond')!.points;
    const v = pond[0];
    // A point just outside the rim, closer than half the width.
    const cx = pond.reduce((t, p) => t + p[0], 0) / pond.length;
    const cy = pond.reduce((t, p) => t + p[1], 0) / pond.length;
    const len = Math.hypot(v[0] - cx, v[1] - cy);
    const out: [number, number] = [v[0] + ((v[0] - cx) / len) * (P.width / 4), v[1] + ((v[1] - cy) / len) * (P.width / 4)];
    const away: [number, number] = [out[0] + ((v[0] - cx) / len) * 3, out[1] + ((v[1] - cy) / len) * 3];
    expect(drawPath(s, [out, away])).toMatch(/pond/i);
  });

  it('refuses a path through a stone or a rock outcrop', () => {
    for (const kind of ['stone', 'outcrop', 'sheep'] as const) {
      const s = emptyState();
      const { x, y } = dryRow(s);
      s.nodes.push({ id: 900, kind, x: x + 2, y: y + 0.1, amount: 10 });
      expect(drawPath(s, [[x, y], [x + 4, y]])).toMatch(/stone|rock|sheep/i);
      expect(s.map.paths).toHaveLength(0);
    }
  });

  it('refuses a path through a live bush but clears a picked-clean one', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes.push({ id: 907, kind: 'bush', x: x + 2, y, amount: 10 });
    expect(drawPath(s, [[x, y], [x + 4, y]])).toMatch(/bush/i);
    expect(s.map.paths).toHaveLength(0);
    s.nodes[0].amount = 0;
    expect(drawPath(s, [[x, y], [x + 4, y]])).toBeNull();
    expect(s.nodes).toHaveLength(0);
  });

  it('lets a path pass beside a stone', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes.push({ id: 900, kind: 'stone', x: x + 2, y: y + P.width / 2 + P.nodeRadius + 0.3, amount: 10 });
    expect(drawPath(s, [[x, y], [x + 4, y]])).toBeNull();
  });

  it('refuses a path through a building or a house plot', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.buildings.push({ id: 901, kind: 'field', x: Math.floor(x + 2) + 0.5, y: Math.floor(y) + 0.5, rot: 0, w: 1, h: 1, progress: 0, required: 1, done: true });
    expect(drawPath(s, [[x, y], [x + 4, y]])).toMatch(/building|plot/i);
    const t = emptyState();
    t.plots.push({ id: 902, x: Math.floor(x + 2) + 0.5, y: Math.floor(y), rot: 0, w: 1.2, h: 3, pathId: 0 });
    expect(drawPath(t, [[x, y], [x + 4, y]])).toMatch(/building|plot/i);
  });

  it('refuses a path through a tree but clears a bare bush', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes.push({ id: 903, kind: 'tree', x: x + 2, y, amount: balance.nodes.tree.amount });
    expect(drawPath(s, [[x, y], [x + 4, y]])).toMatch(/tree/i);
    expect(s.nodes).toHaveLength(1);
    s.nodes = [{ id: 903, kind: 'bush', x: x + 2, y, amount: 0 }, { id: 904, kind: 'bush', x: x + 3, y: y + 5, amount: 0 }];
    expect(drawPath(s, [[x, y], [x + 4, y]])).toBeNull();
    // The bush in the way is gone; the one far off stays.
    expect(s.nodes.map((n) => n.id)).toEqual([904]);
  });

  it('leaves the bare bushes alone when the path is refused', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    s.nodes.push({ id: 905, kind: 'bush', x: x + 1, y, amount: 0 });
    s.nodes.push({ id: 906, kind: 'stone', x: x + 3, y, amount: 10 });
    expect(drawPath(s, [[x, y], [x + 4, y]])).not.toBeNull();
    expect(s.nodes).toHaveLength(2);
  });
});

describe('drawPath: joining existing paths', () => {
  it('snaps an end that comes within the snap radius onto the other path', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + 6, y]])).toBeNull();
    expect(drawPath(s, [[x + 3, y + 4], [x + 3.2, y + P.snapRadius / 2]])).toBeNull();
    expect(s.map.paths).toHaveLength(2);
    const [ex, ey] = s.map.paths[1].points.at(-1)!;
    expect(ex).toBeCloseTo(x + 3.2, 2);
    expect(ey).toBeCloseTo(y, 2);
  });

  it('leaves an end alone that is beyond the snap radius', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    drawPath(s, [[x + 3, y + 4], [x + 3.2, y + P.snapRadius * 2]]);
    expect(s.map.paths[1].points.at(-1)).toEqual([x + 3.2, y + P.snapRadius * 2].map((v) => Math.round(v * 1000) / 1000));
  });

  it('extends a path when the new one ends at its far endpoint', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    const id = s.map.paths[0].id;
    expect(drawPath(s, [[x + 9, y + 2], [x + 6.3, y + 0.2]])).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    const path = s.map.paths[0];
    expect(path.id).toBe(id);
    expect(path.points[0]).toEqual([x, y]);
    expect(path.points.at(-1)).toEqual([x + 9, y + 2]);
    // The joint is one control point, not two.
    expect(path.points.filter(([px, py]) => px === x + 6 && py === y)).toHaveLength(1);
  });

  it('extends a path when the new one starts at its near endpoint, drawn the other way', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, [[x + 6, y], [x, y]]);
    // New path starts beside the start of the first (x + 6) and runs away from it.
    expect(drawPath(s, [[x + 6.3, y + 0.2], [x + 9, y + 2]])).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    expect(s.map.paths[0].points[0]).toEqual([x + 9, y + 2]);
    expect(s.map.paths[0].points.at(-1)).toEqual([x, y]);
  });

  it('does not extend when the end lands in the middle of another path (a T junction)', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    drawPath(s, [[x, y], [x + 6, y]]);
    drawPath(s, [[x + 3, y + 4], [x + 3, y + 0.3]]);
    expect(s.map.paths).toHaveLength(2);
    expect(s.map.paths[0].points).toEqual([[x, y], [x + 6, y]]);
  });

  it('does not extend past the point limit', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const first: [number, number][] = Array.from({ length: P.maxPoints }, (_, i) => [x + i * 0.05, y]);
    s.map.paths.push({ id: 800, points: first, width: P.width });
    drawPath(s, [[x + (P.maxPoints - 1) * 0.05 + 3, y + 2], [x + (P.maxPoints - 1) * 0.05 + 0.2, y + 0.1]]);
    expect(s.map.paths).toHaveLength(2);
    expect(s.map.paths[0].points).toHaveLength(P.maxPoints);
  });
});

describe('ground a path covers', () => {
  /** A horizontal path through five unit squares' centres. */
  function streetRow() {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    expect(drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]])).toBeNull();
    return { s, tx, ty };
  }

  it('covers the points within half the width, and no others', () => {
    const { s, tx, ty } = streetRow();
    const half = P.width / 2;
    for (let i = 0; i < 5; i++) expect(isOpenGround(s, tx + i + 0.5, ty + 0.5)).toBe(false);
    expect(isOpenGround(s, tx + 2.5, ty + 0.5 + half - 0.05)).toBe(false);
    expect(isOpenGround(s, tx + 2.5, ty + 0.5 + half + 0.05)).toBe(true);
    expect(isOpenGround(s, tx - 1.5, ty + 0.5)).toBe(true);
    expect(isOpenGround(s, tx + 6.5, ty + 0.5)).toBe(true);
  });

  it('lets a house plot start beside such a street', () => {
    const { s, tx, ty } = streetRow();
    expect(markPlot(s, tx + 2.5, ty - 0.5)).toBeNull();
  });

  it('measures the distance to the nearest path', () => {
    const s = emptyState();
    expect(distanceToPaths(s, 5, 5)).toBe(Infinity);
    const { s: t, tx, ty } = streetRow();
    expect(distanceToPaths(t, tx + 2, ty + 0.5 + 0.3)).toBeCloseTo(0.3, 2);
    expect(distanceToPaths(t, tx + 8.5, ty + 0.5)).toBeCloseTo(4, 2);
  });

  it('answers the exact distance within a limit and Infinity only beyond it', () => {
    const { s, tx, ty } = streetRow();
    const path = s.map.paths[0];
    expect(distanceToPath(path, tx + 2, ty + 0.5 + 0.3, 1)).toBeCloseTo(0.3, 2);
    expect(distanceToPath(path, tx + 8.5, ty + 0.5, 4.5)).toBeCloseTo(4, 2);
    expect(distanceToPath(path, tx + 8.5, ty + 0.5, 3)).toBe(Infinity); // farther than the limit: the exact figure is not wanted
    expect(distanceToPath(path, tx + 100, ty + 100)).toBeGreaterThan(100);
  });
});

describe('removePath', () => {
  it('removes a path and the ground it covered', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    const id = s.map.paths[0].id;
    expect(removePath(s, id)).toBeNull();
    expect(s.map.paths).toHaveLength(0);
    expect(isOpenGround(s, tx + 2.5, ty + 0.5)).toBe(true);
  });

  it('refuses an unknown path', () => {
    expect(removePath(emptyState(), 12345)).toMatch(/no such path/i);
  });

  it('is refused while a house plot depends on the path', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    expect(markPlot(s, tx + 2.5, ty - 0.5)).toBeNull();
    expect(removePath(s, s.map.paths[0].id)).toMatch(/plot/i);
    expect(s.map.paths).toHaveLength(1);
    expect(isOpenGround(s, tx + 2.5, ty + 0.5)).toBe(false);
  });

  it('is allowed when another path still serves the plot', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    markPlot(s, tx + 2.5, ty - 0.5);
    // A second path over the same ground, kept apart from the first by a fresh id.
    s.map.paths.push({ id: 700, points: [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]], width: balance.paths.width });
    expect(removePath(s, s.map.paths[0].id)).toBeNull();
    expect(isOpenGround(s, tx + 2.5, ty + 0.5)).toBe(false);
  });
});

describe('removePath: what depends on the path', () => {
  it('hands a plot over to the nearest remaining path', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    const first = s.map.paths[0].id;
    markPlot(s, tx + 2.5, ty - 0.5);
    expect(s.plots[0].pathId).toBe(first);
    s.map.paths.push({ id: 700, points: [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]], width: balance.paths.width });
    expect(removePath(s, first)).toBeNull();
    expect(s.plots[0].pathId).toBe(700);
  });

  for (const done of [true, false]) {
    it(`is refused while a ${done ? 'finished' : 'unfinished'} building that must be near a street would lose its street`, () => {
      const s = emptyState();
      const { x, y } = dryRow(s);
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
      // A second path well away from the building.
      s.map.paths.push({ id: 700, points: [[tx + 0.5, ty + 12.5], [tx + 4.5, ty + 12.5]], width: balance.paths.width });
      addBuilding(s, 'green', { x: tx + 2.5, y: ty + 1.5, rot: 0 }, { done });
      expect(removePath(s, s.map.paths[0].id)).toMatch(/street/i);
      expect(s.map.paths).toHaveLength(2);
    });
  }

  it('leaves the path of a plot alone when an unrelated path is removed', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    const a = s.map.paths[0].id;
    markPlot(s, tx + 2.5, ty - 0.5);
    // A nearer path C (a little nearer to the plot than A) and an unrelated B far away.
    s.map.paths.push({ id: 700, points: [[tx + 0.5, ty + 0.3], [tx + 4.5, ty + 0.3]], width: balance.paths.width });
    s.map.paths.push({ id: 701, points: [[tx + 0.5, ty + 12.5], [tx + 4.5, ty + 12.5]], width: balance.paths.width });
    s.plots[0].pathId = a;
    expect(removePath(s, 701)).toBeNull();
    expect(s.plots[0].pathId).toBe(a);
  });

  it('is allowed when another path still keeps a nearStreet building in reach', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    drawPath(s, [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]]);
    s.map.paths.push({ id: 700, points: [[tx + 0.5, ty + 0.5], [tx + 4.5, ty + 0.5]], width: balance.paths.width });
    addBuilding(s, 'green', { x: tx + 2.5, y: ty + 1.5, rot: 0 }, { done: true });
    expect(removePath(s, s.map.paths[0].id)).toBeNull();
  });
});

describe('drawPath: extending a path from its end', () => {
  it('draws a separate path when the joined curve would swing into a plot beside the old one', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + 4, y], [x + 8, y]])).toBeNull();
    const old = s.map.paths[0];
    const h = balance.map.plotDepth;
    // A plot just clear of the straight path, near its end.
    const front = P.width / 2 + balance.placement.pathClearance + 0.02;
    s.plots.push({ id: 900, x: x + 6.8, y: y - front - h / 2, rot: Math.PI, w: balance.placement.plot.width, h, pathId: old.id });
    // Turning sharply from the end re-fits the old last segment: it overshoots to the outside of the turn, toward the plot.
    expect(drawPath(s, [[x + 8, y], [x + 8, y + 4]])).toBeNull();
    // Every sample of every path stays out of the plot.
    for (const path of s.map.paths) for (const p of pathSamples(path)) expect(blockAt(s, p[0], p[1])).toBeNull();
    expect(s.map.paths).toHaveLength(2);
    expect(s.map.paths[0].points).toEqual(old.points);
  });
});

describe('drawPath leaves room for a house on a plot', () => {
  it('stops a path that comes within the placement clearance of an empty plot front', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + 8, y]])).toBeNull();
    expect(markPlot(s, x + 4, y + 1)).toBeNull();
    const plot = s.plots[0];
    s.map.paths = [];
    s.nodes = [];
    // A path whose edge ends up 0.02 inside the placement clearance of the plot front, but outside half its width.
    const dir: [number, number] = [-Math.sin(plot.rot), Math.cos(plot.rot)];
    const frontX = plot.x - (dir[0] * plot.h) / 2;
    const frontY = plot.y - (dir[1] * plot.h) / 2;
    const gap = P.width / 2 + 0.02;
    const cx = frontX - dir[0] * gap;
    const cy = frontY - dir[1] * gap;
    const along: [number, number] = [dir[1], -dir[0]];
    const refusal = drawPath(s, [[cx - along[0] * 3, cy - along[1] * 3], [cx + along[0] * 3, cy + along[1] * 3]]);
    expect(refusal ?? 'drew the path').toMatch(/plot/i);
    expect(s.map.paths).toHaveLength(0);
  });

  it('keeps a house placeable after a path is drawn beside the plot', () => {
    const s = emptyState();
    const { x, y } = dryRow(s);
    expect(drawPath(s, [[x, y], [x + 8, y]])).toBeNull();
    expect(markPlot(s, x + 4, y + 1)).toBeNull();
    const plot = s.plots[0];
    const dir: [number, number] = [-Math.sin(plot.rot), Math.cos(plot.rot)];
    const along: [number, number] = [dir[1], -dir[0]];
    const frontX = plot.x - (dir[0] * plot.h) / 2;
    const frontY = plot.y - (dir[1] * plot.h) / 2;
    // A second path crossing the front of the plot 0.1 away.
    const cx = frontX - dir[0] * (P.width / 2 + 0.1);
    const cy = frontY - dir[1] * (P.width / 2 + 0.1);
    drawPath(s, [[cx - along[0] * 3, cy - along[1] * 3], [cx + along[0] * 3, cy + along[1] * 3]]);
    lockAll(s);
    const pose = { ...plotHousePose(plot, 'house') };
    expect(placementProblem(s, 'house', pose)).toBeNull();
  });
});
