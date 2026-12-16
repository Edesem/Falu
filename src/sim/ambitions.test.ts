import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { YEAR_DAYS } from './calendar';
import { AMBITION_TEMPLATES, ambitionProgress, availableAmbitions, checkGoals } from './goals';
import { births } from './life';
import { trade } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type GameState } from './state';

const always = () => 0;
const ambitionIds = (s: GameState) => availableAmbitions(s).map((a) => a.id);

describe('which ambitions are offered', () => {
  it('lists the ones whose systems exist and hides the rest', () => {
    const s = createInitialState(3);
    expect(ambitionIds(s).sort()).toEqual(['fiveGenerations', 'hundredVillagers', 'neverTrade']);
    // The later ones are in the data but wait for their systems.
    for (const id of ['marketTown', 'prettiestVillage', 'famousProduct']) expect(AMBITION_TEMPLATES.some((a) => a.id === id)).toBe(true);
  });

  it('does not offer one already achieved', () => {
    const s = createInitialState(3);
    s.goals.ambitions.completed.push('hundredVillagers');
    expect(ambitionIds(s)).not.toContain('hundredVillagers');
  });
});

describe('reach 100 villagers', () => {
  it('counts the villagers and completes at 100 with a large Renown reward and a chronicle line', () => {
    const s = createFullVillage();
    const p = ambitionProgress(s, 'hundredVillagers');
    expect(p).toMatchObject({ have: s.villagers.length, need: 100, broken: false });
    const base = s.villagers[0];
    while (s.villagers.length < 100) s.villagers.push({ ...base, id: s.nextId++ });
    const renown = s.renown;
    checkGoals(s);
    expect(s.goals.ambitions.completed).toEqual(['hundredVillagers']);
    expect(s.renown).toBeGreaterThanOrEqual(renown + 10);
    expect(s.log.some((e) => e.chronicle && /100 villagers/i.test(e.text))).toBe(true);
    expect(s.goals.notices.at(-1)).toMatchObject({ big: true });
    // It pays once.
    const after = s.renown;
    checkGoals(s);
    expect(s.renown).toBe(after);
  });
});

describe('five generations', () => {
  it('a baby is one generation after its parents', () => {
    const s = createFullVillage();
    expect(ambitionProgress(s, 'fiveGenerations')).toMatchObject({ have: 1, need: 5 });
    births(s, always);
    const baby = s.villagers.find((v) => v.age === 0)!;
    expect(baby.generation).toBe(2);
    expect(ambitionProgress(s, 'fiveGenerations').have).toBe(2);
  });

  it('completes when someone of the fifth generation lives in the village', () => {
    const s = createFullVillage();
    s.villagers[0].generation = 5;
    checkGoals(s);
    expect(s.goals.ambitions.completed).toEqual(['fiveGenerations']);
  });
});

describe('never trade', () => {
  it('counts the days without trading and completes after three years', () => {
    const s = createInitialState(3);
    s.day = YEAR_DAYS;
    expect(ambitionProgress(s, 'neverTrade')).toMatchObject({ have: YEAR_DAYS, need: 3 * YEAR_DAYS, broken: false });
    s.day = 3 * YEAR_DAYS;
    checkGoals(s);
    expect(s.goals.ambitions.completed).toContain('neverTrade');
  });

  it('is broken by the first trade and never completes', () => {
    const s = createInitialState(3);
    s.market = { open: true, day: s.day, neighbours: [{ surplus: 'wood', wants: 'food', traded: {} }] } as never;
    s.resources.wood = 50;
    expect(trade(s, 0, 'wood', -1)).toBeNull();
    expect(s.goals.ambitions.traded).toBe(true);
    s.day = 10 * YEAR_DAYS;
    expect(ambitionProgress(s, 'neverTrade').broken).toBe(true);
    checkGoals(s);
    expect(s.goals.ambitions.completed).not.toContain('neverTrade');
    expect(ambitionIds(s)).not.toContain('neverTrade');
  });
});

describe('pinning', () => {
  it('pins one ambition at a time, unpins, and refuses unknown or finished ones', () => {
    const s = createInitialState(3);
    expect(applyCommand(s, { type: 'pinAmbition', id: 'hundredVillagers' })).toBeNull();
    expect(s.goals.ambitions.pinned).toBe('hundredVillagers');
    expect(applyCommand(s, { type: 'pinAmbition', id: 'neverTrade' })).toBeNull();
    expect(s.goals.ambitions.pinned).toBe('neverTrade');
    expect(applyCommand(s, { type: 'pinAmbition', id: null })).toBeNull();
    expect(s.goals.ambitions.pinned).toBeUndefined();
    expect(applyCommand(s, { type: 'pinAmbition', id: 'marketTown' })).toMatch(/not/i);
    expect(applyCommand(s, { type: 'pinAmbition', id: 'nonsense' })).toMatch(/no such/i);
  });

  it('is saved, and an old save without ambitions loads', () => {
    const s = createInitialState(3);
    applyCommand(s, { type: 'pinAmbition', id: 'fiveGenerations' });
    expect(deserialize(serialize(s))!.goals.ambitions.pinned).toBe('fiveGenerations');
    const old = JSON.parse(serialize(s));
    delete old.state.goals.ambitions;
    expect(deserialize(JSON.stringify(old))!.goals.ambitions).toEqual({ completed: [], traded: false });
  });

  it('is cleared when the pinned ambition is achieved', () => {
    const s = createFullVillage();
    applyCommand(s, { type: 'pinAmbition', id: 'fiveGenerations' });
    s.villagers[0].generation = 5;
    checkGoals(s);
    expect(s.goals.ambitions.pinned).toBeUndefined();
  });

  it('is cleared when the pinned ambition can no longer be achieved', () => {
    const s = createInitialState(3);
    applyCommand(s, { type: 'pinAmbition', id: 'neverTrade' });
    s.goals.ambitions.traded = true;
    checkGoals(s);
    expect(s.goals.ambitions.pinned).toBeUndefined();
  });

  it('an old save that already traded does not count as never trading', () => {
    const s = createInitialState(3);
    s.day = 5 * YEAR_DAYS;
    s.market = { open: false, day: 1, neighbours: [{ surplus: 'wood', wants: 'food', traded: { wood: 2 } }] } as never;
    const old = JSON.parse(serialize(s));
    delete old.state.goals.ambitions;
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.goals.ambitions.traded).toBe(true);
    checkGoals(loaded);
    expect(loaded.goals.ambitions.completed).not.toContain('neverTrade');
  });

  it('an old save with a market that has not been traded at yet is still treated as having traded', () => {
    const s = createInitialState(3);
    s.day = 5 * YEAR_DAYS;
    s.market = { open: false, day: s.day, neighbours: [{ surplus: 'wood', wants: 'food', traded: {} }] } as never;
    const old = JSON.parse(serialize(s));
    delete old.state.goals.ambitions;
    expect(deserialize(JSON.stringify(old)).goals.ambitions.traded).toBe(true);
  });
});
