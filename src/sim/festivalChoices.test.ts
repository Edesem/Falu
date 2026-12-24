import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { holdDueFestivals, festivalChoices, festivalScore, festivalTierName, holdFestival, setFestivalCalendar, FESTIVALS, type FestivalDef } from './festival';
import { createFullVillage, type GameState } from './state';
import { familyMood } from './winter';

const D = balance.daysPerSeason;

function ready(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  s.day = 2 * D - 3; // a few days before the harvest festival
  s.festival.next = { id: 'harvest', day: 2 * D - 1 };
  s.festival.feast = 40;
  return s;
}

afterEach(() => setFestivalCalendar(FESTIVALS));

describe('festival preparation choices', () => {
  it('the harvest festival offers 2 or 3 choices, each with a label, a cost and a score part', () => {
    const choices = festivalChoices('harvest');
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(choices.length).toBeLessThanOrEqual(3);
    for (const c of choices) {
      expect(c.label).toMatch(/\d/);
      expect(Object.keys(c.cost).length).toBeGreaterThan(0);
      expect(c.points).toBeGreaterThan(0);
    }
  });

  it('prepareFestival spends the cost at once and raises the score part', () => {
    const s = ready();
    const before = festivalScore(s, 'harvest');
    const choice = festivalChoices('harvest').find((c) => c.part === 'music')!;
    const wood = s.resources.wood, coins = s.resources.coins, food = s.resources.food;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toBeNull();
    for (const [r, n] of Object.entries(choice.cost)) {
      expect(s.resources[r as 'wood']).toBe({ wood, coins, food }[r as 'wood']! - n!);
    }
    const after = festivalScore(s, 'harvest');
    expect(after.music).toBe(before.music + choice.points);
    expect(after.total).toBe(before.total + choice.points);
  });

  it('refuses a choice the village cannot afford, and one already made', () => {
    const s = ready();
    const choice = festivalChoices('harvest')[0];
    for (const r of Object.keys(choice.cost)) s.resources[r as 'wood'] = 0;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toMatch(/enough/i);
    expect(s.festival.prepared?.harvest ?? []).toEqual([]);
    s.resources.wood = s.resources.coins = s.resources.food = 500;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toBeNull();
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toMatch(/already/i);
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: 'nope' })).toMatch(/no such/i);
  });

  it('can only prepare the next festival, before its day', () => {
    const s = ready();
    const choice = festivalChoices('harvest')[0];
    s.festival.next = { id: 'other', day: 5 };
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toMatch(/next festival/i);
  });

  it('unprepareFestival refunds in full until the day', () => {
    const s = ready();
    const choice = festivalChoices('harvest')[0];
    const stock = { ...s.resources };
    applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    expect(applyCommand(s, { type: 'unprepareFestival', festival: 'harvest', choice: choice.id })).toBeNull();
    expect(s.resources).toEqual(stock);
    expect(festivalScore(s, 'harvest').total).toBe(festivalScore({ ...s, festival: { ...s.festival, prepared: {} } }, 'harvest').total);
    expect(applyCommand(s, { type: 'unprepareFestival', festival: 'harvest', choice: choice.id })).toMatch(/not prepared/i);
    s.day = s.festival.next!.day; // the day itself: too late
    applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    expect(s.festival.prepared?.harvest ?? []).toEqual([]);
  });

  it('takes a choice back from a festival that is no longer the next one, as in a save from before farsang', () => {
    const s = ready();
    const choice = festivalChoices('harvest')[0];
    const stock = { ...s.resources };
    applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    s.festival.next = { id: 'midsummer', day: s.day + 1 }; // another festival has come in before it
    expect(applyCommand(s, { type: 'unprepareFestival', festival: 'harvest', choice: choice.id })).toBeNull();
    expect(s.resources).toEqual(stock);
    expect(s.festival.prepared?.harvest).toEqual([]);
  });

  it('a held festival keeps what was spent; a missed one refunds the choices', () => {
    const held = ready();
    const choice = festivalChoices('harvest')[0];
    applyCommand(held, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    const stock = { ...held.resources };
    holdFestival(held, 'harvest');
    expect(held.festival.prepared?.harvest ?? []).toEqual([]);
    expect(held.resources.wood).toBe(stock.wood);

    const missed = ready();
    applyCommand(missed, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    const spent = { ...missed.resources };
    missed.festival.feast = 0; // no feast: the festival is cancelled
    holdFestival(missed, 'harvest');
    for (const [r, n] of Object.entries(choice.cost)) expect(missed.resources[r as 'wood']).toBe(spent[r as 'wood'] + n!);
    expect(missed.festival.prepared?.harvest ?? []).toEqual([]);
  });
});

