import balance from './balance.json';
import { addBuilding } from './building';
import { bedtimeOf } from './bedtime';
import { applyCommand } from './commands';
import { stepWork } from './orders';
import { deserialize, serialize } from './save';
import { hoursOf, hoursOn } from './dayHours';
import { villagerPosition } from './positions';
import { createFullVillage } from './state';
import { DUSK_REFUSAL, GameStore, msAtDayFraction } from './store';
import { ambienceLevels } from '../audio/ambience';
import { FESTIVALS, setFestivalCalendar } from './festival';

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
afterEach(() => setFestivalCalendar(FESTIVALS));

const WINTER = 3 * balance.daysPerSeason;

function winterStore() {
  const s = createFullVillage();
  s.day = WINTER + 3;
  const g = new GameStore(s);
  g.setSpeed('normal');
  return g;
}

describe('the hours of a winter day', () => {
  it('stops work and sets the sun earlier than in the rest of the year', () => {
    expect(hoursOn(WINTER)).toBe(hoursOf('winter'));
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      expect(hoursOf('winter').leaveWork).toBeLessThan(hoursOf(season).leaveWork);
      expect(hoursOf('winter').sunset).toBeLessThan(hoursOf(season).sunset);
    }
  });

  it('leaves time to walk to the evening, and ends it before the night', () => {
    for (const season of ['spring', 'winter'] as const) {
      const h = hoursOf(season);
      expect(h.gatherAt - h.leaveWork).toBeGreaterThanOrEqual(0.06 - 1e-9);
      expect(h.partAt).toBeGreaterThan(h.gatherAt);
      expect(h.partAt).toBeLessThan(1);
    }
  });

  it('gives the longer evening to the fonó', () => {
    const winter = hoursOf('winter');
    const usual = hoursOf('spring');
    expect(winter.partAt - winter.gatherAt).toBeGreaterThan(usual.partAt - usual.gatherAt);
  });

  it('refuses orders from the winter dusk on', () => {
    const g = winterStore();
    const id = g.state.villagers[0].id;
    g.setDayFraction(hoursOf('winter').leaveWork + 0.01);
    expect(g.dispatch({ type: 'setJob', villagerId: id, job: 'idle' })).toBe(DUSK_REFUSAL);
  });

  it('plays the dark winter evening out before the night is fast-forwarded', () => {
    const g = winterStore();
    g.elapse(msAtDayFraction(hoursOf('winter').restAt) - 100);
    expect(g.state.day).toBe(WINTER + 3);
    expect(g.dayFraction).toBeCloseTo(hoursOf('winter').restAt, 2);
    expect(bedtimeOf(g.state)).toBeGreaterThanOrEqual(hoursOf('winter').restAt);
  });

  it('lets the birds fall silent at the winter sunset', () => {
    expect(ambienceLevels('winter', hoursOf('winter').sunset).birds).toBe(0);
  });

  it('opens the fonó at the winter sunset and keeps the company into the dark', () => {
    const s = createFullVillage();
    s.day = WINTER + 5;
    const fono = addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    s.fono.warm = true;
    for (const v of s.villagers) v.job = 'idle';
    const v = s.villagers.find((x) => x.age >= 17 && x.spouseId !== undefined)!;
    const h = hoursOf('winter');
    for (const f of [h.gatherAt + 0.03, h.partAt - 0.01]) {
      const [x, y] = villagerPosition(s, v, f);
      expect(Math.hypot(x - fono.x, y - fono.y)).toBeLessThan(2);
    }
  });
});

describe('a winter save from before the shorter day', () => {
  it('still ends its working day: saved past the new quitting time, the gatherers go home', () => {
    const s = createFullVillage();
    s.day = WINTER + 3;
    const v = s.villagers[0];
    s.nodes = [{ id: 7001, kind: 'tree', x: v.familyId + 40, y: 30, amount: 50 } as (typeof s.nodes)[number]];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: 7001 } })).toBeNull();
    s.dayClock = 0.75; // the old quitting time was 0.79

    const loaded = deserialize(serialize(s));
    stepWork(loaded, 0.8);

    const task = loaded.villagers.find((x) => x.id === v.id)!.task;
    expect(task?.type === 'gather' && task.dusk).toBeTruthy();
  });
});
