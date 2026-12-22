import balance from './balance.json';
import { addBuilding } from './building';
import { allIndoors, bedOf, bedtimeOf, isIndoors } from './bedtime';
import { pointInObb } from './geom';
import { WORK_DAY } from './orders';
import { villagerPosition } from './positions';
import { createFullVillage } from './state';
import { GameStore } from './store';
import { FESTIVALS, setFestivalCalendar } from './festival';

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
afterEach(() => setFestivalCalendar(FESTIVALS));

const houseOf = (s: ReturnType<typeof createFullVillage>, familyId: number) => s.buildings.find((b) => b.kind === 'house' && b.familyId === familyId)!;

describe('going to bed', () => {
  const s = createFullVillage();

  it('sends each villager to the side door of their own house, not to the yard', () => {
    for (const v of s.villagers) {
      const house = houseOf(s, v.familyId);
      const at = villagerPosition(s, v, 0.99, true);
      expect([...at]).toEqual([...bedOf(s, v)!]);
      expect(pointInObb(at, house)).toBe(true);
      // The side of the house: further to the side of its middle than to the front or back.
      const dx = at[0] - house.x;
      const dy = at[1] - house.y;
      const side = dx * Math.cos(house.rot) + dy * Math.sin(house.rot);
      expect(side).toBeGreaterThan(0.2);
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
      expect(ms).toBeLessThan(balance.secondsPerDay * 1000);
    }
    expect(g.state.day).toBe(0);
    g.elapse(balance.nightSeconds * 1000);
    expect(g.state.day).toBe(1);
  });

  it('gives a family with no house the barn to sleep in', () => {
    const w = createFullVillage();
    w.buildings = w.buildings.filter((b) => b.kind !== 'house');
    const hall = addBuilding(w, 'villageHall', { x: 30, y: 30, rot: 0 }, { done: true });
    const v = w.villagers[0];
    expect(isIndoors(w, v, 0.99)).toBe(true);
    expect(pointInObb(villagerPosition(w, v, 0.99, true), hall)).toBe(true);
  });
});
