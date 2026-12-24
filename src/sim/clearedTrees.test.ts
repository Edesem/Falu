import balance from './balance.json';
import { applyCommand } from './commands';
import { plantTree, harvestNode, takeFromNode } from './nodes';
import { drawFromNodes } from './nodeWork';
import { goalProgress, startGoal } from './goals';
import { deserialize, serialize } from './save';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

const T = balance.nodes.tree;
const CUTTABLE_DAYS = balance.nodes.plant.cuttableYears * 4 * balance.daysPerSeason;

/** A game whose only trees are the ones given, with a finished woodcutter hut at (10, 10) and nobody cutting. */
function game(...trees: { id: number; amount: number; plantedOn?: number }[]): GameState {
  const s = createInitialState(1, 'Test');
  s.nodes = trees.map((t) => ({ kind: 'tree' as const, x: 10, y: 11 + t.id, ...t }));
  s.buildings.push({ id: 900, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
  for (const v of s.villagers) v.job = 'idle';
  s.resources.wood = 0;
  return s;
}
const amounts = (s: GameState) => s.nodes.map((n) => n.amount);

describe('a tree that is cut down', () => {
  it.each([
    ['a gatherer by hand', (s: GameState) => takeFromNode(s, 1, T.amount)],
    ['a woodcutter from the hut', (s: GameState) => drawFromNodes(s, 'woodcutter', T.amount, true)],
    ['a straight harvest', (s: GameState) => harvestNode(s, 1, T.amount)],
  ])('leaves nothing behind when %s takes the last of it', (_, cut) => {
    const s = game({ id: 1, amount: 8 });
    cut(s);
    expect(s.nodes).toEqual([]);
  });

  it('never comes back', () => {
    const s = game({ id: 1, amount: 8 }, { id: 2, amount: T.amount });
    takeFromNode(s, 1, 8);
    for (let i = 0; i < 3 * CUTTABLE_DAYS; i++) advanceDay(s);
    expect(s.nodes.map((n) => n.id)).toEqual([2]);
  });

  it('does not fill up again when it is only part cut', () => {
    const s = game({ id: 1, amount: T.amount }, { id: 2, amount: T.amount });
    takeFromNode(s, 1, 10);
    advanceDay(s);
    expect(amounts(s)).toEqual([T.amount - 10, T.amount]);
  });
});

describe('a planted tree', () => {
  it('grows to full size by the time it can be cut', () => {
    const s = game();
    s.resources.wood = 20;
    expect(plantTree(s, 30, 30) ?? applyCommand(s, { type: 'plantTree', x: 31, y: 31 })).toBeNull();
    for (let i = 0; i < CUTTABLE_DAYS; i++) advanceDay(s);
    for (const n of s.nodes) expect(n.amount).toBeCloseTo(T.amount);
  });

  it('stops growing once grown, so cutting into it is for good', () => {
    const s = game({ id: 1, amount: 20, plantedOn: -CUTTABLE_DAYS });
    advanceDay(s);
    expect(amounts(s)).toEqual([20]);
  });
});

describe('the planting goal', () => {
  it('keeps its count when a tree planted before it is cut down', () => {
    const s = game({ id: 1, amount: T.amount, plantedOn: 0 });
    s.day = CUTTABLE_DAYS + 5;
    s.goals.active = [];
    startGoal(s, 'plantTrees');
    takeFromNode(s, 1, T.amount);
    s.resources.wood = 20;
    expect(plantTree(s, 30, 30)).toBeNull();
    expect(goalProgress(s, s.goals.active[0]).have).toBe(1);
  });
});

describe('loading a save made when forests grew back', () => {
  it('clears the stumps and keeps what had regrown as ordinary trees', () => {
    const s = game({ id: 1, amount: 0 }, { id: 2, amount: 0.5 }, { id: 3, amount: 12 }, { id: 4, amount: T.minHarvest, plantedOn: 1 });
    (s.nodes[1] as { felled?: true }).felled = true;
    (s.nodes[2] as { felled?: true }).felled = true;
    const site = { ...s.buildings.at(-1)!, id: 901, done: false, paid: {}, cleared: [{ id: 5, kind: 'tree' as const, x: 1, y: 1, amount: 0 }] };
    s.buildings.push(site);
    const loaded = deserialize(JSON.stringify({ ...JSON.parse(serialize(s)), version: 12 }));
    expect(loaded.nodes.map((n) => n.id)).toEqual([3, 4]);
    expect(loaded.nodes[0]).not.toHaveProperty('felled');
    expect(loaded.buildings.find((b) => b.id === 901)!.cleared).toEqual([]);
  });
});

describe('an old save with stumps, loading what was added since', () => {
  it('clears them before the barn is placed, so none pushes it elsewhere', () => {
    const load = (stump: boolean) => {
      const s = createInitialState(1, 'Test');
      s.nodes = [];
      s.buildings = s.buildings.filter((b) => b.kind !== 'villageHall');
      const old = () => deserialize(JSON.stringify({ ...JSON.parse(serialize(s)), version: 9 }));
      const hall = old().buildings.find((b) => b.kind === 'villageHall')!;
      if (stump) s.nodes = [{ id: 5000, kind: 'tree', x: hall.x, y: hall.y, amount: 0 }];
      const loaded = old().buildings.find((b) => b.kind === 'villageHall')!;
      return [loaded.x, loaded.y, loaded.rot];
    };
    expect(load(true)).toEqual(load(false));
  });
});
