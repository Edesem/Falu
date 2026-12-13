import balance from './balance.json';
import { applyCommand } from './commands';
import { gatherable, isSapling, plantProblem, regrowForests, saplingSeasonsLeft } from './nodes';
import { nodesInReach } from './nodeWork';
import { drawPath } from './paths';
import { deserialize, serialize } from './save';
import { createInitialState as newGame, type GameState } from './state';
import { openMap } from './testing/openMap';

/** These tests place things anywhere on the map, so the fog is lifted. */
const createInitialState = (...args: Parameters<typeof newGame>) => openMap(newGame(...args));
import { treesNear, isOpenGround } from './world';

const P = balance.nodes.plant;
const YEAR = 4 * balance.daysPerSeason;

/** A game with every tree gone, so planting spots and regrowth are easy to reason about. */
function bareGame(): GameState {
  const s = createInitialState(1, 'Test');
  s.nodes = s.nodes.filter((n) => n.kind !== 'tree');
  s.resources.wood = 50;
  return s;
}

/** An open spot at least `gap` from everything. */
function openSpot(s: GameState): [number, number] {
  for (let x = 1; x < s.map.width; x += 0.7)
    for (let y = 1; y < s.map.height; y += 0.7) if (isOpenGround(s, x, y) && !s.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 5)) return [x, y];
  throw new Error('no open ground');
}

