import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import {
  FESTIVALS,
  festivalById,
  festivalChoices,
  festivalExpectation,
  festivalIdToday,
  festivalName,
  festivalNext,
  festivalProblems,
  festivalReadiness,
  festivalScore,
  festivalWarnings,
  holdFestival,
  setFestivalCalendar,
} from './festival';
import { createFullVillage, type GameState } from './state';

const D = balance.daysPerSeason;

afterEach(() => setFestivalCalendar(FESTIVALS));

/** A village with a green, a stack of wood and a child to pick flowers, a few days before Midsummer. */
function ready(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  s.day = D;
  s.resources.wood = 200;
  s.resources.food = 200;
  s.resources.coins = 50;
  s.festival.next = { id: 'midsummer', day: festivalById('midsummer').day + D - 1 };
  return s;
}

describe('Midsummer bonfires (Szent Iván / Sânziene)', () => {
  it('falls early in summer, opens to a one-family village and is not yet folklore-checked', () => {
    expect(festivalById('midsummer')).toMatchObject({ season: 'summer', minFamilies: 1, checked: false });
    expect(festivalById('midsummer').day).toBeLessThanOrEqual(5);
    expect(festivalById('midsummer').requirements).toEqual(expect.arrayContaining(['green', 'firewood', 'flowers']));
  });

  it('is the next festival after the Easters, and the harvest festival still follows it', () => {
    const s = createFullVillage();
    s.day = 13; // after both Easters
    expect(festivalNext(s)).toEqual({ id: 'midsummer', day: D + festivalById('midsummer').day - 1 });
    s.day = D + 10;
    expect(festivalNext(s)?.id).toBe('harvest');
  });

  it('is named Szent Iván by a Hungarian village and Sânziene by a Romanian one', () => {
    const s = createFullVillage();
    for (const f of s.families) f.culture = 'hungarian';
    expect(festivalName(s, festivalById('midsummer'))).toMatch(/Szent Iván/);
    for (const f of s.families) f.culture = 'romanian';
    expect(festivalName(s, festivalById('midsummer'))).toMatch(/Sânziene/);
  });

  it('asks for firewood: it is missing without enough wood and met with it', () => {
    const s = ready();
    expect(festivalProblems(s, 'midsummer')).not.toContain('Stack firewood for the bonfire');
    s.resources.wood = 0;
    expect(festivalProblems(s, 'midsummer')).toContain('Stack firewood for the bonfire');
    expect(festivalReadiness(s, 'midsummer').find((r) => /firewood/i.test(r.label))?.met).toBe(false);
  });

  it('asks for flowers: children pick them, or a field has them, and a village with neither lacks them', () => {
    const s = ready();
    expect(s.villagers.some((v) => v.age < balance.comingOfAgeYears)).toBe(true);
    expect(festivalProblems(s, 'midsummer')).not.toContain('Have a child or a field to pick flowers for the wreaths');
    s.villagers = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
    s.buildings = s.buildings.filter((b) => b.kind !== 'field');
    expect(festivalProblems(s, 'midsummer')).toContain('Have a child or a field to pick flowers for the wreaths');
    addBuilding(s, 'field', { x: 30, y: 30, rot: 0 }, { done: true });
    expect(festivalProblems(s, 'midsummer')).not.toContain('Have a child or a field to pick flowers for the wreaths');
  });

  it('asks for an open green', () => {
    const s = ready();
    s.buildings = s.buildings.filter((b) => b.kind !== 'green');
    expect(festivalProblems(s, 'midsummer')).toContain('Build a village green');
  });

  it('offers 2 or 3 choices: a bigger bonfire, flower wreaths, musicians', () => {
    const choices = festivalChoices('midsummer');
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(choices.length).toBeLessThanOrEqual(3);
    expect(choices.find((c) => c.id === 'bonfire')?.cost.wood).toBeGreaterThan(0);
  });

  it('a bigger bonfire raises the score and costs wood', () => {
    const s = ready();
    const before = festivalScore(s, 'midsummer').total;
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'midsummer', choice: 'bonfire' })).toBeNull();
    expect(festivalScore(s, 'midsummer').total).toBeGreaterThan(before);
    expect(s.resources.wood).toBeLessThan(wood);
  });

  it('counts the families at home and the musicians in the score', () => {
    const s = ready();
    const base = festivalScore(s, 'midsummer');
    expect(base.houses).toBeGreaterThan(0);
    s.villagers[0].job = 'musician';
    expect(festivalScore(s, 'midsummer').music).toBeGreaterThan(base.music);
  });

  it('is held without a feast and pays Renown at tier good', () => {
    const s = ready();
    s.villagers[0].job = 'musician';
    applyCommand(s, { type: 'prepareFestival', festival: 'midsummer', choice: 'bonfire' });
    const wood = s.resources.wood;
    const renown = s.renown;
    holdFestival(s, 'midsummer');
    expect(s.festival.result).toMatchObject({ held: true, id: 'midsummer' });
    expect(s.festival.result!.tier).toBeGreaterThanOrEqual(1);
    expect(s.resources.wood).toBe(wood); // the bonfire's wood was spent when it was chosen, and is not charged twice
    expect(s.renown).toBeGreaterThan(renown);
  });

  it('a small village cannot get above great, and gets no newcomers', () => {
    const s = ready();
    s.villagers[0].job = 'musician';
    s.resources.coins += 999;
    s.resources.wood += 999;
    for (const c of festivalChoices('midsummer')) applyCommand(s, { type: 'prepareFestival', festival: 'midsummer', choice: c.id });
    s.families = s.families.slice(0, 1);
    holdFestival(s, 'midsummer');
    expect(s.festival.offer).toBeUndefined();
    expect(festivalExpectation(s, 'midsummer').tier).toBeLessThanOrEqual(2);
  });

  it('can bring one family, at tier legendary only', () => {
    expect(festivalById('midsummer').newcomers).toEqual([0, 0, 0, 1]);
  });

  it('leaves the food set aside for the harvest feast alone', () => {
    const s = ready();
    s.festival.feast = 80;
    const food = s.resources.food;
    holdFestival(s, 'midsummer');
    expect(s.festival.feast).toBe(80);
    expect(s.resources.food).toBe(food);
  });

  it('wood spent on the bigger bonfire still counts as firewood, so preparing cannot cancel the festival', () => {
    const s = ready();
    s.resources.wood = 100;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'midsummer', choice: 'bonfire' })).toBeNull();
    expect(s.resources.wood).toBe(20);
    expect(festivalProblems(s, 'midsummer')).not.toContain('Stack firewood for the bonfire');
    holdFestival(s, 'midsummer');
    expect(s.festival.result).toMatchObject({ held: true });
    expect(s.resources.wood).toBe(20); // the 80 wood of the bonfire already was the firewood
  });

  it('gives no feast warning while the next festival has no feast', () => {
    const s = ready();
    s.festival.feast = 200;
    s.resources.food = 200;
    expect(festivalWarnings(s, 'midsummer')).toEqual([]);
  });

  it('only wood prepared for this festival counts as its firewood', () => {
    const s = ready();
    s.resources.wood = 0;
    s.festival.prepared = { harvest: ['table'] }; // 80 wood spent on the harvest festival's table
    expect(festivalProblems(s, 'midsummer')).toContain('Stack firewood for the bonfire');
  });

  it('the firewood is burnt once: the bonfire choice is the wood, the stock pays only what is short', () => {
    const rich = ready();
    rich.resources.wood = 100;
    applyCommand(rich, { type: 'prepareFestival', festival: 'midsummer', choice: 'bonfire' });
    holdFestival(rich, 'midsummer');
    expect(rich.resources.wood).toBe(20); // 80 for the bonfire, nothing more
    const poor = ready();
    poor.resources.wood = 85;
    applyCommand(poor, { type: 'prepareFestival', festival: 'midsummer', choice: 'bonfire' });
    holdFestival(poor, 'midsummer');
    expect(poor.resources.wood).toBe(5);
    const plain = ready();
    plain.resources.wood = 100;
    holdFestival(plain, 'midsummer');
    expect(plain.resources.wood).toBe(40); // 60 of firewood
  });
});

describe('the festival held today', () => {
  it('is found without reading the older history, however long the village has lived', () => {
    const s = createFullVillage();
    s.day = 1000;
    let oldReads = 0;
    const old = Array.from({ length: 200 }, (_, i) => ({
      id: 'harvest',
      held: true,
      score: 1,
      get day() {
        oldReads++;
        return i;
      },
    }));
    s.festival.history = [...old, { id: 'midsummer', day: 1000, held: true, score: 60 }];
    expect(festivalIdToday(s)).toBe('midsummer');
    s.day = 1001;
    expect(festivalIdToday(s)).toBeUndefined();
    expect(oldReads).toBe(0);
  });

  it('is found behind one that could not be held, and only if it was held', () => {
    const s = createFullVillage();
    s.day = 7;
    s.festival.history = [
      { id: 'midsummer', day: 7, held: true, score: 60 },
      { id: 'harvest', day: 7, held: false, score: 0 },
    ];
    expect(festivalIdToday(s)).toBe('midsummer');
    s.festival.history = [{ id: 'harvest', day: 7, held: false, score: 0 }];
    expect(festivalIdToday(s)).toBeUndefined();
  });
});