describe('festival choices when the festival cannot happen', () => {
  it('refuses to prepare a festival the village is too small to hold', () => {
    const s = ready();
    s.families = s.families.slice(0, 1);
    s.villagers = s.villagers.filter((v) => v.familyId === s.families[0].id);
    const choice = festivalChoices('harvest')[0];
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id })).toMatch(/too small/i);
  });

  it('refunds choices when the village shrank and the day passes without a festival', () => {
    const s = ready();
    const choice = festivalChoices('harvest')[0];
    applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: choice.id });
    const spent = { ...s.resources };
    s.families = s.families.slice(0, 1);
    s.villagers = s.villagers.filter((v) => v.familyId === s.families[0].id);
    s.day = 2 * D; // the first day of autumn
    holdDueFestivals(s);
    for (const [r, n] of Object.entries(choice.cost)) expect(s.resources[r as 'wood']).toBe(spent[r as 'wood'] + n!);
    expect(s.festival.prepared?.harvest ?? []).toEqual([]);
  });

  it('unprepareFestival of an unknown festival is a refusal, not a throw', () => {
    expect(applyCommand(ready(), { type: 'unprepareFestival', festival: 'nope', choice: 'x' })).toMatch(/not prepared/i);
  });
});

describe('festival score tiers and rewards', () => {
  it('names the tiers poor, good, great and legendary', () => {
    expect([0, 1, 2, 3].map(festivalTierName)).toEqual(['poor', 'good', 'great', 'legendary']);
  });

  it('a poor festival costs nothing beyond the feast', () => {
    setFestivalCalendar([{ ...FESTIVALS[0], tiers: { poorBelow: 500, oneFamily: 600, twoFamilies: 700 } }]);
    const s = ready();
    const wood = s.resources.wood;
    holdFestival(s, 'harvest');
    expect(s.festival.result).toMatchObject({ held: true, tier: 0 });
    expect(s.renown).toBe(0);
    expect(s.resources.wood).toBe(wood);
  });

  it('a result carries its tier name; a decor part counts in the breakdown', () => {
    const s = ready();
    s.festival.feast = 100;
    const decor = festivalChoices('harvest').find((c) => c.part === 'decor')!;
    applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: decor.id });
    holdFestival(s, 'harvest');
    expect(s.festival.result!.parts.decor).toBe(decor.points);
    expect(s.festival.result!.tier).toBeGreaterThanOrEqual(1);
  });

  it('a great festival lifts the mood of every family for the days its tier gives', () => {
    const def: FestivalDef = {
      ...FESTIVALS[0],
      tiers: { poorBelow: 1, oneFamily: 2, twoFamilies: 3 },
      mood: [0, 0, 7, 14],
    };
    setFestivalCalendar([def]);
    const s = ready();
    s.festival.feast = 50;
    holdFestival(s, 'harvest');
    expect(s.festival.result!.tier).toBe(3);
    const f = s.families[0];
    expect(familyMood(s, f).joys).toContain('enjoyed the festival');
    s.day += D; // the festival's own 'last festival' glow ends after a season, the joy after 14 days
    expect(familyMood(s, f).joys).not.toContain('enjoyed the festival');
  });

  it('a festival with no choices in data still runs', () => {
    setFestivalCalendar([{ ...FESTIVALS[0], choices: undefined }]);
    expect(festivalChoices('harvest')).toEqual([]);
    const s = ready();
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'harvest', choice: 'x' })).toMatch(/no such/i);
  });
});
