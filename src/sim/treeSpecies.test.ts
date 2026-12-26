import balance from './balance.json';
import { gatherRate, tripSeconds } from './orders';
import { gatherable, growSaplings, plantProblem, plantTree, saplingSeasonsLeft, type GameNode } from './nodes';
import { drawFromNodes } from './nodeWork';
import { createFullVillage, createInitialState, type GameState } from './state';
import { treeSpeciesAt, treeTraits } from './treeSpecies';

const YEAR = 4 * balance.daysPerSeason;
const OAK = balance.nodes.tree;
const SPRUCE = balance.nodes.tree.spruce;

/** A village on land that is all oak (a sky-high tree line) or all spruce (one below the ground). */
function village(species: 'oak' | 'spruce'): GameState {
  const s = createFullVillage();
  s.map.treeLine = species === 'oak' ? 1000 : -1000;
  return s;
}

const tree = (amount: number): GameNode => ({ id: 1, kind: 'tree', x: 10, y: 10, amount });

describe('oak and spruce', () => {
  it('oak keeps the old numbers; spruce holds less, cuts faster and grows sooner', () => {
    expect(treeTraits(village('oak').map, tree(1))).toEqual({ amount: OAK.amount, chopSpeed: 1, cuttableYears: balance.nodes.plant.cuttableYears });
    expect(treeTraits(village('spruce').map, tree(1))).toEqual(SPRUCE);
    expect(SPRUCE.amount).toBeLessThan(OAK.amount);
    expect(SPRUCE.chopSpeed).toBeGreaterThan(1);
    expect(SPRUCE.cuttableYears).toBeLessThan(balance.nodes.plant.cuttableYears);
  });

  it('a new map gives every tree the wood of its species', () => {
    const s = createInitialState(1, 'Test');
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    for (const n of trees) expect(n.amount).toBe(treeTraits(s.map, n).amount);
    expect(new Set(trees.map((n) => treeSpeciesAt(s.map, n.x, n.y))).size).toBe(2);
  });

  it('a villager chops spruce faster than oak', () => {
    const rate = (species: 'oak' | 'spruce') => {
      const s = village(species);
      return gatherRate(s, s.villagers[0], 'tree', { x: 10, y: 10 });
    };
    expect(rate('spruce') / rate('oak')).toBeCloseTo(SPRUCE.chopSpeed);
    const work = (species: 'oak' | 'spruce') => {
      const s = village(species);
      return tripSeconds(s, s.villagers[0], 'tree', 10, 10, 10).work;
    };
    expect(work('oak') / work('spruce')).toBeCloseTo(SPRUCE.chopSpeed);
  });

  it('a woodcutter hut brings in more spruce than oak for the same work', () => {
    const draw = (species: 'oak' | 'spruce', room?: number) => {
      const s = village(species);
      const hut = s.buildings.find((b) => b.kind === 'woodcutterHut')!;
      s.nodes = [{ id: 1, kind: 'tree', x: hut.x + 2, y: hut.y, amount: treeTraits(s.map, tree(1)).amount }];
      const before = s.nodes[0].amount;
      const got = drawFromNodes(s, 'woodcutter', 8, true, room);
      expect(before - s.nodes[0].amount).toBeCloseTo(got);
      return got;
    };
    expect(draw('oak')).toBeCloseTo(8);
    expect(draw('spruce')).toBeCloseTo(8 * SPRUCE.chopSpeed);
    expect(draw('spruce', 9)).toBeCloseTo(9);
  });

  it('a planted spruce can be cut after one season, an oak after two, each growing to its own size', () => {
    for (const species of ['oak', 'spruce'] as const) {
      const s = village(species);
      s.nodes = [];
      s.resources.wood = 50;
      const spot = openSpot(s);
      expect(plantTree(s, ...spot)).toBeNull();
      const n = s.nodes[0];
      const { cuttableYears, amount } = treeTraits(s.map, n);
      expect(saplingSeasonsLeft(s, n)).toBe(cuttableYears * 4);
      const days = cuttableYears * YEAR;
      for (let d = 0; d < days; d++) {
        expect(gatherable(s, n)).toBe(false);
        s.day++;
        growSaplings(s);
      }
      expect(gatherable(s, n)).toBe(true);
      expect(n.amount).toBeLessThanOrEqual(amount);
      expect(n.amount).toBeGreaterThan(amount - 2);
    }
  });
});

function openSpot(s: GameState): [number, number] {
  for (let x = 1; x < s.map.width; x += 0.7)
    for (let y = 1; y < s.map.height; y += 0.7) if (!plantProblem(s, x, y)) return [x, y];
  throw new Error('no open ground');
}