describe('planting trees', () => {
  it('costs wood and adds a sapling that is not yet cuttable', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    const before = s.resources.wood;
    expect(applyCommand(s, { type: 'plantTree', x, y })).toBeNull();
    expect(s.resources.wood).toBe(before - P.cost.wood);
    const n = treesNear(s, x, y, 0.01)[0];
    expect(n.plantedOn).toBe(s.day);
    expect(isSapling(s, n)).toBe(true);
    expect(gatherable(s, n)).toBe(false);
  });

  it('becomes cuttable after cuttableYears', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    applyCommand(s, { type: 'plantTree', x, y });
    const n = treesNear(s, x, y, 0.01)[0];
    s.day += P.cuttableYears * YEAR - 1;
    expect(isSapling(s, n)).toBe(true);
    s.day += 1;
    expect(isSapling(s, n)).toBe(false);
    n.amount = 10;
    expect(gatherable(s, n)).toBe(true);
  });

  it('refuses without enough wood', () => {
    const s = bareGame();
    s.resources.wood = P.cost.wood - 1;
    const [x, y] = openSpot(s);
    expect(applyCommand(s, { type: 'plantTree', x, y })).toMatch(/wood/i);
    expect(treesNear(s, x, y, 1)).toHaveLength(0);
  });

  it('refuses off open meadow and beside another tree', () => {
    const s = bareGame();
    expect(applyCommand(s, { type: 'plantTree', x: -3, y: 2 })).toMatch(/open meadow/i);
    const [x, y] = openSpot(s);
    expect(applyCommand(s, { type: 'plantTree', x, y })).toBeNull();
    expect(applyCommand(s, { type: 'plantTree', x: x + P.spacing / 2, y })).toMatch(/too close/i);
  });

  it('is not offered to a woodcutter until the sapling has grown', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    applyCommand(s, { type: 'plantTree', x, y });
    const n = treesNear(s, x, y, 0.01)[0];
    s.buildings.push({ id: 900, kind: 'woodcutterHut', x, y: y + 1, w: 1, h: 1, rot: 0, done: true } as never);
    s.day += P.cuttableYears * YEAR;
    n.amount = 5;
    expect(nodesInReach(s, 'woodcutter')).toContain(n);
    s.day -= 1;
    expect(nodesInReach(s, 'woodcutter')).not.toContain(n);
  });

  it('grows a lone young sapling at the full rate', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    applyCommand(s, { type: 'plantTree', x, y });
    const n = treesNear(s, x, y, 0.01)[0];
    const start = n.amount;
    for (let i = 0; i < YEAR; i++) {
      s.day++;
      regrowForests(s);
    }
    expect(n.amount - start).toBeCloseTo(balance.nodes.tree.amount / balance.nodes.tree.regrowYears, 5);
  });

  it('blocks a path over a young sapling', () => {
    const s = bareGame();
    const [x, y] = [s.map.width / 2, s.map.height / 2];
    s.nodes = [];
    applyCommand(s, { type: 'plantTree', x, y });
    expect(drawPath(s, [[x - 1.5, y], [x + 1.5, y]])).toMatch(/tree/i);
  });

  it('survives a save round trip and loads old saves without plantedOn', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    applyCommand(s, { type: 'plantTree', x, y });
    const back = deserialize(serialize(s));
    expect(treesNear(back, x, y, 0.01)[0].plantedOn).toBe(s.day);
    const old = createInitialState(2, 'Old');
    expect(old.nodes.every((n) => n.plantedOn === undefined && !isSapling(old, n))).toBe(true);
  });

  it('refuses on a stone or a bush', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    s.nodes.push({ id: 800, kind: 'stone', x, y, amount: 3 });
    expect(applyCommand(s, { type: 'plantTree', x, y })).toMatch(/growing/i);
    expect(applyCommand(s, { type: 'plantTree', x: x + 0.1, y })).not.toBeNull();
    s.nodes[s.nodes.length - 1] = { id: 800, kind: 'bush', x, y, amount: 3 };
    expect(applyCommand(s, { type: 'plantTree', x, y })).not.toBeNull();
  });

  it('refuses beside the edge of a path', () => {
    const s = bareGame();
    s.nodes = [];
    const [x, y] = [s.map.width / 2, s.map.height / 2];
    expect(drawPath(s, [[x - 1.5, y], [x + 1.5, y]])).toBeNull();
    const edge = balance.paths.width / 2 + 0.01;
    expect(applyCommand(s, { type: 'plantTree', x, y: y + edge })).toMatch(/path/i);
    expect(applyCommand(s, { type: 'plantTree', x, y: y + balance.paths.width / 2 + balance.placement.nodeRadius.tree + 0.05 })).toBeNull();
  });

  it('does not count a sapling as forest for stumps beside it', () => {
    const s = bareGame();
    s.nodes = [
      { id: 1, kind: 'tree', x: 10, y: 10, amount: balance.nodes.tree.matureStock + 1, plantedOn: s.day },
      { id: 2, kind: 'tree', x: 10.5, y: 10, amount: 0 },
    ];
    regrowForests(s);
    const T = balance.nodes.tree;
    expect(s.nodes[1].amount).toBeCloseTo((T.amount / (T.regrowYears * YEAR)) * T.loneStumpFactor);
  });

  it('replants over a stump, clearing it', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    s.nodes.push({ id: 700, kind: 'tree', x: x + 0.2, y, amount: 0 });
    expect(applyCommand(s, { type: 'plantTree', x, y })).toBeNull();
    expect(s.nodes.some((n) => n.id === 700)).toBe(false);
    expect(treesNear(s, x, y, 1)).toHaveLength(1);
  });

  it('leaves stumps that do not touch the new sapling, and never reuses a freed id', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    const top = s.nodes.reduce((m, n) => Math.max(m, n.id), 0);
    s.nodes.push({ id: top + 100, kind: 'tree', x: x + 0.6, y, amount: 0 });
    expect(applyCommand(s, { type: 'plantTree', x, y })).toBeNull();
    expect(s.nodes.some((n) => n.id === top + 100)).toBe(true);
    s.nodes.push({ id: top + 200, kind: 'tree', x: x - 0.2, y, amount: 0 });
    expect(applyCommand(s, { type: 'plantTree', x: x + 3, y })).toBeNull();
    expect(s.nodes.some((n) => n.id === top + 201)).toBe(true);
  });

  it('reports the ground problem before the cost', () => {
    const s = bareGame();
    s.resources.wood = 0;
    expect(plantProblem(s, -3, 2)).toMatch(/open meadow/i);
    const [x, y] = openSpot(s);
    expect(plantProblem(s, x, y)).toMatch(/wood/i);
  });

  it('counts the seasons left until a sapling can be cut', () => {
    const s = bareGame();
    const [x, y] = openSpot(s);
    applyCommand(s, { type: 'plantTree', x, y });
    const n = treesNear(s, x, y, 0.01)[0];
    expect(saplingSeasonsLeft(s, n)).toBe(P.cuttableYears * 4);
    s.day += balance.daysPerSeason + 1;
    expect(saplingSeasonsLeft(s, n)).toBe(P.cuttableYears * 4 - 1);
  });
});
