import balance from '../sim/balance.json';
import { createFullVillage } from '../sim/state';
import { dropOffPoint, orderVillager, startDay, stepWork, walkable, WORK_DAY } from '../sim/orders';
import type { GameState, Villager } from '../sim/state';
import { applyCommand } from '../sim/commands';
import { homeOf, villagerPosition } from '../sim/positions';

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Plays the working day up to a fraction of it (gatherers are live in the sim), then says where the villager is drawn. */
function at(s: GameState, v: Villager, f: number) {
  stepWork(s, f);
  return villagerPosition(s, v, f, true);
}

describe('walk pace to an object vs open ground', () => {
  for (const startF of [0, 0.3]) {
    it(`covers the same ground per day (ordered at ${startF})`, () => {
      const probe = (kind: 'move' | 'tree') => {
        const s = createFullVillage(1);
        const v = s.villagers.find((x) => x.age >= 20)!;
        const h = homeOf(s, v);
        const tree = s.nodes.find((n) => n.kind === 'tree')!;
        const toward = (x: number, y: number) => [x + ((h[0] - x) / 18) * 0.6, y + ((h[1] - y) / 18) * 0.6];
        const spot = Array.from({ length: 360 }, (_, i) => [h[0] + Math.cos(i) * 18, h[1] + Math.sin(i) * 18]).find(([x, y]) => walkable(s, x, y) && walkable(s, ...(toward(x, y) as [number, number])))!;
        tree.x = spot[0];
        tree.y = spot[1];
        tree.amount = 100;
        // Gatherers start walking when the working day does.
        const f0 = Math.max(startF, WORK_DAY.atWork);
        at(s, v, f0);
        // A walk to a point stops just short of the tree, as a gatherer does: nobody can stand on it.
        const beside = toward(spot[0], spot[1]);
        const target = kind === 'tree' ? ({ type: 'node', id: tree.id, dayFraction: f0 } as const) : ({ type: 'point', x: beside[0], y: beside[1], dayFraction: f0 } as const);
        expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target })).toBeNull();
        const p0 = at(s, v, f0);
        // Short enough that the gatherer is still on the way out: a load is 10 seconds of work, so they turn round within about 20 seconds.
        const p1 = at(s, v, f0 + 0.01);
        return dist(p0, p1);
      };
      // The gatherer stops beside the tree (not on it), so they cover a little less ground than a walk to the same point.
      expect(Math.abs(probe('tree') - probe('move'))).toBeLessThan(probe('move') * 0.04);
    });
  }

  it('re-ordering a working villager also walks from where they are drawn', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const [a, b] = s.nodes.filter((n) => n.kind === 'tree' && n.amount > 0);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: a.id, dayFraction: 0 } })).toBeNull();
    const from = at(s, v, 0.3);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: b.id, dayFraction: 0.3 } })).toBeNull();
    expect(dist(villagerPosition(s, v, 0.3, true), from)).toBeLessThan(1e-6);
  });
});

describe('a gatherer ordered from a spot', () => {
  it('never jumps while walking out, working and carrying loads to the house door', () => {
    for (const startF of [0, 0.15, 0.3, 0.45, 0.6]) {
      const s = createFullVillage(1);
      const v = s.villagers.find((x) => x.age >= 20)!;
      const tree = s.nodes.find((n) => n.kind === 'tree')!;
      at(s, v, startF);
      expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id, dayFraction: startF } })).toBeNull();
      let prev = at(s, v, startF);
      for (let f = startF + 0.002; f <= WORK_DAY.leaveWork; f += 0.002) {
        const p = at(s, v, f);
        expect(dist(p, prev)).toBeLessThan(0.002 * balance.orders.walkUnitsPerDay * 1.5); // a step is at most the walking pace
        prev = p;
      }
    }
  });

  it('does not jump where the walk from a spot becomes the work loop', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    tree.amount = 100;
    const door = at(s, v, 0.2);
    // A tree close to the door, so the walk from the spot is short and the route takes over mid-day.
    const h = dropOffPoint(s, v);
    tree.x = h[0] + 4;
    tree.y = h[1];
    // Sent from the far side of the tree from where they live.
    const from = [2 * tree.x - door[0], 2 * tree.y - door[1]];
    expect(orderVillager(s, v.id, { type: 'node', id: tree.id, dayFraction: 0.2 }, from as [number, number])).toBeNull();
    const dt = 0.0002;
    let prev = at(s, v, 0.2);
    for (let f = 0.2 + dt; f <= WORK_DAY.leaveWork; f += dt) {
      const p = at(s, v, f);
      expect(dist(p, prev), `at ${f}`).toBeLessThan(dt * balance.orders.walkUnitsPerDay * 1.6);
      prev = p;
    }
  });

  it('does not jump when a far walk runs past midnight', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    const h = homeOf(s, v);
    const far = Array.from({ length: 720 }, (_, i) => [h[0] + Math.cos(i) * 22, h[1] + Math.sin(i) * 22]).find(([x, y]) => walkable(s, x, y))!;
    tree.x = far[0];
    tree.y = far[1];
    tree.amount = 100;
    at(s, v, 0.995);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id, dayFraction: 0.995 } })).toBeNull();
    const before = villagerPosition(s, v, 0.9999, true);
    s.day += 1;
    startDay(s);
    const after = villagerPosition(s, v, 0, true);
    expect(dist(before, after)).toBeLessThan(1.4); // in by the door at night, out by the gate in the morning
  });
});
