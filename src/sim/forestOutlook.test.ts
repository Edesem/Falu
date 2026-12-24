import balance from './balance.json';
import { forestOutlook } from './forestOutlook';
import { treeStage } from './nodes';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';
import { storageCap } from './building';

const T = balance.nodes.tree;
const YEAR = 4 * balance.daysPerSeason;
/** What one plain woodcutter cuts in a day: the job's rate in balance.json, so a retune does not break these. */
const CUT = balance.jobs.woodcutter.perDay;
const CUT_PER_DAY = (CUT.spring + CUT.summer + CUT.autumn + CUT.winter) / 4;

type Tree = { id: number; x: number; y: number; amount: number; plantedOn?: number };

/** A state with only the given trees, a finished woodcutter hut at (10, 10) and `cutters` woodcutters. */
function game(trees: Tree[], cutters = 1): GameState {
  const s = createInitialState(1, 'Test');
  s.nodes = trees.map((t) => ({ kind: 'tree' as const, ...t }));
  s.buildings.push({ id: 900, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
  for (const v of s.villagers.slice(0, cutters)) v.job = 'woodcutter';
  return s;
}

describe('treeStage', () => {
  const s = createInitialState(1, 'T');
  const at = (amount: number, plantedOn?: number) => treeStage(s, { id: 1, kind: 'tree', x: 1, y: 1, amount, plantedOn });
  it('tells a stump, a young tree and a mature tree apart by stock', () => {
    expect(at(0)).toBe('stump');
    expect(at(T.minHarvest)).toBe('young');
    expect(at(T.matureStock)).toBe('mature');
    expect(at(T.amount)).toBe('mature');
  });
  it('calls a planted tree a sapling until it can be cut', () => {
    expect(at(T.matureStock, s.day)).toBe('sapling');
  });
});

describe('forestOutlook', () => {
  it('is empty with no woodcutter hut', () => {
    const s = game([{ id: 1, x: 10, y: 11, amount: T.amount }]);
    s.buildings = [];
    expect(forestOutlook(s)).toBeNull();
  });

  it('counts the wood left in reach and ignores trees beyond it', () => {
    const s = game([
      { id: 1, x: 10, y: 11, amount: 30 },
      { id: 2, x: 10, y: 12, amount: 20 },
      { id: 3, x: 90, y: 90, amount: 30 },
    ]);
    expect(forestOutlook(s)?.stock).toBe(50);
  });

  it('leaves the short recovery after a hard winter out of the yearly cut', () => {
    const s = game([{ id: 1, x: 10, y: 11, amount: T.amount }]);
    const usual = forestOutlook(s)!.cutPerYear;
    s.identity = 'saxon';
    s.recoveryUntilDay = s.day + 1;
    expect(forestOutlook(s)!.cutPerYear).toBeCloseTo(usual);
  });

  it('does not count saplings or stumps as wood to cut', () => {
    const s = game([
      { id: 1, x: 10, y: 11, amount: 30 },
      { id: 2, x: 10, y: 12, amount: 0 },
      { id: 3, x: 10, y: 13, amount: 5, plantedOn: 0 },
    ]);
    const o = forestOutlook(s)!;
    expect(o.stock).toBe(30);
    expect(o.growing).toBe(2);
  });

  it('estimates regrowth per year from the trees below full stock', () => {
    const s = game([
      { id: 1, x: 10, y: 11, amount: T.amount },
      { id: 2, x: 10.5, y: 11, amount: 0 },
    ]);
    expect(forestOutlook(s)!.regrowPerYear).toBeCloseTo(T.amount / T.regrowYears);
  });

  it('matches what the night really regrows', () => {
    const s = game([
      { id: 1, x: 10, y: 11, amount: T.amount },
      { id: 2, x: 10.5, y: 11, amount: 0 },
    ], 0);
    const estimate = forestOutlook(s)!.regrowPerYear;
    const nights = 10; // short of a full tree, which grows no more
    for (let i = 0; i < nights; i++) advanceDay(s);
    expect(s.nodes[1].amount).toBeCloseTo((estimate * nights) / YEAR, 2);
  });

  it('says what the woodcutters take in a year and when it runs out', () => {
    const s = game([{ id: 1, x: 10, y: 11, amount: 30 }], 1);
    const o = forestOutlook(s)!;
    expect(o.cutPerYear).toBeCloseTo(CUT_PER_DAY * YEAR);
    expect(o.shrinking).toBe(true);
    expect(o.seasonsLeft).toBeLessThan(1);
  });

  it('is not shrinking when regrowth keeps up', () => {
    const trees = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, x: 10 + (i % 20) * 0.1, y: 11 + Math.floor(i / 20) * 0.1, amount: 20 }));
    const s = game(trees, 1);
    expect(forestOutlook(s)!.shrinking).toBe(false);
  });

  it('can look at one hut alone, with the cutters shared between huts', () => {
    const s = game([{ id: 1, x: 10, y: 11, amount: 30 }, { id: 2, x: 60, y: 60, amount: 20 }], 2);
    s.buildings.push({ id: 901, kind: 'woodcutterHut', x: 60, y: 59, w: 1, h: 1, rot: 0, done: true } as never);
    expect(forestOutlook(s, 900)?.stock).toBe(30);
    expect(forestOutlook(s, 901)?.stock).toBe(20);
    expect(forestOutlook(s, 900)?.cutPerYear).toBeCloseTo(CUT_PER_DAY * YEAR);
    expect(forestOutlook(s)?.stock).toBe(50);
  });
});

describe('forestOutlook and the stores', () => {
  it('counts no cutting while the wood store is full, as the woodcutters then cut nothing', () => {
    const s = game([{ id: 1, x: 10, y: 11, amount: T.amount }]);
    s.resources.wood = storageCap(s);
    const o = forestOutlook(s)!;
    expect(o.cutPerYear).toBe(0);
    expect(o.shrinking).toBe(false);
  });
});
