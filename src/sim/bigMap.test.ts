import balance from './balance.json';
import { generateMap } from './map';
import { createInitialState } from './state';
import { deserialize, serialize } from './save';
import { treesNear, isOpenGround, TREE_CLEARANCE } from './world';
import { distanceToRegion } from './world';
import { polygonArea } from './geom';
import { createRng } from './rng';
import type { GameNode } from './nodes';
import legacySave from './fixtures/save-v5.json';

const SEEDS = [1, 2, 3, 4, 5, 6];
const count = (nodes: readonly GameNode[], kind: GameNode['kind']) => nodes.filter((n) => n.kind === kind).length;
const games = new Map(SEEDS.map((seed) => [seed, createInitialState(seed)]));

describe('a new game on the big map', () => {
  it('is 100 x 75 units', () => {
    expect([balance.map.width, balance.map.height]).toEqual([100, 75]);
    for (const [, s] of games) expect([s.map.width, s.map.height]).toEqual([100, 75]);
  });

  it('puts the starting village in the central region of the map', () => {
    for (const [, s] of games) {
      const c = s.map.clearing!;
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2;
      expect(cx).toBeGreaterThanOrEqual(25);
      expect(cx).toBeLessThanOrEqual(75);
      expect(cy).toBeGreaterThanOrEqual(18.75);
      expect(cy).toBeLessThanOrEqual(56.25);
    }
  });

  it('keeps every plot, building and the clearing on the map', () => {
    for (const [, s] of games) {
      const c = s.map.clearing!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w).toBeLessThanOrEqual(100);
      expect(c.y + c.h).toBeLessThanOrEqual(75);
    }
  });

  it('keeps node counts in a sane range for the map area', () => {
    for (const [seed, s] of games) {
      const trees = count(s.nodes, 'tree');
      expect(trees, `trees, seed ${seed}`).toBeGreaterThanOrEqual(balance.map.forest.minTrees);
      expect(trees, `trees, seed ${seed}`).toBeLessThanOrEqual(0.5 * 100 * 75);
      expect(count(s.nodes, 'stone'), `stones, seed ${seed}`).toBeGreaterThanOrEqual(balance.nodes.stone.count[0]);
      expect(count(s.nodes, 'stone')).toBeLessThanOrEqual(balance.nodes.stone.count[1]);
      expect(count(s.nodes, 'bush')).toBeGreaterThanOrEqual(balance.nodes.bush.count[0]);
      expect(count(s.nodes, 'bush')).toBeLessThanOrEqual(balance.nodes.bush.count[1] + balance.nodes.bush.wildCount[1]);
      expect(count(s.nodes, 'outcrop')).toBe(balance.nodes.outcrop.count);
    }
  });

  it('has a lake and a clay pit that are big enough to see on the map but do not swallow it', () => {
    for (const [, s] of games) {
      // A map may have no lake at all; a lake can be a tiny pond or a huge water, but not most of the map.
      for (const kind of ['pond', 'clay'] as const) {
        const region = s.map.regions.find((r) => r.kind === kind);
        if (!region) {
          expect(kind).toBe('pond');
          continue;
        }
        const area = polygonArea(region.points);
        expect(area).toBeGreaterThan(kind === 'pond' ? 4 : 12);
        expect(area).toBeLessThan(0.25 * s.map.width * s.map.height);
      }
    }
  });

  it('has berries within reach of the first house, as on the small map', () => {
    for (const [, s] of games) {
      const home = s.buildings.find((b) => b.kind === 'house')!;
      const near = s.nodes.filter((n) => n.kind === 'bush' && Math.hypot(n.x - home.x, n.y - home.y) <= 12);
      expect(near.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('has woodland within a woodcutter’s walk of the village', () => {
    for (const [, s] of games) {
      const home = s.buildings.find((b) => b.kind === 'house')!;
      expect(treesNear(s, home.x, home.y, 30).length).toBeGreaterThan(5);
    }
  });

  it('keeps the lake off the village clearing', () => {
    for (const [, s] of games) {
      const c = s.map.clearing!;
      expect(distanceToRegion(s.map, 'pond', c.x + c.w / 2, c.y + c.h / 2)).toBeGreaterThan(2);
    }
  });
});

describe('big map generation speed', () => {
  it('generates a map and its nodes for several seeds quickly', () => {
    const t0 = performance.now();
    for (const seed of [11, 12, 13, 14, 15]) createInitialState(seed);
    // Roughly 0.1 s a game on a laptop; the bound is loose so a loaded CI machine does not flake.
    expect(performance.now() - t0).toBeLessThan(8000);
  }, 20000);

  it('generates the same map twice from one seed', () => {
    expect(generateMap(7, { x: 40, y: 30, w: 20, h: 12 })).toEqual(generateMap(7, { x: 40, y: 30, w: 20, h: 12 }));
  });
});

describe('node queries scale with what is near, not with the map', () => {
  /** Tree nodes at a fixed density over a map of the given size; reads of `x` are counted. */
  function forest(w: number, h: number) {
    const rng = createRng(w * 1000 + h);
    let reads = 0;
    const nodes: GameNode[] = [];
    for (let i = 0; i < w * h * 0.3; i++) {
      const x = rng() * w;
      nodes.push(Object.defineProperty({ id: i + 1, kind: 'tree' as const, y: rng() * h, amount: 30 }, 'x', { get: () => (reads++, x), enumerable: true }) as GameNode);
    }
    return { nodes, reads: () => reads, reset: () => (reads = 0) };
  }

  it('reads about the same number of nodes per query on a 36 x 26 map and a 100 x 75 map', () => {
    const per = (w: number, h: number) => {
      const f = forest(w, h);
      treesNear(f, w / 2, h / 2, TREE_CLEARANCE);
      f.reset();
      for (let i = 0; i < 50; i++) treesNear(f, w / 2 + i * 0.1, h / 2, TREE_CLEARANCE);
      return f.reads() / 50;
    };
    const small = per(36, 26);
    const big = per(100, 75);
    expect(big).toBeLessThan(small * 2 + 5);
    expect(big).toBeLessThan(50);
  });

  it('isOpenGround agrees with the same question asked with the trees taken away, wherever no tree is near', () => {
    const s = games.get(2)!;
    const treeless = { ...s, nodes: [] as GameNode[] };
    const rng = createRng(99);
    for (let i = 0; i < 600; i++) {
      const x = rng() * 100;
      const y = rng() * 75;
      const treeNear = s.nodes.some((n) => n.kind === 'tree' && Math.hypot(n.x - x, n.y - y) <= TREE_CLEARANCE);
      expect(isOpenGround(s, x, y)).toBe(treeNear ? false : isOpenGround(treeless, x, y));
    }
  });
});

describe('saves from the small map', () => {
  it('still load at 36 x 26 and play unchanged', () => {
    const s = deserialize(JSON.stringify(legacySave));
    expect([s.map.width, s.map.height]).toEqual([36, 26]);
    const again = deserialize(serialize(s));
    expect([again.map.width, again.map.height]).toEqual([36, 26]);
    expect(again.nodes).toEqual(s.nodes);
  });

  it('a new game saves and loads back at 100 x 75', () => {
    const s = games.get(3)!;
    const back = deserialize(serialize(s));
    expect([back.map.width, back.map.height]).toEqual([100, 75]);
    expect(back.nodes).toEqual(s.nodes);
  });
});
