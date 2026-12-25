import { bedtimeOf } from './bedtime';
import { leaveWorkOn } from './dayHours';
import { lookToEvening, lookToMorning } from './lookAhead';
import { villagerPosition } from './positions';
import { GameStore } from './store';
import { createFullVillage, type GameState } from './state';
import { exportStrolls } from './stroll';
import { memoryStorage } from './testing/memoryStorage';
import { advanceDay } from './tick';

/** A village at work, with every look at where a tree, bush or stone stands counted: searching for a way takes many, remembering one takes none. */
function countedVillage(): { s: GameState; looks: () => number } {
  const s = createFullVillage(3);
  advanceDay(s);
  let looks = 0;
  for (const n of s.nodes) {
    if (n.kind === 'sheep') continue;
    const x = n.x;
    Object.defineProperty(n, 'x', { enumerable: true, get: () => (looks++, x) });
  }
  return {
    s,
    looks: () => {
      const n = looks;
      looks = 0;
      return n;
    },
  };
}

const everyone = (s: GameState, at: number) => s.villagers.map((v) => villagerPosition(s, v, at, true));

describe('looking ahead', () => {
  it('leaves no way home to be searched for at dusk, and changes none', () => {
    const plain = countedVillage();
    everyone(plain.s, 0.5);
    plain.looks();
    const bedtime = bedtimeOf(plain.s);
    expect(plain.looks()).toBeGreaterThan(0);

    const { s, looks } = countedVillage();
    everyone(s, 0.5);
    for (const v of s.villagers) lookToEvening(s, v);
    looks();
    expect(bedtimeOf(s)).toBe(bedtime);
    expect(looks()).toBe(0);
  });

  it('leaves a stroller free to change their walk when the village changes', () => {
    const { s } = countedVillage();
    for (const v of s.villagers) v.job = 'idle';
    everyone(s, 0.3);
    const before = structuredClone(exportStrolls(s));
    expect(before.length).toBeGreaterThan(0);
    for (const v of s.villagers) lookToEvening(s, v);
    expect(exportStrolls(s)).toEqual(before);
  });

  it('does not send a stroller through something put down overnight', () => {
    const { s } = countedVillage();
    const stroller = s.villagers.find((v) => v.age >= 15)!;
    stroller.job = 'idle';
    s.map.paths = []; // with no street to keep to, they potter about the grass
    everyone(s, 1);
    lookToMorning(s, stroller);
    const walk = structuredClone(s);
    advanceDay(walk);
    const [x, y] = villagerPosition(walk, walk.villagers.find((v) => v.id === stroller.id)!, 0.45, true);
    advanceDay(s);
    s.nodes = [...s.nodes, { id: 99999, kind: 'outcrop', x, y, amount: 9 }];
    const fresh = structuredClone(s);
    const twin = fresh.villagers.find((v) => v.id === stroller.id)!;
    expect(villagerPosition(s, stroller, 0.45, true)).not.toEqual([x, y]);
    for (const f of [0.1, 0.3, 0.5, 0.7]) expect(villagerPosition(s, stroller, f, true)).toEqual(villagerPosition(fresh, twin, f, true));
  });

  it('leaves no way to work or stroll to be worked out at dawn, and changes none', () => {
    const morning = (ahead: boolean) => {
      const { s, looks } = countedVillage();
      s.villagers.filter((v) => v.age >= 15).forEach((v, i) => i % 2 && (v.job = 'idle'));
      for (const v of s.villagers) if (v.job === 'woodcutter') v.job = 'farmer'; // a tree felled overnight is looked at again
      everyone(s, leaveWorkOn(s.day));
      everyone(s, 1);
      if (ahead) for (const v of s.villagers) lookToMorning(s, v);
      const tonight = everyone(s, 1);
      const day = s.day;
      advanceDay(s);
      expect(s.day).toBe(day + 1);
      looks();
      return { at: [everyone(s, 0.02), everyone(s, 0.3)], looks: looks(), tonight };
    };
    const [plain, ahead] = [morning(false), morning(true)];
    expect(ahead.at).toEqual(plain.at);
    expect(ahead.tonight).toEqual(plain.tonight);
    expect(plain.looks).toBeGreaterThan(0);
    expect(ahead.looks).toBe(0);
  });
});

describe('the store looks ahead', () => {
  it('leaves nothing to search for in the frame dusk falls, nor when the morning is first drawn', () => {
    const { s, looks } = countedVillage();
    // Nobody on a round, whose place at dusk is known only then, nor felling trees.
    for (const v of s.villagers) v.job = 'idle';
    s.events.away = [];
    const store = new GameStore(s, memoryStorage());
    store.setDayFraction(0.7);
    store.setSpeed('normal');
    everyone(s, store.dayFraction);
    const dusk = leaveWorkOn(s.day);
    let most = 0; // looks in the busiest frame of the evening and night, which has one villager's search at most
    const frame = () => {
      looks();
      store.elapse(50);
      const own = looks();
      everyone(s, store.dayFraction);
      return { own, drawing: looks() };
    };

    let last = frame();
    while (store.dayFraction < dusk) last = frame();
    expect(last).toEqual({ own: 0, drawing: 0 });
    const { day } = s;
    while (s.day === day) {
      last = frame();
      if (s.day === day) most = Math.max(most, last.own + last.drawing);
    }
    expect(last.drawing).toBe(0);
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(4 * s.nodes.length);
  });
});
