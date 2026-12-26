import balance from './balance.json';
import { applyCommand } from './commands';
import { dailyGathering, DAYLIGHT_SECONDS_PER_DAY, homePoint, stepWork, WORK_DAY } from './orders';
import type { GameNode, NodeKind } from './nodes';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay } from './tick';

/** A summer village with nobody working, and only the nodes a test lays out. */
function setup() {
  const s = createFullVillage(1);
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  s.nodes = [];
  s.resources.wood = 0;
  s.resources.stone = 0;
  s.resources.food = 100;
  s.dayClock = WORK_DAY.atWork;
  const who = s.villagers.find((v) => v.age >= 20)!;
  return { s, who };
}

/** Seconds of work for one wood by someone with no skill. */
const WOOD = balance.orders.gather.tree.secondsPerUnit;

let nextId = 5000;
function addNode(s: GameState, who: Villager, kind: NodeKind, dx: number, amount: number): GameNode {
  const [hx, hy] = homePoint(s, who);
  const n: GameNode = { id: nextId++, kind, x: Math.floor(hx) + dx, y: Math.floor(hy), amount };
  s.nodes.push(n);
  return n;
}

const order = (s: GameState, who: Villager, id: number) =>
  applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id, dayFraction: s.dayClock } });

/** Lets `seconds` of real working time pass, at normal speed, a tenth of a second at a time like frames would. */
function work(s: GameState, seconds: number, step = 0.1) {
  for (let t = 0; t < seconds - 1e-9; t += step) stepWork(s, (s.dayClock ?? 0) + Math.min(step, seconds - t) / DAYLIGHT_SECONDS_PER_DAY);
}

/** Steps until `done`, for at most `max` seconds; returns how long it took. */
function until(s: GameState, done: () => boolean, max = 200, step = 0.05): number {
  let t = 0;
  while (!done() && t < max) {
    work(s, step, step);
    t += step;
  }
  return t;
}

const atNode = (who: Villager) => () => who.task?.type === 'gather' && who.task.leg === 'work';

describe('gathering as it happens', () => {
  it('takes the wood from the tree and puts it on the villager as the seconds pass', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 30);
    expect(order(s, who, tree.id)).toBeNull();
    until(s, atNode(who));
    expect(tree.amount).toBeGreaterThan(29.5); // they have only just arrived
    const before = tree.amount;
    work(s, 2 * WOOD);
    expect(before - tree.amount).toBeCloseTo(2, 1);
    expect(who.carrying?.resource).toBe('wood');
    expect(who.carrying?.amount).toBeCloseTo(30 - tree.amount, 6);
    expect(who.carrying!.amount).toBeGreaterThan(1.9);
  });

  it('leaves the stores alone until the full load of 10 reaches the house, then adds all 10', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 30);
    order(s, who, tree.id);
    until(s, () => (who.carrying?.amount ?? 0) >= 10 - 1e-6);
    expect(who.carrying!.amount).toBeCloseTo(10, 6);
    expect(who.task?.type === 'gather' && who.task.leg).toBe('back');
    expect(s.resources.wood).toBe(0);
    until(s, () => s.resources.wood > 0);
    expect(s.resources.wood).toBeCloseTo(10, 6);
    expect(who.carrying).toBeUndefined();
    expect(tree.amount).toBeCloseTo(20, 6);
    // And they head straight back out for the next load.
    expect(who.task?.type === 'gather' && who.task.leg).toBe('out');
  });

  it('counts a load towards what the village has gathered by hand only when it is home', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 30);
    order(s, who, tree.id);
    until(s, () => (who.carrying?.amount ?? 0) >= 10 - 1e-6);
    expect(s.gathered.wood ?? 0).toBe(0);
    until(s, () => s.resources.wood > 0);
    expect(s.gathered.wood).toBeCloseTo(10, 6);
  });

  it('keeps the partial load when the player cancels, and the house gets it when they get home', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 30);
    order(s, who, tree.id);
    until(s, atNode(who));
    work(s, 5 * WOOD);
    expect(applyCommand(s, { type: 'cancelOrder', villagerId: who.id, dayFraction: s.dayClock })).toBeNull();
    expect(who.task).toBeUndefined();
    expect(who.carrying!.amount).toBeCloseTo(5, 1);
    expect(30 - tree.amount).toBeCloseTo(who.carrying!.amount, 6);
    expect(s.resources.wood).toBe(0);
    work(s, 60);
    expect(s.resources.wood).toBeCloseTo(5, 1);
    expect(who.carrying).toBeUndefined();
  });

  it('carries the last scraps home when the tree runs out, then stands idle', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 15);
    order(s, who, tree.id);
    work(s, 60 + 15 * WOOD);
    expect(s.resources.wood).toBeCloseTo(15, 6);
    expect(who.carrying).toBeUndefined();
    expect(who.task).toBeUndefined();
    expect(s.log.map((l) => l.text).join('\n')).toMatch(/no more trees to cut/);
  });

  it('works faster with skill', () => {
    const { s, who } = setup();
    who.skills.woodcutter = 0.5;
    const tree = addNode(s, who, 'tree', 5, 30);
    order(s, who, tree.id);
    until(s, atNode(who));
    const before = tree.amount;
    work(s, 2 * WOOD);
    expect(before - tree.amount).toBeCloseTo(3, 1);
  });

  it('hands over what they carry when the working day ends', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 400);
    order(s, who, tree.id);
    until(s, atNode(who));
    work(s, 3 * WOOD);
    expect(who.carrying!.amount).toBeGreaterThan(2.5);
    stepWork(s, WORK_DAY.leaveWork + 0.01);
    expect(who.carrying).toBeUndefined();
    expect(s.resources.wood).toBeGreaterThan(2.5);
    expect(who.task?.type).toBe('gather'); // the order stands for tomorrow
  });

  it('goes back to the tree the next morning', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 4000);
    order(s, who, tree.id);
    advanceDay(s);
    const after = tree.amount;
    expect(after).toBeLessThan(4000);
    advanceDay(s);
    expect(tree.amount).toBeLessThan(after);
    expect(s.dayClock ?? 0).toBe(0);
  });

  it('forecasts a day of loads, no more than the stores can take', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 4000);
    order(s, who, tree.id);
    const perDay = dailyGathering(s).wood ?? 0;
    expect(perDay).toBeGreaterThan(50);
    s.resources.wood = 480;
    expect(dailyGathering(s).wood ?? 0).toBeLessThanOrEqual(20 + 1e-9);
  });
});

