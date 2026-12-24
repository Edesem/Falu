import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands';
import { YEAR_DAYS } from './calendar';
import { AMBITION_TEMPLATES, ambitionProgress, availableAmbitions, checkGoals } from './goals';
import { births } from './life';
import { openMarket, trade } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type GameState } from './state';

const always = () => 0;
const ambitionIds = (s: GameState) => availableAmbitions(s).map((a) => a.id);

describe('which ambitions are offered', () => {
  it('lists the ones whose systems exist and hides the rest', () => {
    const s = createInitialState(3);
    expect(ambitionIds(s).sort()).toEqual(['danceWinner', 'famousProduct', 'fiveGenerations', 'hundredVillagers', 'neverTrade', 'prettiestVillage']);
    // The later ones are in the data but wait for their systems.
    for (const id of ['marketTown']) expect(AMBITION_TEMPLATES.some((a) => a.id === id)).toBe(true);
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
    for (const v of s.villagers) delete v.motherId; // nobody is anybody's child yet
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

describe('five generations in an older village (#484)', () => {
  /** A grandmother, her child and her grandchild, none with a recorded generation (born before it was kept). */
  function threeGenerations() {
    const s = createFullVillage();
    for (const v of s.villagers) { delete v.motherId; delete v.generation; }
    const [a, b, c] = s.villagers;
    // Unmarried, so the made-up line cannot loop through a founding marriage; the other families still have babies.
    for (const v of s.villagers) if ([a, b, c].some((x) => x.id === v.id || x.id === v.spouseId)) delete v.spouseId;
    b.motherId = a.id;
    c.motherId = b.id;
    return { s, a, b, c };
  }

  it('counts the generations from who is whose child', () => {
    expect(ambitionProgress(threeGenerations().s, 'fiveGenerations').have).toBe(3);
  });

  it('counts a child whose mother has died as at least the second generation', () => {
    const { s, a, b, c } = threeGenerations();
    s.villagers = s.villagers.filter((v) => v !== a && v !== c);
    expect(b.motherId).toBe(a.id);
    expect(ambitionProgress(s, 'fiveGenerations').have).toBe(2);
  });

  it('does not take a later husband from another family for the father', () => {
    const { s, a, b } = threeGenerations();
    // The grandmother, widowed, has since married into another family, into its third generation.
    const other = s.villagers.find((v) => v.familyId !== b.familyId)!;
    other.generation = 3;
    s.villagers = s.villagers.filter((v) => v.motherId !== b.id);
    a.familyId = other.familyId;
    a.spouseId = other.id;
    expect(ambitionProgress(s, 'fiveGenerations').have).toBe(3); // the stepfather's own, not one more for b
    other.generation = 4;
    b.familyId = a.familyId; // had b been born into his family, he would be the father
    expect(ambitionProgress(s, 'fiveGenerations').have).toBe(5);
  });

  it('a baby of an unrecorded line carries the line on', () => {
    const { s } = threeGenerations();
    births(s, always);
    for (const baby of s.villagers.filter((v) => v.age === 0)) {
      const mother = s.villagers.find((v) => v.id === baby.motherId)!;
      expect(baby.generation).toBeGreaterThan(mother.motherId === undefined ? 1 : 2);
    }
    expect(s.villagers.some((v) => v.age === 0)).toBe(true);
  });

  it('never goes backwards when the youngest of a line is lost, across a save too', () => {
    const { s, c } = threeGenerations();
    checkGoals(s);
    s.villagers = s.villagers.filter((v) => v !== c);
    expect(ambitionProgress(s, 'fiveGenerations').have).toBe(3);
    expect(ambitionProgress(deserialize(serialize(s)), 'fiveGenerations').have).toBe(3);
  });
});

describe('never trade', () => {
  it('counts the days without trading and completes after three years', () => {
    const s = createInitialState(3);
    openMarket(s);
    s.day = YEAR_DAYS;
    expect(ambitionProgress(s, 'neverTrade')).toMatchObject({ have: YEAR_DAYS, need: 3 * YEAR_DAYS, broken: false });
    s.day = 3 * YEAR_DAYS;
    checkGoals(s);
    expect(s.goals.ambitions.completed).toContain('neverTrade');
  });

  it('does not count before a market has ever opened: nobody has been asked to trade (#482)', () => {
    const s = createInitialState(3);
    s.day = 5 * YEAR_DAYS;
    expect(ambitionProgress(s, 'neverTrade')).toMatchObject({ have: 0, broken: false });
    checkGoals(s);
    expect(s.goals.ambitions.completed).not.toContain('neverTrade');
  });

  it('counts from the day the market first opened, not from later market days (#482)', () => {
    const s = createInitialState(3);
    s.day = YEAR_DAYS;
    openMarket(s);
    s.day = 2 * YEAR_DAYS;
    openMarket(s);
    expect(ambitionProgress(s, 'neverTrade').have).toBe(YEAR_DAYS);
    s.day = 4 * YEAR_DAYS;
    checkGoals(deserialize(serialize(s)));
    expect(ambitionProgress(s, 'neverTrade').have).toBe(3 * YEAR_DAYS);
  });

  it('keeps what an older save had counted, if its village had already seen a market (#482)', () => {
    const s = createInitialState(3);
    s.day = 2 * YEAR_DAYS;
    openMarket(s);
    const old = JSON.parse(serialize(s));
    delete old.state.goals.ambitions.marketSince;
    expect(ambitionProgress(deserialize(JSON.stringify(old)), 'neverTrade').have).toBe(2 * YEAR_DAYS);
  });

  it('is broken by the first trade and never completes', () => {
    const s = createInitialState(3);
    s.neighbours[0].foundOn = 0;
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
