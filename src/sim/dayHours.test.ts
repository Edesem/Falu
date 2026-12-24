import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { stepWork } from './orders';
import { deserialize, serialize } from './save';
import { hoursOf, hoursOn } from './dayHours';
import { partsAt, villagerPosition } from './positions';
import { createFullVillage, type GameState } from './state';
import { memoryStorage } from './testing/memoryStorage';
import { clockHour } from '../view/daylight';
import { DUSK_REFUSAL, GameStore } from './store';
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

/** A storage holding one save of this village, at dawn. */
function saved(state: GameState) {
  const storage = memoryStorage();
  new GameStore(state).save(storage);
  return storage;
}

/** Real milliseconds from the end of work to the next morning. */
function eveningMs(g: GameStore): number {
  const day = g.state.day;
  g.setSpeed('normal');
  for (let t = 0; t < 200_000 && g.dayFraction < hoursOn(day).leaveWork; t += 100) g.elapse(100);
  expect(g.dayFraction).toBeGreaterThanOrEqual(hoursOn(day).leaveWork);
  let ms = 0;
  while (g.state.day === day && ms < 200_000) {
    g.elapse(100);
    ms += 100;
  }
  return ms;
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

  it('sends the winter company home by seven in the evening', () => {
    expect(clockHour(hoursOf('winter').partAt, 'winter')).toBeLessThanOrEqual(19);
  });

  it('refuses orders from the winter dusk on', () => {
    const g = winterStore();
    const id = g.state.villagers[0].id;
    g.setDayFraction(hoursOf('winter').leaveWork + 0.01);
    expect(g.dispatch({ type: 'setJob', villagerId: id, job: 'idle' })).toBe(DUSK_REFUSAL);
  });

  it.each([false, true])('hurries through the winter evening once work stops (fonó open: %s)', (fonoLit) => {
    const g = winterStore();
    if (fonoLit) {
      addBuilding(g.state, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
      g.state.fono.warm = true;
      g.load(saved(g.state)); // the night's pace is fixed at dawn, so start the day afresh
    }
    expect(eveningMs(g)).toBeLessThan(15_000);
  });

  it('keeps the company out until nine on a festival night', () => {
    setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'carolling'));
    const s = createFullVillage();
    s.day = WINTER + 3;
    expect(partsAt(s)).toBe(hoursOf('winter').partAt);
    s.festival.history = [{ day: s.day, id: 'carolling', held: true } as NonNullable<typeof s.festival.history>[number]];
    expect(clockHour(partsAt(s), 'winter')).toBeGreaterThan(21);
  });

  it('plays a festival evening at the ordinary pace', () => {
    setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'carolling'));
    const g = winterStore();
    g.state.festival.history = [{ day: g.state.day, id: 'carolling', held: true } as NonNullable<typeof g.state.festival.history>[number]];
    g.load(saved(g.state));
    g.setSpeed('normal');
    expect(eveningMs(g)).toBeGreaterThan(20_000);
  });

  it('comes back at the same moment of a hurried evening from a save', () => {
    const g = winterStore();
    const h = hoursOf('winter');
    for (let t = 0; t < 200_000 && g.dayFraction < (h.leaveWork + h.partAt) / 2; t += 100) g.elapse(100);
    const storage = memoryStorage();
    g.save(storage);
    const loaded = new GameStore();
    expect(loaded.load(storage)).toBe(true);
    expect(loaded.dayFraction).toBeCloseTo(g.dayFraction, 6);
    g.elapse(500);
    loaded.setSpeed('normal');
    loaded.elapse(500);
    expect(loaded.dayFraction).toBeCloseTo(g.dayFraction, 6);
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

  it('never hurries someone to a fonó too far to reach before the company breaks up', () => {
    const s = createFullVillage(1);
    s.day = WINTER + 5;
    s.map.paths = [];
    addBuilding(s, 'spinningHouse', { x: 55, y: 40, rot: 0 }, { done: true });
    s.fono.warm = true;
    const v = s.villagers.find((x) => x.age >= 17 && x.spouseId !== undefined)!;
    v.job = 'idle';
    s.villagers = [v];
    const step = 0.005;
    const most = step * balance.orders.walkUnitsPerDay * balance.orders.winterSpeed * 1.05;
    let [px, py] = villagerPosition(s, v, hoursOf('winter').leaveWork, true);
    for (let f = hoursOf('winter').leaveWork + step; f < 1; f += step) {
      const [x, y] = villagerPosition(s, v, f, true);
      expect(Math.hypot(x - px, y - py), `at ${f}`).toBeLessThanOrEqual(most);
      [px, py] = [x, y];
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
