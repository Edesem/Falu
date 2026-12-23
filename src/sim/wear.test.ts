import balance from './balance.json';
import { createFullVillage, createInitialState } from './state';
import { advanceDay } from './tick';
import { applyCommand } from './commands';
import { stepWork, yardOf } from './orders';
import { villagerPosition } from './positions';
import { deserialize, serialize } from './save';
import { recoverWear, wearAt, wearCells, wearGrid, wearStep, wearWalkedDay } from './wear';

const total = (s: ReturnType<typeof createFullVillage>) => wearCells(s).reduce((t, c) => t + c.level, 0);

describe('foot-path wear', () => {
  it('a new game has no wear', () => {
    const s = createInitialState(1);
    expect(wearCells(s)).toHaveLength(0);
    expect(wearAt(s, 10, 10)).toBe(0);
  });

  it('a day of walking wears the ground where villagers go, and nowhere else', () => {
    const s = createFullVillage();
    wearWalkedDay(s, 0, 1);
    const cells = wearCells(s);
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) {
      expect(c.level).toBeGreaterThan(0);
      expect(c.level).toBeLessThanOrEqual(1);
    }
    const { cell } = wearGrid(s.map);
    expect(cells.length).toBeLessThan((s.map.width / cell) * (s.map.height / cell) * 0.1);
  });

  it('a walk followed in two parts wears the same as the whole', () => {
    const a = createFullVillage();
    const b = createFullVillage();
    wearWalkedDay(a, 0, 1);
    wearWalkedDay(b, 0, 0.4);
    wearWalkedDay(b, 0.4, 1);
    expect(total(b)).toBeCloseTo(total(a), 1);
  });

  it('wear builds up with repeated days and saturates at 1', () => {
    const s = createFullVillage();
    wearWalkedDay(s, 0, 1);
    const one = total(s);
    for (let i = 0; i < 400; i++) wearWalkedDay(s, 0, 1);
    expect(total(s)).toBeGreaterThan(one);
    expect(Math.max(...wearCells(s).map((c) => c.level))).toBe(1);
  });

  it('unused ground grows back, slowly, until the mark is gone', () => {
    const s = createFullVillage();
    wearWalkedDay(s, 0, 1);
    const worn = total(s);
    recoverWear(s);
    expect(total(s)).toBeLessThan(worn);
    expect(total(s)).toBeGreaterThan(worn * 0.5);
    for (let i = 0; i < Math.ceil(1 / balance.wear.recoverPerDay) + 1; i++) recoverWear(s);
    expect(wearCells(s)).toHaveLength(0);
  });

  it('never keeps an empty mark, however small the step', () => {
    const s = createInitialState(1);
    wearStep(s, [10, 10], [10.0001, 10]);
    for (const c of wearCells(s)) expect(c.level).toBeGreaterThan(0);
    wearStep(s, [10, 10], [10.5, 10]);
    expect(wearAt(s, 10.2, 10)).toBeGreaterThan(0);
  });

  it('says when the wear shows a change worth repainting, and not for a drift', () => {
    const s = createFullVillage();
    let days = 0;
    while (!wearWalkedDay(s, 0, 1)) if (++days > 60) throw new Error('wear never showed');
    expect(days).toBeGreaterThan(0);
    expect(wearStep(createInitialState(1), [10, 10], [10.01, 10])).toBe(false);
  });

  it('a gatherer wears the ground on the way out to the tree, not only on the way home', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const [x, y] = yardOf(s, v);
    const far = (n: { x: number; y: number }) => Math.hypot(n.x - x, n.y - y);
    const tree = s.nodes.filter((n) => n.kind === 'tree' && far(n) > 8).sort((a, b) => far(a) - far(b))[0];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id } })).toBeNull();
    s.villagers = [v];
    const from = villagerPosition(s, v, 0, true);
    stepWork(s, 0.01);
    const to = villagerPosition(s, v, 0.01, true);
    expect(v.task).toMatchObject({ leg: 'out' }); // still on the way there
    expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(2);
    expect(wearAt(s, to[0], to[1]) + wearAt(s, from[0], from[1])).toBeGreaterThan(0);
    // A tile's worth of walking leaves a tile's worth of wear, no more.
    expect(total(s)).toBeLessThan(30 * balance.wear.gainPerUnit / balance.wear.cell);
  });

  it('a jump between two samples is not a walk and wears nothing', () => {
    const s = createInitialState(1);
    expect(wearStep(s, [5, 5], [45, 5], 12)).toBe(false);
    expect(wearCells(s)).toHaveLength(0);
  });

  it('keeps a mark at its place on the map whatever the width', () => {
    const s = createInitialState(1);
    wearStep(s, [10, 10], [10.5, 10]);
    const before = wearCells(s).map((c) => [c.cx, c.cy]);
    expect(Object.keys(s.wear)).toEqual(before.map(([x, y]) => `${x},${y}`));
  });

  it('a standing villager wears nothing', () => {
    const s = createFullVillage();
    s.villagers = [];
    wearWalkedDay(s, 0, 1);
    expect(wearCells(s)).toHaveLength(0);
  });

  it('advanceDay follows the rest of the day and then lets the ground recover', () => {
    const s = createFullVillage();
    advanceDay(s);
    expect(wearCells(s).length).toBeGreaterThan(0);
  });

  it('is saved compactly: only worn cells, and it loads back the same', () => {
    const s = createFullVillage();
    wearWalkedDay(s, 0, 1);
    const back = deserialize(serialize(s));
    expect(wearCells(back)).toEqual(wearCells(s));
    expect(JSON.stringify(s.wear).length).toBeLessThan(wearCells(s).length * 16);
  });

  it('an old save without wear loads with none', () => {
    const s = createInitialState(1);
    const raw = JSON.parse(serialize(s));
    delete raw.state.wear;
    expect(wearCells(deserialize(JSON.stringify(raw)))).toHaveLength(0);
  });
});
