import { createFullVillage } from '../sim/state';
import { densityAt, forestDensity, wildTrees } from './forestDensity';

describe('forest density', () => {
  it('is higher under a tree than in the open meadow, and falls off smoothly', () => {
    const grid = forestDensity([{ x: 10.3, y: 12.1 }], 36, 28);
    expect(densityAt(grid, 10.3, 12.1)).toBeGreaterThan(0.25);
    expect(densityAt(grid, 10.3, 12.1)).toBeGreaterThan(densityAt(grid, 11.3, 12.1));
    expect(densityAt(grid, 11.3, 12.1)).toBeGreaterThan(densityAt(grid, 12.8, 12.1));
    expect(densityAt(grid, 25, 5)).toBe(0);
  });

  it('adds trees up, so a thick wood is denser than one tree', () => {
    const wood = forestDensity([{ x: 10, y: 10 }, { x: 10.8, y: 10.2 }, { x: 9.4, y: 10.9 }, { x: 10.5, y: 9.3 }], 36, 28);
    const one = forestDensity([{ x: 10, y: 10 }], 36, 28);
    expect(densityAt(wood, 10.2, 10.2)).toBeGreaterThan(densityAt(one, 10.2, 10.2) * 2);
  });

  it('reads the same at the cell centres of a quarter-unit grid and interpolates between them', () => {
    const grid = forestDensity([{ x: 10.3, y: 12.1 }], 36, 28);
    const a = densityAt(grid, 10.25, 12);
    const b = densityAt(grid, 10.5, 12);
    expect(densityAt(grid, 10.375, 12)).toBeCloseTo((a + b) / 2, 6);
  });

  it('is higher in the forest of a real map than on its village clearing', () => {
    const s = createFullVillage(1);
    const grid = forestDensity(s.nodes.filter((n) => n.kind === 'tree'), s.map.width, s.map.height);
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    const mean = trees.reduce((t, n) => t + densityAt(grid, n.x, n.y), 0) / trees.length;
    const c = s.map.clearing!;
    expect(mean).toBeGreaterThan(0.3);
    expect(densityAt(grid, c.x + c.w / 2, c.y + c.h / 2)).toBe(0);
  });

  it('counts only wild trees: planted saplings and groves do not make forest (#113)', () => {
    const nodes = [
      { id: 1, kind: 'tree', x: 1, y: 1, amount: 50 },
      { id: 2, kind: 'tree', x: 2, y: 1, amount: 0 },
      { id: 3, kind: 'tree', x: 3, y: 1, amount: 5, plantedOn: 4 },
      { id: 4, kind: 'bush', x: 4, y: 1, amount: 5 },
    ];
    expect(wildTrees(nodes).map((n) => n.id)).toEqual([1, 2]);
  });
});