describe('loads in odd situations', () => {
  it('delivers what a gatherer holds even when they are sent to walk somewhere, once the working day ends', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 400);
    order(s, who, tree.id);
    until(s, atNode(who));
    work(s, 4);
    const holding = who.carrying!.amount;
    const [hx, hy] = homePoint(s, who);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: hx + 8, y: hy + 3, dayFraction: s.dayClock } })).toBeNull();
    expect(who.carrying!.amount).toBeCloseTo(holding, 6);
    stepWork(s, WORK_DAY.leaveWork + 0.01);
    expect(who.carrying).toBeUndefined();
    expect(s.resources.wood).toBeCloseTo(holding, 6);
  });

  it('puts the part of a load that fits in the stores and stops when they are full', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 400);
    s.resources.wood = 495;
    order(s, who, tree.id);
    work(s, 120);
    expect(s.resources.wood).toBe(500);
    expect(who.task).toBeUndefined();
    expect(s.log.map((l) => l.text).join('\n')).toMatch(/stores full/);
  });

  it('hands in a load of the old resource before gathering a different one', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 400);
    const bush = addNode(s, who, 'bush', 6, 400);
    order(s, who, tree.id);
    until(s, atNode(who));
    work(s, 3);
    const holding = who.carrying!.amount;
    order(s, who, bush.id);
    expect(s.resources.wood).toBeCloseTo(holding, 6);
    expect(who.carrying).toBeUndefined();
  });

  it('picks berries as the seconds pass and ends the order when the season is over', () => {
    const { s, who } = setup();
    const bush = addNode(s, who, 'bush', 5, 400);
    order(s, who, bush.id);
    until(s, atNode(who));
    const before = bush.amount;
    work(s, 2 * balance.orders.gather.bush.secondsPerUnit);
    expect(before - bush.amount).toBeCloseTo(2 * (1 + (who.skills.farmer ?? 0)), 1); // berries are picked faster with farming skill
    expect(who.carrying?.resource).toBe('food');
    s.day = 3 * balance.daysPerSeason + 5; // winter
    work(s, 120);
    expect(who.task).toBeUndefined();
    expect(who.carrying).toBeUndefined();
    expect(s.log.map((l) => l.text).join('\n')).toMatch(/berry season over/);
  });
});

describe('an order given at dawn', () => {
  it('starts walking at once instead of waiting for the working day to begin', () => {
    const { s, who } = setup();
    s.dayClock = 0; // the very start of a day, before WORK_DAY.atWork
    const tree = addNode(s, who, 'tree', 5, 30);
    expect(order(s, who, tree.id)).toBeNull();
    stepWork(s, 1 / DAYLIGHT_SECONDS_PER_DAY); // one second of play
    const t = who.task;
    expect(t?.type === 'gather' && t.legT).toBeGreaterThan(0);
  });
});

describe('a standing order the next morning', () => {
  it('has them set out at once too, not at a set hour', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 5, 400);
    order(s, who, tree.id);
    stepWork(s, WORK_DAY.leaveWork);
    advanceDay(s);
    stepWork(s, 1 / DAYLIGHT_SECONDS_PER_DAY); // one second into the new day
    const t = who.task;
    expect(t?.type === 'gather' && t.legT).toBeGreaterThan(0);
  });
});

describe('gatherers sharing a scarce node (#221)', () => {
  it('take turns at first pick, not always the first in the list', () => {
    const { s, who } = setup();
    const other = s.villagers.find((v) => v.age >= 20 && v !== who)!;
    const bush = addNode(s, who, 'bush', 3, 100);
    bush.y += 4; // off the houses
    const got = new Map<number, number>([[who.id, 0], [other.id, 0]]);
    for (let i = 0; i < 10; i++) {
      // Less than one second's picking is left, so only one of them gets any.
      bush.amount = 0.5;
      for (const v of [who, other]) {
        v.carrying = undefined;
        v.task = { type: 'gather', nodeId: bush.id, kind: 'bush', x: bush.x, y: bush.y, leg: 'work', legT: 0, previousJob: 'idle' };
      }
      stepWork(s, s.dayClock + 1 / DAYLIGHT_SECONDS_PER_DAY);
      for (const v of [who, other]) if (v.carrying) got.set(v.id, got.get(v.id)! + 1);
    }
    expect(got.get(who.id)).toBeGreaterThan(0);
    expect(got.get(other.id)).toBeGreaterThan(0);
  });
});
