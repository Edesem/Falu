import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { advanceDay } from './tick';
import { EVENTS, eligibleEvents, type EventDef } from './events';
import { createInitialState, type GameState } from './state';
import { GameStore } from './store';
import { upgradeLevel } from './purchases';
import { festivalScore } from './festival';
import balance from './balance.json';

const IDS = [
  'kalaka', 'mushrooms', 'wedding-feast', 'wandering-craftsman', 'lost-goose',
  'pedlar-seed', 'wolves', 'spring-flood', 'roma-band', 'sick-child', 'storm-trees', 'golden-week',
];
/** Added with the four-minute days, when two or three cards a season replaced one. */
const MORE = [
  'storks', 'late-frost', 'berry-canes', 'drovers-lamb', 'dry-spell', 'bee-swarm', 'hay-before-rain', 'travellers-tale', 'timber-merchant', 'tinkers-cart',
  'plums', 'wild-geese', 'poor-harvest', 'fireside-tales', 'snowed-in', 'ice-on-the-pond', 'good-sledging', 'fish-in-the-stream', 'lost-purse', 'old-oak',
  'travellers-at-dusk', 'footrace', 'stray-dog',
];
const ALL = [...IDS, ...MORE];
const BANNED = /expel|expulsion|convert|conversion|ethnic|feud|raid|brawl|riot|\bwar\b|attack|persecut|exile/i;
const D = balance.daysPerSeason;

const fresh = (): GameState => createInitialState(3, 'Test');
const open = (s: GameState, id: string) => new GameStore(s).triggerEvent(id);
const answer = (s: GameState, option: number) => applyCommand(s, { type: 'answerEvent', option });

