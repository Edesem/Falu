import { createRng } from './rng';
import type { GameNode } from './nodes';
import { anyTreeWithin } from './nodeIndex';
import { treesNear } from './world';

const KINDS = ['tree', 'tree', 'tree', 'stone', 'bush', 'outcrop'] as const;

function randomNodes(seed: number, n: number, w: number, h: number): GameNode[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, kind: KINDS[Math.floor(rng() * KINDS.length)], x: rng() * w, y: rng() * h, amount: 10 }));
}

/** The old linear scan, kept here as the reference the index must match. */
const scan = (nodes: readonly GameNode[], x: number, y: number, r: number) => nodes.filter((n) => n.kind === 'tree' && Math.hypot(n.x - x, n.y - y) <= r);

describe('treesNear (bucket index)', () => {
  it('returns exactly what a linear scan returns, in the same order, on random states', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const nodes = randomNodes(seed, 600, 100, 75);
      const rng = createRng(seed * 77);
      for (let q = 0; q < 300; q++) {
        const x = rng() * 110 - 5;
        const y = rng() * 85 - 5;
        const r = [0.3, 0.8, 1.5, 2.5, 6, 13][Math.floor(rng() * 6)];
        expect(treesNear({ nodes }, x, y, r)).toEqual(scan(nodes, x, y, r));
      }
    }
  });

  it('sees nodes pushed onto the same array after an earlier query', () => {
    const nodes = randomNodes(3, 100, 40, 40);
    expect(treesNear({ nodes }, 20, 20, 5)).toEqual(scan(nodes, 20, 20, 5));
    nodes.push({ id: 999, kind: 'tree', x: 20, y: 20, amount: 30 });
    expect(treesNear({ nodes }, 20, 20, 5)).toEqual(scan(nodes, 20, 20, 5));
    expect(treesNear({ nodes }, 20, 20, 0.1).map((n) => n.id)).toContain(999);
  });

  it('sees removals made by replacing the array', () => {
    let nodes = randomNodes(4, 200, 40, 40);
    treesNear({ nodes }, 10, 10, 3);
    nodes = nodes.filter((n) => n.id % 2 === 0);
    expect(treesNear({ nodes }, 10, 10, 8)).toEqual(scan(nodes, 10, 10, 8));
  });

  it('sees a tree swapped in place for another without the length changing', () => {
    const nodes = randomNodes(6, 120, 30, 30);
    treesNear({ nodes }, 15, 15, 4);
    const i = nodes.findIndex((n) => n.kind === 'tree');
    nodes.splice(i, 1);
    nodes.push({ id: 5000, kind: 'tree', x: 15, y: 15, amount: 30 });
    expect(treesNear({ nodes }, 15, 15, 40)).toEqual(scan(nodes, 15, 15, 40));
  });

  it('can leave out trees that a filter rejects, without a fresh array', () => {
    const nodes = randomNodes(7, 300, 40, 40);
    const stump = (n: GameNode) => n.id % 3 === 0;
    expect(treesNear({ nodes }, 20, 20, 9, (n) => !stump(n))).toEqual(scan(nodes, 20, 20, 9).filter((n) => !stump(n)));
  });

  it('works on an empty list and with a zero radius', () => {
    expect(treesNear({ nodes: [] }, 5, 5, 3)).toEqual([]);
    const nodes: GameNode[] = [{ id: 1, kind: 'tree', x: 5, y: 5, amount: 1 }];
    expect(treesNear({ nodes }, 5, 5, 0)).toHaveLength(1);
  });

  it('is not stored in the saved state', () => {
    const state = { nodes: randomNodes(5, 50, 30, 30) };
    treesNear(state, 10, 10, 4);
    expect(Object.keys(state)).toEqual(['nodes']);
    expect(JSON.stringify(state)).toBe(JSON.stringify({ nodes: state.nodes }));
  });

  it('looks at only the nodes in nearby buckets, not every node', () => {
    let reads = 0;
    const nodes: GameNode[] = randomNodes(8, 2000, 100, 75).map((n) => {
      const x = n.x;
      return Object.defineProperty({ ...n }, 'x', { get: () => (reads++, x), enumerable: true });
    });
    treesNear({ nodes }, 50, 40, 1); // builds the index
    reads = 0;
    for (let i = 0; i < 20; i++) treesNear({ nodes }, 50, 40, 1);
    expect(reads / 20).toBeLessThan(60);
  });
});

