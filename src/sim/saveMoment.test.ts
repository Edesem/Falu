import balance from './balance.json';
import { drawPath } from './paths';
import { villagerPosition } from './positions';
import { createFullVillage } from './state';
import { GameStore, msAtDayFraction } from './store';
import { FESTIVALS, setFestivalCalendar } from './festival';

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
afterEach(() => setFestivalCalendar(FESTIVALS));

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}

const positions = (g: GameStore) => g.state.villagers.map((v) => villagerPosition(g.state, v, g.dayFraction, true));

/** Plays in small frames, as the browser does. */
function play(g: GameStore, fraction: number) {
  const ms = msAtDayFraction(fraction) - msAtDayFraction(g.dayFraction);
  for (let t = 0; t < ms; t += 250) g.elapse(Math.min(250, ms - t));
}

function saveAndLoad(g: GameStore): GameStore {
  const storage = memory();
  g.save(storage);
  const loaded = new GameStore();
  expect(loaded.load(storage)).toBe(true);
  return loaded;
}

/** A village in the middle of a working day, with somebody idle and somebody on an order. */
function midday(): GameStore {
  const g = new GameStore(createFullVillage(5));
  g.setSpeed('normal');
  const [a, b] = g.state.villagers.filter((v) => v.age >= 18);
  expect(g.dispatch({ type: 'setJob', villagerId: a.id, job: 'idle' })).toBeNull();
  play(g, 0.2);
  expect(g.dispatch({ type: 'orderVillager', villagerId: b.id, target: { type: 'point', x: 40, y: 30, dayFraction: g.dayFraction } })).toBeNull();
  play(g, 0.4);
  return g;
}

describe('saving the exact moment', () => {
  it('loads at the same time of day with everyone where they were', () => {
    const g = midday();
    const loaded = saveAndLoad(g);
    expect(loaded.dayFraction).toBe(g.dayFraction);
    expect(loaded.state).toEqual(g.state);
    expect(positions(loaded)).toEqual(positions(g));
  });

  it('carries on exactly as the game that was never saved', () => {
    const g = midday();
    const loaded = saveAndLoad(g);
    for (const f of [0.55, 0.7, 0.9]) {
      play(g, f);
      play(loaded, f);
      expect(positions(loaded)).toEqual(positions(g));
      expect(loaded.state).toEqual(g.state);
    }
  });

  it('keeps idle walkers on their way when something was built during the day', () => {
    const g = midday();
    drawPath(g.state, [[30, 30], [34, 36], [38, 44]]);
    positions(g);
    play(g, 0.5);
    positions(g);
    const loaded = saveAndLoad(g);
    expect(positions(loaded)).toEqual(positions(g));
    play(g, 0.6);
    play(loaded, 0.6);
    expect(positions(loaded)).toEqual(positions(g));
  });

  it('keeps the night that was fixed at dawn and the bedtime', () => {
    const g = midday();
    play(g, balance.orders.workDay.leaveWork + 0.02);
    const loaded = saveAndLoad(g);
    expect(loaded.dayFraction).toBe(g.dayFraction);
    g.elapse(5000);
    loaded.elapse(5000);
    expect(loaded.dayFraction).toBe(g.dayFraction);
    expect(loaded.state.day).toBe(g.state.day);
  });

  it('comes back paused if it was saved paused, and running if it was running', () => {
    const g = midday();
    expect(saveAndLoad(g).speed).toBe('normal');
    g.setSpeed('paused');
    expect(saveAndLoad(g).speed).toBe('paused');
  });

  it('keeps what is on screen, and hands it back once a game', () => {
    const g = midday();
    g.keep('camera', () => ({ x: 3 }));
    const loaded = saveAndLoad(g);
    expect(loaded.restoredView('camera')).toEqual({ x: 3 });
    // Saved again before the screen has taken over, it is not lost.
    expect(saveAndLoad(loaded).restoredView('camera')).toEqual({ x: 3 });
    expect(loaded.claimView('camera')).toEqual({ value: { x: 3 } });
    expect(loaded.claimView('camera')).toBeNull();
    // Once taken over, what is on screen speaks for itself: a part that has gone is not saved.
    expect(saveAndLoad(loaded).restoredView('camera')).toBeUndefined();
    loaded.newGame('Other', 1);
    expect(loaded.restoredView('camera')).toBeUndefined();
  });

  it('forgets the old screen when another game is loaded', () => {
    const storage = memory();
    const g = midday();
    g.keep('panel', () => 'saved');
    g.save(storage);
    g.keep('panel', () => 'later');
    g.load(storage);
    const second = memory();
    g.save(second);
    g.load(second);
    expect(g.restoredView('panel')).toBe('saved');
  });

  it('still starts an older save at dawn', () => {
    const g = midday();
    const storage = memory();
    storage.setItem('falu-save', JSON.stringify({ format: 'falu-save', version: 10, state: g.state }));
    const loaded = new GameStore();
    loaded.load(storage);
    expect(loaded.dayFraction).toBe(0);
    expect(loaded.state.dayClock).toBe(0);
    expect(loaded.speed).toBe('normal');
  });
});

describe('the manual save', () => {
  it('is not touched by the game saving itself', () => {
    const storage = memory();
    const g = midday();
    expect(g.hasSave(storage, 'manual')).toBe(false);
    g.save(storage, 'manual');
    const checkpoint = g.dayFraction;
    play(g, 0.6);
    g.save(storage); // the autosave

    expect(g.hasSave(storage, 'manual')).toBe(true);
    expect(g.load(storage, 'manual')).toBe(true);
    expect(g.dayFraction).toBe(checkpoint);
    g.load(storage);
    expect(g.dayFraction).toBeCloseTo(0.6);
  });

  it('counts as absent when storage is unavailable', () => {
    const broken = { getItem: (): string => { throw new Error('private'); }, setItem: () => {} };
    expect(new GameStore().hasSave(broken, 'manual')).toBe(false);
  });
});

describe('a save from the four-minute day', () => {
  /** Loads a version 11 save whose clock stood `ms` into a day of 235 s of daylight and 5 s of night. */
  function loadOld(ms: number, bedtime?: number) {
    const g = midday();
    const storage = memory();
    const clock = { ms, nightStart: 0.85, bedtime, sightTo: 0, speed: 'paused' };
    storage.setItem('falu-save', JSON.stringify({ format: 'falu-save', version: 11, state: g.state, clock }));
    const loaded = new GameStore();
    expect(loaded.load(storage)).toBe(true);
    return loaded;
  }

  it('comes back at the same time of day', () => {
    expect(loadOld(100_000).dayFraction).toBeCloseTo((100_000 / 235_000) * 0.85, 6);
  });

  it('comes back at the same point of the night', () => {
    // In at 0.9: daylight ran to there, then 2 s of the fast-forwarded night had passed.
    const atBed = (0.9 / 0.85) * 235_000;
    expect(loadOld(atBed + 2000, 0.9).dayFraction).toBeCloseTo(0.9 + (2000 / 5000) * 0.1, 6);
  });
});