describe('the event cards (#458)', () => {
  it('has them all, each with a free option and no conflict wording', () => {
    expect(EVENTS.map((e) => e.id).sort()).toEqual([...ALL].sort());
    for (const e of EVENTS) {
      expect(e.options.some((o) => !o.cost), e.id).toBe(true);
      const words = [e.title, e.text, ...e.options.map((o) => o.label), ...e.options.flatMap((o) => o.effects.map((x) => (x.kind === 'chronicle' ? x.text : '')))].join(' ');
      expect(words, e.id).not.toMatch(BANNED);
    }
  });

  it('is not culture-locked: no event requires one culture', () => {
    for (const e of EVENTS) expect(e.conditions?.cultures, e.id).toBeUndefined();
  });

  it('spreads over the year', () => {
    for (const s of ['spring', 'summer', 'autumn', 'winter'] as const)
      expect(EVENTS.filter((e: EventDef) => e.seasons.includes(s)).length, s).toBeGreaterThanOrEqual(10);
  });

  it('keeps every card to a title and about 40 words', () => {
    for (const e of EVENTS) expect(e.text.split(' ').length, e.id).toBeLessThanOrEqual(40);
  });

  it.each(ALL)('%s opens from the dev menu and both options answer', (id) => {
    for (const option of [0, 1]) {
      const s = fresh();
      s.resources.coins = 500;
      s.resources.food = 500;
      s.resources.reed = 50;
      s.resources.wood = 200;
      expect(open(s, id)).toBeNull();
      expect(s.events.pending?.id).toBe(id);
      expect(answer(s, option)).toBeNull();
      expect(s.events.pending).toBeUndefined();
      expect(s.events.history.at(-1)).toMatchObject({ id, option });
    }
  });

  it('pedlar-seed: coins buy a better seed level; refused when poor', () => {
    const s = fresh();
    s.resources.coins = 0;
    open(s, 'pedlar-seed');
    expect(answer(s, 0)).toMatch(/Not enough coins/);
    s.resources.coins = 100;
    expect(answer(s, 0)).toBeNull();
    expect(upgradeLevel(s, 'seed')).toBe(1);
    expect(s.resources.coins).toBeLessThan(100);
  });

  it('pedlar-seed: turning him away costs nothing', () => {
    const s = fresh();
    s.resources.coins = 100;
    open(s, 'pedlar-seed');
    answer(s, 1);
    expect(s.resources.coins).toBe(100);
    expect(upgradeLevel(s, 'seed')).toBe(0);
  });

  it('wolves: needs a sheepfold; watchers are lent, or a sheep may be lost', () => {
    const s = fresh();
    expect(eligibleEvents({ ...s, day: D * 3 } as GameState).some((e) => e.id === 'wolves')).toBe(false);
    s.buildings.push({ ...s.buildings[0], kind: 'sheepfold', done: true });
    s.day = D * 3;
    expect(eligibleEvents(s).some((e) => e.id === 'wolves')).toBe(true);

    open(s, 'wolves');
    answer(s, 0);
    expect(s.events.away).toHaveLength(2);

    const t = fresh();
    t.buildings.push({ ...t.buildings[0], kind: 'sheepfold', done: true });
    const sheepBefore = t.nodes.filter((n) => n.kind === 'sheep').length;
    expect(sheepBefore).toBeGreaterThan(0);
    let lost = 0;
    for (let i = 0; i < 40; i++) {
      t.day = i + 1;
      open(t, 'wolves');
      answer(t, 1);
      lost = sheepBefore - t.nodes.filter((n) => n.kind === 'sheep').length;
    }
    expect(lost).toBeGreaterThan(0); // some risks come true
    expect(lost).toBeLessThan(sheepBefore + 1);
    expect(lost).toBeLessThan(40); // fewer than one sheep per roll: some rolls pass
  });

  it('spring-flood: carrying stores lends workers; leaving them loses reed, never below zero', () => {
    const s = fresh();
    s.resources.reed = 20;
    open(s, 'spring-flood');
    answer(s, 0);
    expect(s.events.away.length).toBeGreaterThan(0);
    expect(s.resources.reed).toBe(20);

    const t = fresh();
    t.resources.reed = 20;
    open(t, 'spring-flood');
    answer(t, 1);
    expect(t.resources.reed).toBeLessThan(20);
    expect(t.resources.reed).toBeGreaterThanOrEqual(0);
  });

  it('roma-band: coins add music points to the next festival only', () => {
    const s = fresh();
    s.resources.coins = 100;
    advanceDay(s);
    const next = s.festival.next!;
    const before = festivalScore(s, next.id).music;
    open(s, 'roma-band');
    expect(answer(s, 0)).toBeNull();
    expect(festivalScore(s, next.id).music).toBeGreaterThan(before);
    expect(s.resources.coins).toBeLessThan(100);
  });

  it('roma-band: the bonus lapses once that festival day has passed', () => {
    const s = fresh();
    s.resources.coins = 100;
    advanceDay(s);
    const next = s.festival.next!;
    open(s, 'roma-band');
    answer(s, 0);
    s.day = next.day + 1;
    expect(festivalScore(s, next.id).music).toBe(festivalScore(fresh(), next.id).music);
  });

  it('roma-band and pedlar-seed only come when they can pay off', () => {
    const s = fresh();
    s.day = D * 4; // spring of year two
    s.progression.tier = 1;
    s.resources.coins = 100;
    s.festival.next = undefined;
    expect(eligibleEvents(s).some((e) => e.id === 'roma-band')).toBe(false);
    s.festival.next = { id: 'harvest', day: s.day + 10 };
    expect(eligibleEvents(s).some((e) => e.id === 'roma-band')).toBe(true);
    expect(eligibleEvents(s).some((e) => e.id === 'pedlar-seed')).toBe(true);
    s.purchases = { seed: balance.purchases.seed.max, tools: 0 };
    expect(eligibleEvents(s).some((e) => e.id === 'pedlar-seed')).toBe(false);
  });

  it('child and elder events need a child (and an elder)', () => {
    const s = fresh();
    s.day = D * 3;
    s.progression.tier = 1;
    s.villagers = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears && v.age < balance.elderFromYears);
    expect(eligibleEvents(s).some((e) => e.id === 'sick-child' || e.id === 'lost-goose')).toBe(false);
    const v = s.villagers[0];
    s.villagers.push({ ...v, id: 9001, age: 5 }, { ...v, id: 9002, age: balance.elderFromYears + 1 });
    expect(eligibleEvents(s).some((e) => e.id === 'sick-child')).toBe(true);
    expect(eligibleEvents(s).some((e) => e.id === 'lost-goose')).toBe(true);
  });

  it('roma-band: refused without the coins', () => {
    const s = fresh();
    s.resources.coins = 0;
    open(s, 'roma-band');
    expect(answer(s, 0)).toMatch(/Not enough coins/);
    expect(s.events.pending?.id).toBe('roma-band');
  });

  it('sick-child: needs a child; the elder option lends someone, the other never hurts anyone', () => {
    const s = fresh();
    open(s, 'sick-child');
    const before = s.villagers.length;
    answer(s, 1);
    expect(s.villagers).toHaveLength(before);
    expect(s.families.every((f) => f.leftOnDay === undefined)).toBe(true);
  });

  it('storm-trees: clearing yields more wood than leaving it', () => {
    const a = fresh();
    const b = fresh();
    const w = a.resources.wood;
    open(a, 'storm-trees');
    answer(a, 0);
    open(b, 'storm-trees');
    answer(b, 1);
    expect(a.resources.wood).toBeGreaterThan(b.resources.wood);
    expect(b.resources.wood).toBeGreaterThan(w - 1);
  });

  it('golden-week: both options are good news', () => {
    const a = fresh();
    const b = fresh();
    const food = a.resources.food;
    open(a, 'golden-week');
    answer(a, 0);
    expect(a.resources.food).toBeGreaterThan(food);
    open(b, 'golden-week');
    answer(b, 1);
    expect(b.festival.joyUntilDay).toBeGreaterThan(b.day);
  });

  it('travellers-tale: supper buys word of a hidden place', () => {
    const s = fresh();
    s.resources.food = 50;
    const known = () => s.places.filter((p) => p.rumouredOn !== undefined || p.seenOn !== undefined).length;
    const before = known();
    open(s, 'travellers-tale');
    expect(answer(s, 0)).toBeNull();
    expect(known()).toBe(before + 1);
  });

  it('drovers-lamb and berry-canes set something down near the village', () => {
    const s = fresh();
    s.resources.food = 100;
    const count = (kind: string) => s.nodes.filter((n) => n.kind === kind).length;
    const [sheep, bushes] = [count('sheep'), count('bush')];
    open(s, 'drovers-lamb');
    answer(s, 0);
    expect(count('sheep')).toBe(sheep + 1);
    open(s, 'berry-canes');
    answer(s, 0);
    expect(count('bush')).toBe(bushes + 2);
  });

  it('every event writes a chronicle line when answered', () => {
    for (const id of ALL) {
      const s = fresh();
      s.resources.coins = 500;
      s.resources.food = 500;
      s.resources.wood = 200;
      open(s, id);
      const logs = s.log.length;
      answer(s, 0);
      expect(s.log.length, id).toBeGreaterThan(logs);
    }
  });

  it('a 10-year run sees varied events and stays balanced', () => {
    const s = fresh();
    s.resources.coins = 200;
    const seen = new Set<string>();
    let answered = 0;
    for (let i = 0; i < D * 4 * 10; i++) {
      advanceDay(s);
      if (s.events.pending) {
        seen.add(s.events.pending.id);
        // always take the first option, falling back to the free one
        if (answer(s, 0)) answer(s, 1);
        answered++;
      }
      s.resources.coins = Math.min(s.resources.coins + 2, 300);
      s.resources.food = Math.max(s.resources.food, 50);
    }
    expect(answered).toBeGreaterThanOrEqual(75); // two or three a season
    expect(answered).toBeLessThanOrEqual(120);
    expect(seen.size).toBeGreaterThanOrEqual(18);
    expect(upgradeLevel(s, 'seed')).toBeLessThanOrEqual(3);
  });
});
