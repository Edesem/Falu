import balance from './balance.json';
import { applyCommand } from './commands';
import { homePoint, walkable, WORK_DAY } from './orders';
import { createFullVillage, createInitialState } from './state';
import { isExplored } from './fog';
import { advanceDay } from './tick';
import { villagerPosition } from './positions';
import { revealWalkedDay } from './sight';

const R = balance.fog.sightRadius;

describe('sight from the day\'s walking', () => {
  it('a day passing explores every point along the villagers\' walk, with no gaps in the trail', () => {
    const s = createInitialState(1);
    const v = s.villagers.find((x) => x.job !== 'idle') ?? s.villagers[0];
    s.explored.fill(0);
    const day = s.day;
    revealWalkedDay(s);
    expect(s.day).toBe(day);
    // Every position the villager holds during the day has been seen (the sampling is finer than the sight radius).
    for (let i = 0; i <= 240; i++) {
      const [x, y] = villagerPosition(s, v, i / 240, true);
      expect(isExplored(s, x, y)).toBe(true);
    }
    expect(R).toBeGreaterThan(0);
  });

  it('advanceDay explores without any view', () => {
    const s = createInitialState(1);
    s.explored.fill(0);
    advanceDay(s);
    expect(s.explored.some((c) => c === 1)).toBe(true);
  });

  /** A villager ordered to a tree far from the village, with every cell hidden again after the order is given. */
  function farOrder(kind: 'node' | 'point' = 'node') {
    const s = createFullVillage(1);
    s.day = balance.daysPerSeason;
    for (const v of s.villagers) v.job = 'idle';
    s.nodes = [];
    s.resources.food = 100;
    const who = s.villagers.find((v) => v.age >= 20)!;
    const [hx, hy] = homePoint(s, who);
    const node = { id: 5000, kind: 'tree' as const, x: Math.min(s.map.width - 4, hx + 32), y: hy, amount: 30 };
    s.nodes.push(node);
    s.explored.fill(1);
    const target = kind === 'node' ? ({ type: 'node', id: node.id } as const) : ({ type: 'point', x: node.x + 0.6, y: node.y } as const); // beside the tree: nobody can stand on it
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target })).toBeNull();
    s.explored.fill(0);
    return { s, node };
  }

  it('advanceDay opens the ground at the far end of an order, even when the order is finished by the end of the day', () => {
    const { s, node } = farOrder();
    s.resources.wood = 0;
    advanceDay(s);
    expect(isExplored(s, node.x, node.y)).toBe(true);
  });

  it('revealWalkedDay covers only the asked stretch of the day, for someone sent to a far spot', () => {
    const { s, node } = farOrder('point');
    revealWalkedDay(s, 0, 0.01);
    expect(isExplored(s, node.x, node.y)).toBe(false);
    revealWalkedDay(s, 0, 1);
    expect(isExplored(s, node.x, node.y)).toBe(true);
  });
});

describe('a gatherer\'s evening (#259)', () => {
  it('opens the ground on the walk home after work, which the live work no longer follows', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const [hx, hy] = homePoint(s, v);
    const dusk = { x: Math.min(s.map.width - 1, hx + 40), y: hy };
    v.task = { type: 'gather', nodeId: -1, kind: 'tree', x: dusk.x, y: dusk.y, leg: 'out', legT: 0, previousJob: 'idle', dusk };
    s.explored.fill(0);
    revealWalkedDay(s, WORK_DAY.leaveWork, 1);
    for (let i = 0; i <= 100; i++) {
      const [x, y] = villagerPosition(s, v, WORK_DAY.leaveWork + ((1 - WORK_DAY.leaveWork) * i) / 100, true);
      expect(isExplored(s, x, y)).toBe(true);
    }
  });

  it('leaves the working day to the live work', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    for (const o of s.villagers) if (o !== v) o.task = undefined;
    const [hx, hy] = homePoint(s, v);
    const far = { x: Math.min(s.map.width - 1, hx + 40), y: hy };
    v.task = { type: 'gather', nodeId: -1, kind: 'tree', x: far.x, y: far.y, leg: 'work', legT: 0, previousJob: 'idle' };
    s.explored.fill(0);
    revealWalkedDay(s, 0.2, 0.5);
    expect(isExplored(s, far.x, far.y)).toBe(false);
  });
});

describe('an order given mid-day (#261)', () => {
  it('is not replayed from dawn: before the order they are where it found them', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const [hx, hy] = homePoint(s, v);
    const x = Math.min(s.map.width - 1, hx + 40);
    const y = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((d) => hy + d).find((yy) => walkable(s, x, yy))!; // somewhere open: not in a tree
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x, y, dayFraction: 0.6 } })).toBeNull();
    const t = v.task!;
    expect(t.type).toBe('go');
    const start = t.type === 'go' ? [t.fromX, t.fromY] : [];
    for (const f of [0, 0.2, 0.4, 0.59]) expect(villagerPosition(s, v, f, true)).toEqual(start);
  });
});
