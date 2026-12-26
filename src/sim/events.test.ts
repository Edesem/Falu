import { ringRiver } from './testing/ringRiver';
import { describe, expect, it, afterEach } from 'vitest';
import { applyCommand } from './commands';
import { advanceDay } from './tick';
import { deserialize, serialize } from './save';
import { ageGroupOf, createInitialState, type GameState } from './state';
import { GameStore } from './store';
import balance from './balance.json';
import { giveRumours } from './places';
import {
  EVENTS,
  eligibleEvents,
  resetEventCatalogue,
  scheduleSeasonEvents,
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

const D = balance.daysPerSeason;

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
    for (const k of kinds) expect(['resource', 'mood', 'renown', 'lend', 'goal', 'newcomer', 'chronicle', 'upgrade', 'riskSheep', 'festivalMusic', 'sheep', 'bushes', 'rumours', 'chance', 'helpNeighbour']).toContain(k);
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

  it('tells of hidden places only while there is one to hear of', () => {
    setEventCatalogue([base({ conditions: { unheardPlace: true } })]);
    const s = fresh();
    const far = s.places.find((p) => p.rumouredOn === undefined && p.seenOn === undefined)!;
    ringRiver(s, far.x, far.y);
    expect(eligibleEvents(s)).toHaveLength(1);
    giveRumours(s, 99);
    // Those left cannot be walked to: nothing to pay for hearing of, even before anyone has looked for a way.
    const left = s.places.filter((p) => p.rumouredOn === undefined && p.seenOn === undefined);
    expect(left.length).toBeGreaterThan(0);
    for (const p of left) p.cutOff = undefined;
    expect(eligibleEvents(s)).toHaveLength(0);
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

/** Runs `days` days, answering every card on its day, and returns the days a card came. */
function cardDays(s: GameState, days: number): number[] {
  const seen: number[] = [];
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    if (!s.events.pending) continue;
    seen.push(s.day);
    expect(s.market?.day).not.toBe(s.day);
    expect(s.festival.history?.at(-1)?.day).not.toBe(s.day);
    expect(applyCommand(s, { type: 'answerEvent', option: 1 })).toBeNull();
  }
  return seen;
}

describe('seeded rolls', () => {
  it('draws two or three days a season, the same for the same seed', () => {
    const counts = new Set<number>();
    for (let season = 0; season < 12; season++) {
      const [a, b] = [fresh(), fresh()];
      a.day = b.day = season * D;
      scheduleSeasonEvents(a);
      scheduleSeasonEvents(b);
      const days = a.events.days;
      expect(days).toEqual(b.events.days);
      expect(a.events.scheduledSeason).toBe(season);
      counts.add(days.length);
      expect([...days].sort((x, y) => x - y)).toEqual(days);
      expect(days[0]).toBeGreaterThan(season * D); // the season's first day has its own summary
      expect(days[0]).toBeGreaterThanOrEqual(balance.events.firstDay);
      expect(days.at(-1)).toBeLessThan((season + 1) * D);
    }
    expect([...counts].sort()).toEqual([2, 3]);
  });

  it('puts a card in each long wait between the season start and the markets, not beside them', () => {
    const markets = balance.market.daysOfSeason;
    for (const w of balance.events.windows) {
      for (const m of markets) expect(w.to < m || w.from > m, `day ${m} in ${w.from}-${w.to}`).toBe(true);
    }
    for (let season = 1; season < 12; season++) {
      const s = fresh();
      s.day = season * D;
      scheduleSeasonEvents(s);
      const dates = s.events.days.map((d) => (d % D) + 1);
      expect(dates.some((d) => d < markets[0]), `season ${season}: ${dates}`).toBe(true);
      expect(dates.some((d) => d > markets[0] && d < markets[1]), `season ${season}: ${dates}`).toBe(true);
    }
  });

  it('brings two or three cards a season, spaced out, never on a market or festival day', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    s.families.push({ ...s.families[0], id: 99 }); // markets need two families
    const seen = cardDays(s, D * 12);
    const perSeason = Array.from({ length: 12 }, (_, n) => seen.filter((d) => Math.floor(d / D) === n).length);
    // A blocked card moves on to the next quiet day; now and then the season ends first and it is dropped.
    expect(Math.max(...perSeason)).toBeLessThanOrEqual(3);
    expect(perSeason.filter((n) => n >= 2).length).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < seen.length; i++) expect(seen[i] - seen[i - 1]).toBeGreaterThanOrEqual(balance.events.minGapDays);
  });

  it('brings the first card in the first season, but not in the first days', () => {
    for (const seed of [1, 3, 6, 22]) {
      const seen = cardDays(createInitialState(seed, 'Test'), D - 1);
      expect(seen.length, `seed ${seed}`).toBeGreaterThan(0);
      expect(seen[0]).toBeGreaterThanOrEqual(balance.events.firstDay);
    }
  });

  it('a small village never runs out of cards, and none comes back within the year', () => {
    const s = fresh();
    const seen = cardDays(s, D * 4 * 5);
    expect(seen.length).toBeGreaterThanOrEqual(5 * 4 * 2 - 3);
    const last = new Map<string, number>();
    for (const h of s.events.history) {
      const before = last.get(h.id);
      if (before !== undefined) expect(h.day - before, h.id).toBeGreaterThanOrEqual(D * 4);
      last.set(h.id, h.day);
    }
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

  it('lend: a worker whose place was taken while they were away comes back idle, and the log says so', () => {
    const s = fresh();
    const adult = s.villagers.find((v) => ageGroupOf(v) === 'adult')!;
    adult.job = 'miner'; // no quarry, so no place to come back to
    run([{ kind: 'lend', count: s.villagers.length, days: 1 }], s);
    advanceDay(s);
    expect(s.events.away).toHaveLength(0);
    expect(adult.job).toBe('idle');
    expect(s.log.some((e) => e.text.includes(adult.name) && e.text.includes('no place'))).toBe(true);
  });

  it('lend: takes people off a hand order too, and gives the order back when they return', () => {
    const s = fresh();
    const tree = s.nodes.find((n) => n.kind === 'tree' && n.amount > 5)!;
    tree.amount = 5000; // not gone by tomorrow
    const adults = s.villagers.filter((v) => ageGroupOf(v) === 'adult');
    for (const v of adults) expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: tree.id } })).toBeNull();
    run([{ kind: 'lend', count: 1, days: 1 }], s);
    expect(s.events.away).toHaveLength(1);
    const lent = s.villagers.find((v) => v.id === s.events.away[0].villagerId)!;
    expect(lent.task).toBeUndefined();
    advanceDay(s);
    expect(s.events.away).toHaveLength(0);
    expect(lent.task).toMatchObject({ type: 'gather', nodeId: tree.id });
  });

  it('lend: is refused when there is nobody to send, so nothing is gained for free', () => {
    const s = fresh();
    setEventCatalogue([base({ options: [{ label: 'Send', effects: [{ kind: 'lend', count: 2, days: 1 }, { kind: 'resource', resource: 'wood', amount: 80 }] }, { label: 'No', effects: [] }] })]);
    s.events.away = s.villagers.map((v) => ({ villagerId: v.id, job: v.job, until: s.day + 3 }));
    triggerEvent(s, 'test');
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBe('Nobody is free to go');
    expect(s.resources.wood).toBe(wood);
    expect(applyCommand(s, { type: 'answerEvent', option: 1 })).toBeNull();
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

  it('draws the season anew for a save from when a season had one card, without bringing days that are over', () => {
    setEventCatalogue([base()]);
    const s = fresh();
    s.day = D + 8;
    const json = JSON.parse(serialize(s));
    json.state.events = { history: [], away: [], scheduledSeason: 1, nextDay: D + 9 };
    const back = deserialize(JSON.stringify(json));
    expect(back.events).not.toHaveProperty('nextDay');
    advanceDay(back);
    expect(back.events.days.every((d) => d >= D + 8)).toBe(true);
    expect(back.events.days.length + Number(!!back.events.pending)).toBeGreaterThan(0);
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
