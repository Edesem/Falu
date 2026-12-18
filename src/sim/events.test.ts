import { describe, expect, it, afterEach } from 'vitest';
import { applyCommand } from './commands';
import { advanceDay } from './tick';
import { deserialize, serialize } from './save';
import { createInitialState, type GameState } from './state';
import { GameStore } from './store';
import balance from './balance.json';
import {
  EVENTS,
  eligibleEvents,
  resetEventCatalogue,
  scheduleSeasonEvent,
  setEventCatalogue,
  triggerEvent,
  type EventDef,
} from './events';

const base = (over: Partial<EventDef> = {}): EventDef => ({
  id: 'test',
  title: 'A test',
  text: 'Something happens.',
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  weight: 1,
  options: [
    { label: 'Yes', effects: [{ kind: 'chronicle', text: 'They said yes.' }] },
    { label: 'No', effects: [] },
  ],
  ...over,
});

const fresh = (): GameState => createInitialState(3, 'Test');

afterEach(() => resetEventCatalogue());

describe('event data', () => {
  it('is well formed: two options each, unique ids, weights above zero', () => {
    expect(EVENTS.length).toBeGreaterThan(0);
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    for (const e of EVENTS) {
      expect(e.options, e.id).toHaveLength(2);
      expect(e.weight).toBeGreaterThan(0);
      expect(e.seasons.length).toBeGreaterThan(0);
    }
  });

  it('has no effect that can make a family leave', () => {
    const kinds = new Set(EVENTS.flatMap((e) => e.options.flatMap((o) => o.effects.map((x) => x.kind))));
    for (const k of kinds) expect(['resource', 'mood', 'renown', 'lend', 'goal', 'newcomer', 'chronicle', 'upgrade', 'riskSheep', 'festivalMusic']).toContain(k);
  });
});

describe('conditions', () => {
  it('filters by season', () => {
    setEventCatalogue([base({ seasons: ['winter'] })]);
    const s = fresh();
    s.day = 0; // spring
    expect(eligibleEvents(s)).toHaveLength(0);
    s.day = balance.daysPerSeason * 3;
    expect(eligibleEvents(s)).toHaveLength(1);
  });

  it('filters by tier, buildings, resources and cultures', () => {
    const s = fresh();
    setEventCatalogue([base({ conditions: { minTier: 2 } })]);
    expect(eligibleEvents(s)).toHaveLength(0);
    s.progression.tier = 2;
    expect(eligibleEvents(s)).toHaveLength(1);

    setEventCatalogue([base({ conditions: { buildings: ['storehouse'] } })]);
    expect(eligibleEvents(s)).toHaveLength(0);
    s.buildings.push({ ...s.buildings[0], kind: 'storehouse', done: true });
    expect(eligibleEvents(s)).toHaveLength(1);

    setEventCatalogue([base({ conditions: { minResources: { coins: 500 } } })]);
    expect(eligibleEvents(s)).toHaveLength(0);
    s.resources.coins = 500;
    expect(eligibleEvents(s)).toHaveLength(1);

    const culture = s.families[0].culture;
    const other = (['hungarian', 'romanian', 'roma', 'saxon'] as const).find((c) => c !== culture)!;
    setEventCatalogue([base({ conditions: { cultures: [other] } })]);
    expect(eligibleEvents(s)).toHaveLength(0);
    setEventCatalogue([base({ conditions: { cultures: [culture] } })]);
    expect(eligibleEvents(s)).toHaveLength(1);
  });

  it('does not repeat an event still in its cooldown', () => {
    setEventCatalogue([base({ cooldownDays: 100 })]);
    const s = fresh();
    s.events.history.push({ id: 'test', day: s.day, option: 0 });
    expect(eligibleEvents(s)).toHaveLength(0);
    s.day += 101;
    expect(eligibleEvents(s)).toHaveLength(1);
  });
});

describe('seeded rolls', () => {
  it('schedules one day per season, the same for the same seed', () => {
    const a = fresh();
    const b = fresh();
    scheduleSeasonEvent(a);
    scheduleSeasonEvent(b);
    expect(a.events.nextDay).toBe(b.events.nextDay);
    expect(a.events.scheduledSeason).toBe(0);
  });

  it('fires at most one event per season, never on a market or festival day', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    const seen: number[] = [];
    for (let i = 0; i < balance.daysPerSeason * 12; i++) {
      advanceDay(s);
      if (s.events.pending) {
        seen.push(s.day);
        expect(s.market?.open ?? false).toBe(false);
        expect(s.festival.history?.at(-1)?.day).not.toBe(s.day);
        s.events.pending = undefined;
      }
    }
    expect(seen.length).toBeGreaterThan(0);
    const seasons = seen.map((d) => Math.floor(d / balance.daysPerSeason));
    expect(new Set(seasons).size).toBe(seasons.length);
  });

  it('is quiet in the first season', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    for (let i = 0; i < balance.daysPerSeason - 1; i++) advanceDay(s);
    expect(s.events.pending).toBeUndefined();
  });
});

