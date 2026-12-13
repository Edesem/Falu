import balance from '../sim/balance.json';
import { createFullVillage } from '../sim/state';
import { dropOffPoint, walkable, WORK_DAY } from '../sim/orders';
import { applyCommand } from '../sim/commands';
import { homeOf, villagerPosition } from './positions';

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('walk pace to an object vs open ground', () => {
  for (const startF of [0, 0.3]) {
    it(`covers the same ground per day (ordered at ${startF})`, () => {
      const probe = (kind: 'move' | 'tree') => {
        const s = createFullVillage(1);
        const v = s.villagers.find((x) => x.age >= 20)!;
        const h = homeOf(s, v);
        const tree = s.nodes.find((n) => n.kind === 'tree')!;
        const spot = Array.from({ length: 360 }, (_, i) => [h[0] + Math.cos(i) * 18, h[1] + Math.sin(i) * 18]).find(([x, y]) => walkable(s, x, y))!;
        tree.x = spot[0];
        tree.y = spot[1];
        tree.amount = 100;
        const from = villagerPosition(s, v, startF, true);
        const target = kind === 'tree' ? ({ type: 'node', id: tree.id, dayFraction: startF, from } as const) : ({ type: 'point', x: spot[0], y: spot[1], dayFraction: startF, from } as const);
        expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target })).toBeNull();
        const p0 = villagerPosition(s, v, startF, true);
        // Short enough that the gatherer is still on the way out: a load is 10 seconds of work now, so the route loops within minutes.
        const p1 = villagerPosition(s, v, startF + 0.01, true);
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
    const from = villagerPosition(s, v, 0.3, true);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: b.id, dayFraction: 0.3, from } })).toBeNull();
    expect(dist(villagerPosition(s, v, 0.3, true), from)).toBeLessThan(1e-6);
  });
});

describe('a gatherer ordered from a spot', () => {
  it('never jumps while walking out, waiting and joining the loop, and carries loads to the house door', () => {
    for (const startF of [0, 0.15, 0.3, 0.45, 0.6]) {
      const s = createFullVillage(1);
      const v = s.villagers.find((x) => x.age >= 20)!;
      const tree = s.nodes.find((n) => n.kind === 'tree')!;
      const from = villagerPosition(s, v, startF, true);
      expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id, dayFraction: startF, from } })).toBeNull();
      let prev = villagerPosition(s, v, startF, true);
      for (let f = startF + 0.002; f <= WORK_DAY.leaveWork; f += 0.002) {
        const p = villagerPosition(s, v, f, true);
        expect(dist(p, prev)).toBeLessThan(0.002 * balance.orders.walkUnitsPerDay * 1.5); // a step is at most the walking pace
        prev = p;
      }
    }
  });

  it('does not jump where the walk from a spot hands over to the work route', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    tree.amount = 100;
    const door = villagerPosition(s, v, 0.2, true);
    // A tree close to the door, so the walk from the spot is short and the route takes over mid-day.
    const h = dropOffPoint(s, v);
    tree.x = h[0] + 4;
    tree.y = h[1];
    // Sent from the far side of the tree from where they live.
    const from = [2 * tree.x - door[0], 2 * tree.y - door[1]];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id, dayFraction: 0.2, from: from as [number, number] } })).toBeNull();
    const dt = 0.0002;
    let prev = villagerPosition(s, v, 0.2, true);
    for (let f = 0.2 + dt; f <= WORK_DAY.leaveWork; f += dt) {
      const p = villagerPosition(s, v, f, true);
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
    const from = villagerPosition(s, v, 0.995, true);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id, dayFraction: 0.995, from } })).toBeNull();
    const before = villagerPosition(s, v, 0.9999, true);
    s.day += 1;
    const after = villagerPosition(s, v, 0, true);
    expect(dist(before, after)).toBeLessThan(0.5);
  });
});