describe('treesNear edge cases', () => {
  it('answers a huge or infinite radius without walking empty space', () => {
    const nodes = randomNodes(5, 200, 60, 60);
    for (const r of [1e9, Infinity]) expect(treesNear({ nodes }, 30, 30, r)).toEqual(scan(nodes, 30, 30, r));
  });

  it('does not mix up cells at negative coordinates or far past 65535 cells', () => {
    const far = 4.5 * 70000;
    const nodes: GameNode[] = [
      { id: 1, kind: 'tree', x: -1, y: 1, amount: 10 },
      { id: 2, kind: 'tree', x: 1, y: -1, amount: 10 },
      { id: 3, kind: 'tree', x: far, y: 1, amount: 10 },
      { id: 4, kind: 'tree', x: 1, y: 1, amount: 10 },
    ];
    expect(treesNear({ nodes }, -1, 1, 0.5).map((n) => n.id)).toEqual([1]);
    expect(treesNear({ nodes }, 1, -1, 0.5).map((n) => n.id)).toEqual([2]);
    expect(treesNear({ nodes }, far, 1, 0.5).map((n) => n.id)).toEqual([3]);
    expect(treesNear({ nodes }, 1, 1, 0.5).map((n) => n.id)).toEqual([4]);
  });
});

describe('the tree index relies on arrays being replaced, not edited in place', () => {
  it('no sim code assigns into or splices a node array in place', () => {
    const files = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true });
    const offenders: string[] = [];
    for (const [f, text] of Object.entries(files)) {
      text.split('\n').forEach((line, i) => {
        if (/\bnodes\.(splice|sort|reverse|copyWithin|fill|pop|shift|unshift)\(|\bnodes\[[^\]]+\]\s*=[^=]/.test(line)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});

describe('anyTreeWithin', () => {
  it('says whether a linear scan finds a tree in reach, with and without a filter, on random states', () => {
    const even = (n: GameNode) => n.id % 2 === 0;
    for (let seed = 1; seed <= 6; seed++) {
      const nodes = randomNodes(seed, 600, 100, 75);
      const rng = createRng(seed * 31);
      for (let q = 0; q < 400; q++) {
        const x = rng() * 110 - 5;
        const y = rng() * 85 - 5;
        const r = [0, 0.3, 0.8, 1.5, 2.5, 6][Math.floor(rng() * 6)];
        expect(anyTreeWithin(nodes, x, y, r)).toBe(scan(nodes, x, y, r).length > 0);
        expect(anyTreeWithin(nodes, x, y, r, even)).toBe(scan(nodes, x, y, r).some(even));
      }
    }
  });

  it('counts a tree exactly at the radius as in reach', () => {
    const nodes: GameNode[] = [{ id: 1, kind: 'tree', x: 3, y: 4, amount: 10 }];
    expect(anyTreeWithin(nodes, 0, 0, 5)).toBe(true);
    expect(anyTreeWithin(nodes, 0, 0, 4.999)).toBe(false);
  });

  it('works on bucket cells with negative coordinates', () => {
    const nodes: GameNode[] = [{ id: 1, kind: 'tree', x: -7.2, y: -9.1, amount: 10 }];
    expect(anyTreeWithin(nodes, -7, -9, 0.5)).toBe(true);
    expect(treesNear({ nodes }, -7, -9, 0.5)).toEqual(nodes);
  });
});
