import balance from './balance.json';
import { addBuilding } from './building';
import { YEAR_DAYS } from './calendar';
import { applyCommand } from './commands';
import { festivalById, festivalReadiness, holdFestival, prepareFestival, preparedToday, resetFestivalCalendar, FESTIVALS, setFestivalCalendar } from './festival';
import { walkUnitsPerDay } from './orders';
import { carolRoute, carolling, partsAt, villagerPosition } from './positions';
import carolStories from './carolStories.json';
import { createFullVillage, type Culture, type GameState, type Villager } from './state';
import { soundEventsBetween, takeSnapshot } from '../audio/events';

const CAROL_DAY = 3 * balance.daysPerSeason + festivalById('carolling').day - 1;

function singer(s: GameState, id: number, familyId = s.families[0].id): Villager {
  const v: Villager = { id, familyId, name: `Singer ${id}`, age: 20, job: 'idle', skills: {}, sex: 'f' };
  s.villagers.push(v);
  return v;
}

function carolDay(houses = 0, day = CAROL_DAY): GameState {
  const s = createFullVillage();
  s.day = day;
  s.nodes = [];
  addBuilding(s, 'spinningHouse', { x: 18, y: 14, rot: 0 }, { done: true });
  for (let i = 0; i < houses; i++) addBuilding(s, 'house', { x: 30 + i * 4, y: 30, rot: 0 }, { done: true, familyId: s.families[0].id });
  s.fono.warm = true;
  for (const id of [9001, 9002, 9003, 9004]) singer(s, id);
  s.resources.food = 100;
  applyCommand(s, { type: 'setFeast', amount: 20 });
  return s;
}

const villager = (s: GameState, id: number) => s.villagers.find((v) => v.id === id)!;
const STORIES: string[] = Object.values(carolStories).flatMap((v) => (Array.isArray(v) ? v : []));
const lines = (s: GameState) => s.log.map((l) => l.text).filter((t) => STORIES.includes(t));

afterEach(resetFestivalCalendar);

describe('the carol round is kept, not rebuilt for every singer (#529)', () => {
  it('gives the same route until the houses change', () => {
    const s = carolDay(3);
    const route = carolRoute(s);
    expect(carolRoute(s)).toBe(route);
    const house = addBuilding(s, 'house', { x: 30, y: 40, rot: 0 }, { done: true, familyId: s.families[0].id });
    const grown = carolRoute(s);
    expect(grown).toHaveLength(route.length + 1);
    house.x += 6;
    expect(carolRoute(s)).not.toEqual(grown);
    house.familyId = undefined;
    expect(carolRoute(s)).toHaveLength(route.length);
  });
});

describe('singers never jump (#530)', () => {
  it('moves each singer no faster than they walk, through the whole evening', () => {
    const s = carolDay(8);
    holdFestival(s, 'carolling');
    const step = 0.0002;
    for (const id of [9001, 9002, 9003, 9004]) {
      let at = villagerPosition(s, villager(s, id), 0.79, true);
      for (let f = 0.79 + step; f < 0.9995; f += step) {
        const next = villagerPosition(s, villager(s, id), f, true);
        // The step aside may change as fast as the walk itself does, never all at once.
        expect(Math.hypot(next[0] - at[0], next[1] - at[1]), `${id} at ${f}`).toBeLessThan(walkUnitsPerDay(s) * balance.paths.speedBoost * step * 2 + 0.02);
        at = next;
      }
    }
  });

  it('keeps singers apart at the fonó door', () => {
    const s = carolDay();
    holdFestival(s, 'carolling');
    const [a, b] = [9001, 9002].map((id) => villagerPosition(s, villager(s, id), 0.85));
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.2);
  });
});

describe('a singer with very far to come (#939)', () => {
  it('walks at their own pace and turns for home when the evening ends', () => {
    const s = carolDay(2);
    const v = villager(s, 9001);
    // Left standing far off by a finished building: that is where their evening starts from.
    v.task = { type: 'build', buildingId: -1 } as Villager['task'];
    v.job = 'builder';
    const site = addBuilding(s, 'house', { x: 250, y: 14, rot: 0 }, { done: false });
    v.task = { type: 'build', buildingId: site.id } as Villager['task'];
    holdFestival(s, 'carolling');
    const step = 0.0002;
    let at = villagerPosition(s, v, 0.7, true);
    for (let f = 0.7 + step; f < partsAt(s); f += step) {
      const next = villagerPosition(s, v, f, true);
      expect(Math.hypot(next[0] - at[0], next[1] - at[1]), `at ${f}`).toBeLessThan(walkUnitsPerDay(s) * balance.paths.speedBoost * step * 2 + 0.02);
      at = next;
    }
  });
});

describe('who sings is settled when the carolling is held (#532)', () => {
  it('a betrothal on the evening changes nothing, and nobody joins late', () => {
    const s = carolDay(2);
    holdFestival(s, 'carolling');
    villager(s, 9001).betrothedId = 9002;
    const late = singer(s, 9050);
    expect(carolling(s, villager(s, 9001), 0.86)).toBe(true);
    expect(carolling(s, late, 0.86)).toBe(false);
  });

  it('a save from before the singers were kept still has a round', () => {
    const s = carolDay(2);
    holdFestival(s, 'carolling');
    delete s.festival.history!.at(-1)!.singers;
    expect(carolling(s, villager(s, 9001), 0.86)).toBe(true);
  });
});

describe('carolling rough edges (#532)', () => {
  it('tells a different line the next year', () => {
    const told = [0, 1].map((year) => {
      const s = carolDay(0, CAROL_DAY + year * YEAR_DAYS);
      s.families[0].culture = 'hungarian';
      holdFestival(s, 'carolling');
      return lines(s).at(-1);
    });
    expect(told[0]).not.toBe(told[1]);
  });

  it.each<Culture>(['roma', 'saxon'])('has a chronicle line of its own for %s singers', (culture) => {
    const s = carolDay();
    s.families[0].culture = culture;
    holdFestival(s, 'carolling');
    expect(lines(s).at(-1)).not.toBe('The young people went carolling from house to house, and every door opened for them.');
  });

  it('says the spinning house can only be warmed in winter', () => {
    const s = createFullVillage();
    expect(festivalReadiness(s, 'carolling').map((r) => r.label)).toContainEqual(expect.stringMatching(/spinning house.*winter/i));
  });

  it('takes the carol’s sound from the festival data', () => {
    const carolling = FESTIVALS.find((d) => d.id === 'carolling')!;
    setFestivalCalendar([...FESTIVALS.filter((d) => d !== carolling), { ...carolling, id: 'newYearSong' }]);
    const s = carolDay();
    const before = takeSnapshot(s);
    holdFestival(s, 'newYearSong');
    expect(soundEventsBetween(before, takeSnapshot(s))).toContain('carol');
  });
});

describe('what was prepared is remembered for the evening (#531)', () => {
  it('knows whether lanterns were bought', () => {
    const s = carolDay();
    s.resources.wood = 100;
    s.festival.next = { id: 'carolling', day: s.day + 1 };
    expect(prepareFestival(s, 'carolling', 'lanterns')).toBeNull();
    holdFestival(s, 'carolling');
    expect(preparedToday(s, 'lanterns')).toBe(true);
    expect(preparedToday(s, 'baking')).toBe(false);
  });
});
