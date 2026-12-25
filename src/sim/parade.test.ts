import balance from './balance.json';
import { addBuilding } from './building';
import { hoursOn } from './dayHours';
import { paradeToday } from './festival';
import { houseSpot, walkUnitsPerDay } from './orders';
import { paradeHead, paradeOrder, paradeRoute } from './parade';
import { festivalDancing, marchingMusician, partsAt, villagerPosition } from './positions';
import { travelLength } from './roads';
import { inSolid } from './solid';
import type { Villager } from './state';
import { SZURET_DAY, szuretVillage } from './testing/szuretVillage';

const P = balance.festival.parade;

const steps = (from: number, to: number, by = 0.002) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the walking parade', () => {
  it('is only on the szüret evening with the dressed cart', () => {
    expect(paradeToday(szuretVillage('parade'))).toBe(true);
    const plain = szuretVillage('none');
    expect(paradeToday(plain)).toBe(false);
    expect(paradeHead(plain, 0.87)).toBeUndefined();
    const s = szuretVillage('parade');
    s.day = SZURET_DAY + 1;
    expect(paradeToday(s)).toBe(false);
  });

  it('leaves everyone on the green without the cart', () => {
    const plain = szuretVillage('none');
    const { gatherAt } = hoursOn(plain.day);
    for (const v of plain.villagers) {
      const first = villagerPosition(plain, v, gatherAt + 0.01);
      for (const t of steps(gatherAt + 0.01, partsAt(plain) - 0.002, 0.01)) expect(villagerPosition(plain, v, t)).toEqual(first);
    }
  });

  it('starts and ends at the green, passes a house, and stays within the evening', () => {
    const s = szuretVillage('parade');
    const route = paradeRoute(s);
    expect(dist(route[0], [14, 14])).toBeLessThan(2);
    expect(dist(route[route.length - 1], [14, 14])).toBeLessThan(2);
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(route.some((p) => dist(p, houseSpot(s, house)) < 0.01)).toBe(true);
    const budget = (P.until - hoursOn(s.day).gatherAt) * walkUnitsPerDay(s) - P.maxTail;
    expect(travelLength(s.map, route)).toBeLessThanOrEqual(budget);
  });

  it('is not walked when every house is too far', () => {
    const s = szuretVillage('parade', [[50, 50]]);
    expect(paradeRoute(s)).toEqual([]);
    expect(paradeHead(s, 0.87)).toBeUndefined();
    const v = s.villagers[0];
    expect(villagerPosition(s, v, 0.87)).toEqual(villagerPosition(s, v, 0.89));
    expect(festivalDancing(s, v, 0.87)).toBe(true);
  });

  it('passes by a house that is walled in', () => {
    const s = szuretVillage('parade', [[20, 14], [20, 18]]);
    for (const [x, y] of [[19, 13], [19, 14], [19, 15], [20, 13], [21, 13], [21, 14], [21, 15], [20, 15]]) {
      addBuilding(s, 'house', { x, y, rot: 0 }, { done: true });
    }
    const shut = s.buildings.find((b) => b.kind === 'house' && b.x === 20 && b.y === 14)!;
    expect(paradeRoute(s).length).toBeGreaterThan(0);
    expect(paradeRoute(s).some((p) => dist(p, houseSpot(s, shut)) < 0.01)).toBe(false);
  });

  it('lets nobody set out who could not be back in time', () => {
    const lead = balance.festival.parade.leadLegs;
    balance.festival.parade.leadLegs = 0;
    try {
      const s = szuretVillage('parade', [[22.4, 14]], 30);
      expect(paradeRoute(s).length).toBeGreaterThan(0);
      const most = walkUnitsPerDay(s) * 0.002 * balance.paths.speedBoost + 0.3;
      for (const v of s.villagers) {
        let was = villagerPosition(s, v, P.until - 0.01);
        for (const t of steps(P.until - 0.008, P.until + 0.004)) {
          const now = villagerPosition(s, v, t);
          expect(dist(was, now)).toBeLessThanOrEqual(most);
          was = now;
        }
      }
    } finally {
      balance.festival.parade.leadLegs = lead;
    }
  });

  it('takes the whole village along, wherever the house it visits is', () => {
    for (const house of [[17.35, 8.2], [20, 18], [6, 14], [14, 22]] as [number, number][]) {
      const s = szuretVillage('parade', [house], 45);
      expect(paradeRoute(s).length, `${house}`).toBeGreaterThan(0);
      const { gatherAt } = hoursOn(s.day);
      const half = (gatherAt + P.until) / 2;
      const at = (v: Villager, t: number) => villagerPosition(s, v, t);
      expect(s.villagers.filter((v) => dist(at(v, half), at(v, P.until)) < 1).length, `${house}`).toBe(0);
    }
  });

  it('parks the cart before the company is back on the green', () => {
    const s = szuretVillage('parade');
    expect(paradeHead(s, P.until - 0.001)).toBeUndefined();
  });

  it('keeps the way back clear of the way out, so the cart does not drive through the line', () => {
    const s = szuretVillage('parade', [[20, 14], [20, 18]], 30);
    let near = 0;
    let all = 0;
    for (const t of steps(hoursOn(s.day).gatherAt, P.until, 0.0002)) {
      const head = paradeHead(s, t);
      if (!head) continue;
      // The middle of the cart and its ox, which reach ahead of where the cart is.
      const [cos, sin] = [Math.cos(head.angle), Math.sin(head.angle)];
      const [x, y] = [head.x + cos * 0.3, head.y + sin * 0.3];
      for (const v of s.villagers) {
        const [px, py] = villagerPosition(s, v, t);
        all++;
        if (Math.abs((px - x) * cos + (py - y) * sin) < 0.55 && Math.abs((py - y) * cos - (px - x) * sin) < 0.2) near++;
      }
    }
    // Setting out and turning at a door they still brush past it.
    expect(near / all).toBeLessThan(0.015);
  });

  it('keeps no place in the line for someone sent elsewhere', () => {
    const s = szuretVillage('parade');
    s.villagers[2].task = { type: 'go', x: 30, y: 30 } as Villager['task'];
    expect(paradeOrder(s).map((v) => v.id)).not.toContain(s.villagers[2].id);
  });

  it('has the musicians play as they walk', () => {
    const s = szuretVillage('parade');
    const { gatherAt } = hoursOn(s.day);
    const [fiddler, other] = s.villagers;
    expect(marchingMusician(s, fiddler, gatherAt + 0.01)).toBe(true);
    expect(marchingMusician(s, other, gatherAt + 0.01)).toBe(false);
    expect(marchingMusician(s, fiddler, P.until)).toBe(false);
  });

  it('puts the musicians first, then the dancers', () => {
    const s = szuretVillage('parade');
    const order = paradeOrder(s);
    expect(order[0].job).toBe('musician');
    expect(order.slice(1, 3).every((v) => v.age === 20)).toBe(true);
    expect(order).toHaveLength(s.villagers.length);
  });

  it('moves people along at no more than a walking pace, and brings them back', () => {
    const s = szuretVillage('parade', [[20, 14], [20, 18]], 60);
    const { gatherAt } = hoursOn(s.day);
    const partAt = partsAt(s);
    // On a paved path a walk is faster; a flank swaps over where the street turns back.
    const most = walkUnitsPerDay(s) * 0.002 * balance.paths.speedBoost + 0.3;
    for (const v of [s.villagers[0], s.villagers[1], s.villagers[30], s.villagers[59]]) {
      let was = villagerPosition(s, v, gatherAt - 0.02);
      for (const t of steps(gatherAt - 0.018, partAt + 0.02)) {
        const now = villagerPosition(s, v, t);
        expect(dist(was, now)).toBeLessThanOrEqual(most);
        // After the company parts they walk home, indoors.
        if (t < partAt) expect(inSolid(s.buildings, now[0], now[1])).toBe(false);
        was = now;
      }
      expect(dist(villagerPosition(s, v, P.until), [14, 14])).toBeLessThan(2);
    }
  });

  it('takes the marchers past the houses, with no dancing until they are back', () => {
    const s = szuretVillage('parade');
    const { gatherAt } = hoursOn(s.day);
    const v = s.villagers[0];
    const far = Math.max(...steps(gatherAt, P.until).map((t) => dist(villagerPosition(s, v, t), [14, 14])));
    expect(far).toBeGreaterThan(4);
    expect(festivalDancing(s, v, gatherAt + 0.01)).toBe(false);
    expect(festivalDancing(s, v, P.until + 0.005)).toBe(true);
  });

  it('is led by the cart', () => {
    const s = szuretVillage('parade');
    const { gatherAt } = hoursOn(s.day);
    const head = paradeHead(s, gatherAt + 0.01)!;
    const musician = villagerPosition(s, s.villagers[0], gatherAt + 0.01);
    expect(dist([head.x, head.y], musician)).toBeLessThan(2);
    expect(Number.isFinite(head.angle)).toBe(true);
    expect(paradeHead(s, P.until)).toBeUndefined();
    expect(paradeHead(s, gatherAt - 0.001)).toBeUndefined();
  });

  it('does not wait for someone who works far off, and leaves out one sent elsewhere', () => {
    const s = szuretVillage('parade');
    const { gatherAt } = hoursOn(s.day);
    const [far, sent] = [s.villagers[1], s.villagers[2]];
    far.stay = { x: 60, y: 60 } as Villager['stay'];
    sent.task = { type: 'go', x: 30, y: 30 } as Villager['task'];
    const at = villagerPosition(s, far, gatherAt + 0.01);
    expect(dist(at, [14, 14])).toBeGreaterThan(5);
    const without = szuretVillage('none');
    without.villagers[2].task = { type: 'go', x: 30, y: 30 } as Villager['task'];
    expect(villagerPosition(s, sent, gatherAt + 0.01)).toEqual(villagerPosition(without, without.villagers[2], gatherAt + 0.01));
  });
});
