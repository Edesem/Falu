import { bedtimeOf } from './bedtime';
import { leaveWorkOn } from './dayHours';
import { lookToEvening, lookToMorning } from './lookAhead';
import { pointAlong } from './pathfinding';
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
    const fresh = structuredClone(s); // remembers nothing of last night
    const twin = fresh.villagers.find((v) => v.id === stroller.id)!;
    expect(villagerPosition(s, stroller, 0.45, true)).not.toEqual([x, y]);
    for (const f of [0.1, 0.3, 0.5, 0.7]) expect(villagerPosition(s, stroller, f, true)).toEqual(villagerPosition(fresh, twin, f, true));
  });

  it('does not follow a way found the evening before through something put down since', () => {
    const { s } = countedVillage();
    const stroller = s.villagers.find((v) => v.id === 3)!; // lives a few steps from the street
    stroller.job = 'idle';
    s.villagers = [stroller];
    everyone(s, 1);
    lookToMorning(s, stroller);
    const trial = structuredClone(s);
    trial.day++;
    everyone(trial, 0.1);
    // Halfway along the first walk of the day, from the door to the street.
    const [, plan] = exportStrolls(trial)[0];
    const first = plan.legs.find((l) => l.path.length > 1)!;
    const [x, y] = pointAlong(first.path, 0.5);
    s.nodes = [...s.nodes, { id: 99999, kind: 'stone', x, y, amount: 9 }];
    s.day++;
    const twin = structuredClone(s);
    everyone(s, 0.1);
    everyone(twin, 0.1);
    expect(exportStrolls(s)[0][1].legs).toEqual(exportStrolls(twin)[0][1].legs);
    expect(exportStrolls(s)[0][1].legs).not.toEqual(plan.legs);
  });

  it.each<[string, (s: GameState) => void]>([
    ['a house has grown', (s) => void Object.assign(s.buildings.find((b) => b.kind === 'house')!, { house: { size: 'large' } })],
    ['a tree has gone', (s) => void (s.nodes = s.nodes.slice(1))],
    ['the green is dressed for a festival', (s) => void (s.festival.history = [{ id: 'harvest', day: s.day, held: true } as never])],
  ])('lays the stroll out afresh when %s overnight, as a game loaded that night would', (_, change) => {
    const { s, looks } = countedVillage();
    const stroller = s.villagers.find((v) => v.age >= 15)!;
    stroller.job = 'idle';
    s.villagers = [stroller];
    if (!s.buildings.some((b) => b.kind === 'green')) s.buildings.push({ ...s.buildings[0], id: 9999, kind: 'green', x: 3, y: 3, rot: 0, done: true, familyId: undefined });
    s.map.paths = [];
    everyone(s, 1);
    const morning = () => {
      looks();
      villagerPosition(s, stroller, 0.3, true);
      return looks();
    };
    lookToMorning(s, stroller);
    s.day++;
    expect(morning()).toBe(0);
    lookToMorning(s, stroller);
    s.day++;
    change(s);
    expect(morning()).toBeGreaterThan(s.nodes.length / 2); // laying a walk out goes through every node
  });

  it('looks for nothing on a festival evening, when the green is cleared overnight and every way is forgotten', () => {
    const { s, looks } = countedVillage();
    s.buildings = s.buildings.filter((b) => b.kind !== 'green');
    s.buildings.push({ ...s.buildings[0], id: 9999, kind: 'green', x: 3, y: 3, rot: 0, done: true, familyId: undefined });
    s.festival.history = [{ id: 'harvest', day: s.day, held: true } as never];
    looks();
    for (const v of s.villagers) lookToMorning(s, v);
    expect(looks()).toBe(0);
    s.festival.history = [];
    for (const v of s.villagers) lookToMorning(s, v);
    expect(looks()).toBeGreaterThan(0);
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
