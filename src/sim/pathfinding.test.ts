import balance from './balance.json';
import { findPath, findPathWithin, pathLength, pointAlong, blockedAt, routeBetween, WALK_CLEARANCE, type PathWorld, type Pt } from './pathfinding';
import { pointInObb } from './geom';
import { inWater } from './world';
import type { Building, GameMap, Plot } from './map';
import { createRng } from './rng';
import type { GameNode } from './nodes';

/** An empty 40 x 40 meadow, to put a few obstacles on. */
function meadow(extra: Partial<PathWorld> = {}, map: Partial<GameMap> = {}): PathWorld {
  return {
    map: { width: 40, height: 40, regions: [], paths: [], streams: [], ...map } as unknown as GameMap,
    plots: [],
    buildings: [],
    nodes: [],
    ...extra,
  };
}

let nextId = 1;
const house = (x: number, y: number, w = 4, h = 2, rot = 0): Building => ({ id: nextId++, kind: 'house', x, y, rot, w, h, progress: 1, required: 1, done: true });
const plot = (x: number, y: number, w = 2, h = 2, rot = 0): Plot => ({ id: nextId++, x, y, rot, w, h, pathId: 0 });
const node = (kind: GameNode['kind'], x: number, y: number): GameNode => ({ id: nextId++, kind, x, y, amount: 10 });

/** The path's points, after checking it starts and ends where asked. */
function route(world: PathWorld, from: Pt, to: Pt): Pt[] {
  const p = findPath(world, from, to);
  expect(p).not.toBeNull();
  expect(p![0]).toEqual(from);
  expect(p![p!.length - 1]).toEqual(to);
  return p!;
}

/** Samples along a path every 0.05 units. */
function samples(path: Pt[]): Pt[] {
  const out: Pt[] = [];
  const len = pathLength(path);
  for (let d = 0; d <= len; d += 0.05) out.push(pointAlong(path, d / len));
  return out;
}

describe('findPath: open ground', () => {
  it('is a straight line when nothing is in the way', () => {
    expect(route(meadow(), [2, 2], [30, 25])).toEqual([[2, 2], [30, 25]]);
  });

  it('is just the point when the start is the goal', () => {
    expect(findPath(meadow(), [5, 5], [5, 5])).toEqual([[5, 5], [5, 5]]);
  });

  it('ignores obstacles that are off to the side', () => {
    const w = meadow({ buildings: [house(20, 30)], nodes: [node('tree', 10, 5)] });
    expect(route(w, [2, 10], [38, 10])).toEqual([[2, 10], [38, 10]]);
  });
});

