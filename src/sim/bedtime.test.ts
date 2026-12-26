import { houseLayout } from './houseLayout';
import balance from './balance.json';
import { addBuilding } from './building';
import { allIndoors, bedOf, bedtimeOf, isIndoors } from './bedtime';
import { pointInObb } from './geom';
import { wayTo, WORK_DAY } from './orders';
import { campTonight, villagerPosition } from './positions';
import { createFullVillage } from './state';
import { dayFractionAt, GameStore, msAtDayFraction } from './store';
import { FESTIVALS, setFestivalCalendar } from './festival';

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
afterEach(() => setFestivalCalendar(FESTIVALS));

const houseOf = (s: ReturnType<typeof createFullVillage>, familyId: number) => s.buildings.find((b) => b.kind === 'house' && b.familyId === familyId)!;

describe('going to bed', () => {
  const s = createFullVillage();

  it('sends each villager to the side door of their own house, not to the yard', () => {
    for (const v of s.villagers) {
      if (campTonight(s, v)) continue; // the fisher, whose water is too far to come home from
      const house = houseOf(s, v.familyId);
      const at = villagerPosition(s, v, 0.99, true);
      expect([...at]).toEqual([...bedOf(s, v)!]);
      // In the wall towards its yard, which is on the right of some houses and the left of others.
      const dx = at[0] - house.x;
      const dy = at[1] - house.y;
      const side = dx * Math.cos(house.rot) + dy * Math.sin(house.rot);
      const l = houseLayout(house);
      expect((side - l.centre) * l.side).toBeCloseTo(l.width / 2, 6);
    }
  });

  it('counts someone as indoors only once they have reached the door in the evening', () => {
    const v = s.villagers[0];
    expect(isIndoors(s, v, 0.3)).toBe(false);
    expect(isIndoors(s, v, 0)).toBe(false); // the morning: they are on their way out
    expect(isIndoors(s, v, 0.99)).toBe(true);
  });

  it('starts them on the same doorstep in the morning', () => {
    const v = s.villagers[0];
    expect(villagerPosition(s, v, 0, true)).toEqual(bedOf(s, v)!.step);
  });

  it('is bedtime at the first moment everyone is indoors', () => {
    const t = bedtimeOf(s);
    expect(t).toBeGreaterThanOrEqual(WORK_DAY.leaveWork);
    expect(t).toBeLessThan(1);
    expect(allIndoors(s, t)).toBe(true);
    if (t > WORK_DAY.leaveWork) expect(allIndoors(s, t - 0.001)).toBe(false);
  });

  it('ends the day a few seconds after the last villager is in', () => {
    expect(balance.nightSeconds).toBeLessThanOrEqual(5);
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    let ms = 0;
    while (!allIndoors(g.state, g.dayFraction) || g.dayFraction < WORK_DAY.leaveWork) {
      g.elapse(100);
      ms += 100;
      expect(ms).toBeLessThan(balance.secondsPerDay * 1200); // a long walk home may run on past the usual night
    }
    expect(g.state.day).toBe(0);
    g.elapse(balance.nightSeconds * 1000);
    expect(g.state.day).toBe(1);
  });

  it('gives a family with no house the barn to sleep in', () => {
    const w = createFullVillage();
    w.buildings = w.buildings.filter((b) => b.kind !== 'house');
    const hall = addBuilding(w, 'villageHall', { x: 20, y: 20, rot: 0 }, { done: true });
    const v = w.villagers[0];
    expect(isIndoors(w, v, 0.99)).toBe(true);
    expect(pointInObb(villagerPosition(w, v, 0.99, true), hall)).toBe(true);
  });
});

describe('the clock at dusk', () => {
  it('keeps time when the last villager only gets home at the very end of the day', () => {
    const length = msAtDayFraction(1, balance.nightStartsAt, 1);
    expect(length).toBeCloseTo(msAtDayFraction(0.5) * 2);
    expect(dayFractionAt(length / 2, balance.nightStartsAt, 1)).toBeCloseTo(0.5);
  });

  it('tells the screen about the loads that arrive as the working day ends', () => {
    const g = new GameStore(createFullVillage());
    g.setSpeed('normal');
    g.elapse(msAtDayFraction(WORK_DAY.leaveWork) - 1);
    g.state.villagers[0].carrying = { resource: 'wood', amount: 3 };
    const seen = g.version;
    g.elapse(2);
    expect(g.state.villagers[0].carrying).toBeUndefined();
    expect(g.version).toBeGreaterThan(seen);
  });
});

describe('a door the trees have closed round', () => {
  it('is walked to straight, without searching the map for a way each time', () => {
    const w = createFullVillage();
    const v = w.villagers[0];
    const step = bedOf(w, v)!.step!;
    // A ring of boulders round the doorstep, at a distance, so the step itself is free but nothing leads to it.
    const ring = Array.from({ length: 12 }, (_, i) => ({ id: 9000 + i, kind: 'outcrop' as const, x: step[0] + Math.cos((i / 12) * Math.PI * 2) * 1.5, y: step[1] + Math.sin((i / 12) * Math.PI * 2) * 1.5, amount: 1 }));
    w.nodes = ring;
    const from: [number, number] = [step[0] + 8, step[1] + 8];
    expect(wayTo(w, from, bedOf(w, v)!)).toEqual([from, bedOf(w, v)!]);
  });
});
