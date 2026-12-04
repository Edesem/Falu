import balance from './balance.json';
import { applyCommand } from './commands';
import { gatherable, isSapling, regrowForests } from './nodes';
import { nodesInReach } from './nodeWork';
import { drawPath } from './paths';
import { deserialize, serialize } from './save';
import { createInitialState, type GameState } from './state';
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
function openSpot(s: GameState, from = 0): [number, number] {
  for (let x = 1 + from; x < s.map.width; x += 0.7)
    for (let y = 1; y < s.map.height; y += 0.7) if (isOpenGround(s, x, y)) return [x, y];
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
    expect(nodesInReach(s, 'woodcutter')).toHaveLength(0);
    s.day += P.cuttableYears * YEAR;
    n.amount = 5;
    expect(nodesInReach(s, 'woodcutter')).toContain(n);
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
    const [x, y] = [s.map.width / 2, s.map.height / 2].map((v) => v) as [number, number];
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
});