describe('findPath: going round things', () => {
  it('goes round a building instead of through it, and no further than the corner needs', () => {
    const w = meadow({ buildings: [house(20, 20)] }); // 4 wide, 2 deep: corners at (18..22, 19..21)
    const p = route(w, [10, 20.4], [30, 20.4]);
    expect(p.length).toBe(4); // start, two corners, goal
    for (const [x, y] of samples(p)) expect(pointInObb([x, y], w.buildings[0])).toBe(false);
    // Round the nearer (south-side, larger y) corners, which sit WALK_CLEARANCE off the walls.
    const m = WALK_CLEARANCE;
    const expected = 2 * Math.hypot(8 - m, 21 + m - 20.4) + (4 + 2 * m);
    expect(pathLength(p)).toBeCloseTo(expected, 1);
    expect(p[1][1]).toBeGreaterThan(20);
  });

  it('takes the shorter side', () => {
    const w = meadow({ buildings: [house(20, 20)] });
    expect(route(w, [10, 19.6], [30, 19.6])[1][1]).toBeLessThan(20); // nearer the north face
    expect(route(w, [10, 20.4], [30, 20.4])[1][1]).toBeGreaterThan(20);
  });

  it.each(['tree', 'stone', 'bush', 'outcrop'] as const)('goes round a %s', (kind) => {
    const radius = balance.orders.collision.radius[kind];
    const n = node(kind, 20, 20);
    const p = route(meadow({ nodes: [n] }), [10, 20], [30, 20]);
    expect(p.length).toBeGreaterThan(2);
    for (const [x, y] of samples(p)) expect(Math.hypot(x - n.x, y - n.y)).toBeGreaterThanOrEqual(radius - 1e-6);
  });

  it('goes round a plot', () => {
    const w = meadow({ plots: [plot(20, 20, 4, 4)] });
    const p = route(w, [10, 20], [30, 20]);
    expect(p.length).toBeGreaterThan(2);
    for (const [x, y] of samples(p)) expect(pointInObb([x, y], w.plots[0])).toBe(false);
  });

  it('goes round a turned building', () => {
    const w = meadow({ buildings: [house(20, 20, 6, 2, Math.PI / 4)] });
    const p = route(w, [12, 12], [28, 28]);
    for (const [x, y] of samples(p)) expect(pointInObb([x, y], w.buildings[0])).toBe(false);
  });

  it('threads a gap between two buildings that is wide enough', () => {
    const w = meadow({ buildings: [house(20, 10, 2, 16), house(20, 30, 2, 16)] }); // wall with a gap at y 18..22
    const p = route(w, [10, 20], [30, 20]);
    expect(p).toEqual([[10, 20], [30, 20]]);
    const through = route(w, [10, 5], [30, 35]);
    for (const [x, y] of samples(through)) for (const b of w.buildings) expect(pointInObb([x, y], b)).toBe(false);
    expect(samples(through).some(([x, y]) => Math.abs(x - 20) < 0.1 && y > 18 && y < 22)).toBe(true); // through the gap
  });

  it('never cuts across the map edge', () => {
    const w = meadow({ buildings: [house(20, 1, 4, 6)] }); // reaches the top edge
    const p = route(w, [10, 1], [30, 1]);
    for (const [x, y] of p) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('findPath: when there is no way', () => {
  it('is null when the goal is walled in', () => {
    const w = meadow({ buildings: [house(20, 17, 8, 1), house(20, 23, 8, 1), house(16.5, 20, 1, 7), house(23.5, 20, 1, 7)] });
    expect(findPath(w, [5, 5], [20, 20])).toBeNull();
  });

  it('is null for a goal off the map', () => {
    expect(findPath(meadow(), [5, 5], [50, 5])).toBeNull();
  });
});

describe('findPath: starting or ending inside something', () => {
  it('can leave a building the walker stands in (their own house)', () => {
    const w = meadow({ buildings: [house(20, 20)] });
    const p = route(w, [20, 20], [5, 20]);
    expect(pathLength(p)).toBeLessThan(16);
  });

  it('can walk to a spot inside a building (a worker at their workplace)', () => {
    const w = meadow({ buildings: [house(20, 20)] });
    const p = route(w, [5, 20], [21, 20.5]);
    expect(pathLength(p)).toBeCloseTo(Math.hypot(16, 0.5), 3);
  });

  it('still goes round other things on the way out', () => {
    const w = meadow({ buildings: [house(20, 20), house(14, 20)] });
    const p = route(w, [20, 20], [5, 20]);
    for (const [x, y] of samples(p).slice(40)) expect(pointInObb([x, y], w.buildings[1])).toBe(false);
  });
});

describe('findPath: water', () => {
  const lake = { kind: 'pond' as const, points: [[16, 14], [24, 14], [24, 26], [16, 26]] as [number, number][] };

  it('goes round a lake and never wades', () => {
    const w = meadow({}, { regions: [lake] });
    const p = route(w, [8, 20], [32, 20]);
    expect(pathLength(p)).toBeGreaterThan(24);
    for (const [x, y] of samples(p)) expect(inWater(w.map, x, y)).toBe(false);
  });

  it('goes round a river and never wades', () => {
    const river = { kind: 'river' as const, points: Array.from({ length: 81 }, (_, i): [number, number] => [20, i * 0.5]), widths: Array(81).fill(2), levels: Array(81).fill(0) };
    const w = meadow({}, { streams: [river] });
    // The river runs the whole height of the map: nothing to cross by.
    expect(findPath(w, [8, 20], [32, 20])).toBeNull();
    // On one bank, a building in the way is still gone round.
    const w2 = meadow({ buildings: [house(10, 20)] }, { streams: [river] });
    const p = route(w2, [4, 20], [16, 20]);
    for (const [x, y] of samples(p)) expect(inWater(w2.map, x, y)).toBe(false);
  });

  it('walks round the head of a creek that begins in the meadow', () => {
    const creek = { kind: 'creek' as const, points: Array.from({ length: 41 }, (_, i): [number, number] => [20, 20 + i * 0.5]), widths: Array(41).fill(1), levels: Array(41).fill(0) };
    const w = meadow({}, { streams: [creek] }); // from (20,20) south to the map's edge at (20,40): open only to the north
    const p = route(w, [10, 30], [30, 30]);
    expect(p.some(([, y]) => y < 19.5)).toBe(true); // up past its head and back down
    expect(pathLength(p)).toBeLessThan(31);
    for (const [x, y] of samples(p)) expect(inWater(w.map, x, y)).toBe(false);
  });

  it('gives up quickly on a goal nobody can reach, instead of searching for ever', () => {
    const lake = { kind: 'pond' as const, points: [[0, 15], [40, 15], [40, 25], [0, 25]] as [number, number][] };
    const trees = Array.from({ length: 600 }, (_, i) => node('tree', 1 + (i % 30) * 1.3, 1 + Math.floor(i / 30) * 0.7));
    const w = meadow({ nodes: trees }, { regions: [lake] });
    const t0 = performance.now();
    expect(findPath(w, [5, 38], [5, 3])).toBeNull();
    expect(performance.now() - t0).toBeLessThan(3000);
  });

  it('crosses a river by a bridge where a street runs over it', () => {
    const river = { kind: 'river' as const, points: Array.from({ length: 81 }, (_, i): [number, number] => [20, i * 0.5]), widths: Array(81).fill(2), levels: Array(81).fill(0) };
    const street = { id: 1, points: [[10, 30], [30, 30]] as [number, number][], width: 1.1 };
    const w = meadow({}, { streams: [river], paths: [street] });
    const p = route(w, [8, 20], [32, 20]);
    // Down to the street, over the bridge, and back up: longer than straight across, but there is a way.
    expect(pathLength(p)).toBeGreaterThan(30);
    expect(p.some(([x, y]) => Math.abs(y - 30) < 1.2 && x > 18 && x < 22)).toBe(true);
  });
});

describe('findPath: it is a shortest path (checked against Dijkstra on a fine grid)', () => {
  /** Plain Dijkstra over an 8-neighbour lattice of the world, for comparison: the lattice answer can only be longer than the true shortest path. */
  function dijkstraLength(w: PathWorld, from: Pt, to: Pt, step = 0.25): number {
    const cols = Math.round(40 / step) + 1;
    const idx = (c: number, r: number) => r * cols + c;
    const at = (i: number): Pt => [(i % cols) * step, Math.floor(i / cols) * step];
    const dist = new Float64Array(cols * cols).fill(Infinity);
    const start = idx(Math.round(from[0] / step), Math.round(from[1] / step));
    const goal = idx(Math.round(to[0] / step), Math.round(to[1] / step));
    dist[start] = 0;
    const queue: [number, number][] = [[0, start]];
    while (queue.length) {
      queue.sort((a, b) => b[0] - a[0]);
      const [d, i] = queue.pop()!;
      if (d > dist[i]) continue;
      if (i === goal) return d;
      const c = i % cols;
      const r = Math.floor(i / cols);
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 1; dr++) {
          const nc = c + dc;
          const nr = r + dr;
          if ((!dc && !dr) || nc < 0 || nr < 0 || nc >= cols || nr >= cols) continue;
          const j = idx(nc, nr);
          const [x, y] = at(j);
          if (blockedAt(w, x, y) && j !== goal) continue;
          const nd = d + Math.hypot(dc, dr) * step;
          if (nd < dist[j]) {
            dist[j] = nd;
            queue.push([nd, j]);
          }
        }
    }
    return Infinity;
  }

  it('is never longer than the best lattice walk, and never much shorter than the lattice allows', () => {
    const w = meadow({
      buildings: [house(12, 12, 6, 3, 0.4), house(26, 14, 3, 7, -0.3), house(18, 27, 8, 2, 1.1)],
      plots: [plot(30, 30, 3, 3, 0.2)],
      nodes: [node('tree', 8, 22), node('tree', 9, 23), node('stone', 22, 22), node('bush', 33, 8), node('outcrop', 6, 8)],
    });
    const pairs: [Pt, Pt][] = [
      [[3, 3], [36, 36]],
      [[3, 36], [36, 3]],
      [[5, 20], [35, 20]],
      [[20, 3], [20, 37]],
      [[10, 30], [30, 10]],
    ];
    for (const [a, b] of pairs) {
      const ours = pathLength(route(w, a, b));
      const grid = dijkstraLength(w, a, b);
      expect(ours).toBeLessThanOrEqual(grid + 0.05);
      expect(ours).toBeGreaterThan(grid * 0.9);
    }
  });
});

describe('pointAlong', () => {
  const p: Pt[] = [[0, 0], [10, 0], [10, 10]];
  it('walks the polyline by length, not by points', () => {
    expect(pointAlong(p, 0)).toEqual([0, 0]);
    expect(pointAlong(p, 0.25)).toEqual([5, 0]);
    expect(pointAlong(p, 0.5)).toEqual([10, 0]);
    expect(pointAlong(p, 0.75)).toEqual([10, 5]);
    expect(pointAlong(p, 1)).toEqual([10, 10]);
  });
  it('clamps outside 0..1 and copes with a zero-length path', () => {
    expect(pointAlong(p, -1)).toEqual([0, 0]);
    expect(pointAlong(p, 2)).toEqual([10, 10]);
    expect(pointAlong([[3, 3], [3, 3]], 0.5)).toEqual([3, 3]);
  });
});

describe('blockedAt', () => {
  it('is true on buildings, plots, trees, bushes, stones and outcrops, in the lake and off the map, and false on meadow', () => {
    const w = meadow(
      { buildings: [house(10, 10)], plots: [plot(20, 10)], nodes: [node('tree', 30, 10), node('bush', 10, 20), node('stone', 20, 20), node('outcrop', 30, 20)] },
      { regions: [{ kind: 'pond', points: [[5, 30], [15, 30], [15, 36], [5, 36]] }] },
    );
    for (const [x, y] of [[10, 10], [20, 10], [30, 10], [10, 20], [20, 20], [30, 20], [10, 33], [-1, 5], [5, 41]]) expect(blockedAt(w, x, y)).toBe(true);
    for (const [x, y] of [[15, 15], [25, 25], [2, 2]]) expect(blockedAt(w, x, y)).toBe(false);
  });
});

describe('routeBetween when a tree is cleared away', () => {
  const wall = () => [node('tree', 20, 19.5), node('tree', 20, 20), node('tree', 20, 20.5)];

  it('keeps a way the tree was nowhere near, so felling does not redo every walk', () => {
    const far = node('tree', 5, 35);
    const w = meadow({ nodes: [...wall(), far] });
    const first = routeBetween(w, [10, 20], [30, 20]);
    w.nodes = w.nodes.filter((n) => n !== far);
    expect(routeBetween(w, [10, 20], [30, 20])).toBe(first);
  });

  it('finds the way again when the tree was in it, and gets what a fresh search would', () => {
    const trees = wall();
    const w = meadow({ nodes: trees });
    expect(routeBetween(w, [10, 20], [30, 20]).length).toBeGreaterThan(2);
    w.nodes = [];
    expect(routeBetween(w, [10, 20], [30, 20])).toHaveLength(2);
  });

  it('keeps a straight walk to a walled-off spot when the tree felled is nowhere near', () => {
    const far = node('tree', 2, 38);
    const ring = Array.from({ length: 24 }, (_, i) => node('tree', 30 + Math.cos((i / 24) * Math.PI * 2) * 1.5, 8 + Math.sin((i / 24) * Math.PI * 2) * 1.5));
    const w = meadow({ nodes: [...ring, far] });
    const first = routeBetween(w, [24, 8], [30, 8]);
    expect(first).toHaveLength(2);
    w.nodes = w.nodes.filter((n) => n !== far);
    expect(routeBetween(w, [24, 8], [30, 8])).toBe(first);
  });

  it('forgets every way when a tree is added, though another went', () => {
    const far = node('tree', 5, 35);
    const w = meadow({ nodes: [far] });
    expect(routeBetween(w, [10, 20], [30, 20])).toHaveLength(2);
    w.nodes = wall();
    expect(routeBetween(w, [10, 20], [30, 20]).length).toBeGreaterThan(2);
  });
});

describe('routeBetween keeps its answers only while they are right', () => {
  it('goes round a tree planted on a route it has already worked out', () => {
    const w = meadow();
    expect(routeBetween(w, [10, 20], [30, 20])).toHaveLength(2);
    (w.nodes as GameNode[]).push(node('tree', 20, 20));
    expect(routeBetween(w, [10, 20], [30, 20]).length).toBeGreaterThan(2);
  });

  it('takes the short way again when the tree is gone', () => {
    const tree = node('tree', 20, 20);
    const w = meadow({ nodes: [tree] });
    expect(routeBetween(w, [10, 20], [30, 20]).length).toBeGreaterThan(2);
    (w as unknown as { nodes: GameNode[] }).nodes = [];
    expect(routeBetween(w, [10, 20], [30, 20])).toHaveLength(2);
  });


  it('moves a bridge when the street over the river is redrawn', () => {
    const river = { kind: 'river' as const, points: Array.from({ length: 81 }, (_, i): [number, number] => [20, i * 0.5]), widths: Array(81).fill(2), levels: Array(81).fill(0) };
    const map = { streams: [river], paths: [{ id: 1, points: [[10, 30], [30, 30]] as [number, number][], width: 1.1 }] };
    const w = meadow({}, map);
    const low = routeBetween(w, [8, 20], [32, 20]);
    expect(low.some(([x, y]) => x > 18 && x < 22 && Math.abs(y - 30) < 1.2)).toBe(true);
    w.map.paths[0] = { ...w.map.paths[0], points: [[10, 10], [30, 10]] }; // redrawn higher up, with the same number of points
    const high = routeBetween(w, [8, 20], [32, 20]);
    expect(high.some(([x, y]) => x > 18 && x < 22 && Math.abs(y - 10) < 1.2)).toBe(true);
  });

  it('is the same walk both ways', () => {
    const w = meadow({ buildings: [house(20, 20)] });
    const there = routeBetween(w, [10, 20.4], [30, 20.4]);
    expect([...routeBetween(w, [30, 20.4], [10, 20.4])].reverse()).toEqual(there);
  });
});

describe('findPath says when it gave up rather than found no way', () => {
  it('reports giving up when the search runs out of checks', () => {
    const w = meadow({ buildings: [house(20, 20)] });
    const info = { gaveUp: false };
    expect(findPath(w, [10, 20.4], [30, 20.4], info, 1)).toBeNull();
    expect(info.gaveUp).toBe(true);
  });

  it('knows without searching that a river with no bridge cannot be got over', () => {
    const river: GameMap['streams'] = [{ kind: 'river', points: [[20, 0], [20, 20], [20, 40]], widths: [3, 3, 3], levels: [0, 0, 0] }];
    const w = meadow({ buildings: [house(10, 20)] }, { streams: river });
    const info = { gaveUp: false };
    expect(findPath(w, [5, 20], [35, 20], info, 1)).toBeNull();
    expect(info.gaveUp).toBe(false);
  });

  it('does not say so when there really is no way', () => {
    const w = meadow({ buildings: [house(20, 17, 8, 1), house(20, 23, 8, 1), house(16.5, 20, 1, 7), house(23.5, 20, 1, 7)] });
    const info = { gaveUp: false };
    expect(findPath(w, [5, 5], [20, 20], info)).toBeNull();
    expect(info.gaveUp).toBe(false);
  });
});

describe('findPathWithin', () => {
  const world = {
    map: { width: 40, height: 40, paths: [], streams: [], regions: [{ kind: 'pond' as const, points: [[20, 10], [21, 10], [21, 30], [20, 30]] as [number, number][] }] },
    plots: [],
    buildings: [],
    nodes: [],
  } as unknown as Parameters<typeof findPathWithin>[0];

  it('finds the way only when it is no longer than asked for', () => {
    expect(findPathWithin(world, [15, 20], [25, 20], 12)).toBeNull();
    expect(pathLength(findPathWithin(world, [15, 20], [25, 20], 40)!)).toBeLessThan(40);
  });
});

describe('blockedAt among many nodes', () => {
  const at = (id: number, kind: GameNode['kind'], x: number, y: number): GameNode => ({ id, kind, x, y, amount: 10 });
  /** The plain look at every node, which the quick look must agree with. */
  const scan = (nodes: readonly GameNode[], x: number, y: number) =>
    nodes.some((n) => n.kind !== 'sheep' && Math.hypot(n.x - x, n.y - y) < ((balance.orders.collision.radius as Record<string, number>)[n.kind] ?? 0.3) + WALK_CLEARANCE);

  it('does not look at nodes far from the spot again once it knows where they stand', () => {
    let looks = 0;
    const far = Array.from({ length: 50 }, (_, i) => {
      const n = at(i + 1, 'tree', 0, 0);
      Object.defineProperty(n, 'x', { get: () => (looks++, 35) });
      Object.defineProperty(n, 'y', { get: () => (looks++, 35) });
      return n;
    });
    const w = meadow({ nodes: [...far, at(100, 'stone', 5, 5)] });
    blockedAt(w, 5, 5);
    looks = 0;
    expect(blockedAt(w, 5, 5)).toBe(true);
    expect(blockedAt(w, 8, 8)).toBe(false);
    expect(looks).toBe(0);
  });

  it('gives the same answer as looking at every node, whatever their kind', () => {
    const rng = createRng(5);
    const kinds = ['tree', 'stone', 'bush', 'outcrop', 'sheep'] as const;
    const nodes = Array.from({ length: 400 }, (_, i) => at(i + 1, kinds[i % kinds.length], rng() * 40, rng() * 40));
    const w = meadow({ nodes });
    let blocked = 0;
    for (let i = 0; i < 4000; i++) {
      const [x, y] = [rng() * 40, rng() * 40];
      const expected = scan(nodes, x, y);
      if (expected) blocked++;
      expect(blockedAt(w, x, y), `${x},${y}`).toBe(expected);
    }
    expect(blocked).toBeGreaterThan(100);
  });

  it('notices a bush put down, a stone cleared away and a sheep that has walked off', () => {
    const nodes = [at(1, 'stone', 5, 5), at(2, 'sheep', 10, 10)];
    const w = meadow({ nodes });
    expect(blockedAt(w, 5, 5)).toBe(true);
    nodes.push(at(3, 'bush', 20, 20));
    expect(blockedAt(w, 20, 20)).toBe(true);
    nodes[1].x = 12;
    expect(blockedAt(w, 12, 10)).toBe(false);
    expect(blockedAt({ ...w, nodes: nodes.filter((n) => n.id !== 1) }, 5, 5)).toBe(false);
  });
});

describe('findPath among many nodes', () => {
  it('looks only at the nodes a walk could meet, once it knows where they stand', () => {
    let looks = 0;
    const far = Array.from({ length: 50 }, (_, i) => {
      const n: GameNode = { id: 1000 + i, kind: 'tree', x: 0, y: 0, amount: 10 };
      Object.defineProperty(n, 'x', { get: () => (looks++, 35) });
      Object.defineProperty(n, 'y', { get: () => (looks++, 35) });
      return n;
    });
    const w = meadow({ nodes: [...far, node('stone', 6, 5)] });
    findPath(w, [4, 5], [8, 5]);
    looks = 0;
    expect(findPath(w, [4, 5], [8, 5])!.length).toBeGreaterThan(2);
    expect(looks).toBe(0);
  });

  it('still goes round a big outcrop that only just reaches into the walk', () => {
    const w = meadow({ nodes: [node('outcrop', 10, 10.9)] });
    const way = findPath(w, [5, 10], [15, 10])!;
    for (const [x, y] of samples(way)) expect(blockedAt(w, x, y + (y > 10 ? -1e-6 : 0))).toBe(false);
    expect(way.length).toBeGreaterThan(2);
  });
});