describe('answering', () => {
  it('refuses with no pending event', () => {
    expect(applyCommand(fresh(), { type: 'answerEvent', option: 0 })).toBe('Nothing to decide');
  });

  it('refuses an option that cannot be paid and keeps the event open', () => {
    setEventCatalogue([
      base({ options: [{ label: 'Pay', cost: { coins: 50 }, effects: [] }, { label: 'No', effects: [] }] }),
    ]);
    const s = fresh();
    s.resources.coins = 10;
    triggerEvent(s, 'test');
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toMatch(/coins/);
    expect(s.events.pending).toBeDefined();
    s.resources.coins = 60;
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBeNull();
    expect(s.resources.coins).toBe(10);
    expect(s.events.pending).toBeUndefined();
    expect(s.events.history.at(-1)).toMatchObject({ id: 'test', option: 0 });
  });

  it('refuses an unknown option', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    triggerEvent(s, 'test');
    expect(applyCommand(s, { type: 'answerEvent', option: 2 })).toBe('No such choice');
  });
});

describe('effects', () => {
  const run = (effects: EventDef['options'][number]['effects'], s = fresh()) => {
    setEventCatalogue([base({ options: [{ label: 'A', effects }, { label: 'B', effects: [] }] })]);
    triggerEvent(s, 'test');
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBeNull();
    return s;
  };

  it('resource: adds or removes stock, never below zero', () => {
    const s = fresh();
    s.resources.wood = 5;
    run([{ kind: 'resource', resource: 'wood', amount: 10 }], s);
    expect(s.resources.wood).toBe(15);
    run([{ kind: 'resource', resource: 'wood', amount: -100 }], s);
    expect(s.resources.wood).toBe(0);
  });

  it('mood: starts joy days', () => {
    const s = fresh();
    run([{ kind: 'mood', days: 4 }], s);
    expect(s.festival.joyUntilDay).toBe(s.day + 4);
  });

  it('renown: grants Renown', () => {
    const s = fresh();
    const before = s.renown;
    run([{ kind: 'renown', amount: 3 }], s);
    expect(s.renown).toBe(before + 3);
  });

  it('lend: takes workers off their jobs for N days, then returns them', () => {
    const s = fresh();
    const adult = s.villagers.find((v) => v.job !== 'idle' && v.age >= balance.comingOfAgeYears) ?? s.villagers[0];
    adult.job = 'farmer';
    run([{ kind: 'lend', count: 1, days: 3 }], s);
    expect(s.events.away).toHaveLength(1);
    const { villagerId } = s.events.away[0];
    const lent = s.villagers.find((v) => v.id === villagerId)!;
    expect(lent.job).toBe('idle');
    advanceDay(s);
    advanceDay(s);
    expect(s.events.away).toHaveLength(1);
    advanceDay(s);
    advanceDay(s);
    expect(s.events.away).toHaveLength(0);
  });

  it('goal: adds a goal to the strip', () => {
    const s = fresh();
    const id = s.goals.active[0]?.id;
    expect(id).toBeDefined();
    s.goals.active = [];
    run([{ kind: 'goal', id: id! }], s);
    expect(s.goals.active.map((g) => g.id)).toContain(id);
  });

  it('newcomer: a family asks to settle', () => {
    const s = fresh();
    s.buildings.push({ ...s.buildings.find((b) => b.kind === 'house')!, id: 9999, done: true, familyId: undefined });
    run([{ kind: 'newcomer' }], s);
    expect(s.settlers).toBeDefined();
  });

  it('chronicle: writes a chronicle line, and every answer is recorded', () => {
    const s = run([{ kind: 'chronicle', text: 'The geese ran off.' }]);
    expect(s.log.some((l) => l.chronicle && l.text.includes('The geese ran off.'))).toBe(true);
    expect(s.log.some((l) => l.chronicle && l.text.includes('A test'))).toBe(true);
  });
});

describe('save and store', () => {
  it('keeps a pending event through save and load', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    triggerEvent(s, 'test');
    const back = deserialize(serialize(s));
    expect(back.events.pending?.id).toBe('test');
    expect(applyCommand(back, { type: 'answerEvent', option: 1 })).toBeNull();
  });

  it('loads an older save that has no events', () => {
    const s = fresh();
    const json = JSON.parse(serialize(s));
    delete json.state.events;
    const back = deserialize(JSON.stringify(json));
    expect(back.events.history).toEqual([]);
    expect(back.events.away).toEqual([]);
  });

  it('GameStore.triggerEvent opens the card and pauses the clock', () => {
    setEventCatalogue([base()]);
    const store = new GameStore(fresh());
    store.setSpeed('normal');
    expect(store.triggerEvent('test')).toBeNull();
    expect(store.state.events.pending?.id).toBe('test');
    store.elapse(1000);
    expect(store.speed).toBe('paused');
  });

  it('GameStore.triggerEvent names an unknown event', () => {
    const store = new GameStore(fresh());
    expect(store.triggerEvent('nope')).toMatch(/nope/);
  });
});
