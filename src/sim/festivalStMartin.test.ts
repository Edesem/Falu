import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { canHold, festivalById, festivalChoices, festivalName, offeredChoices, festivalNext, festivalProblems, festivalReadiness, festivalScore, holdFestival, FESTIVALS } from './festival';
import { createFullVillage, type GameState } from './state';

const D = balance.daysPerSeason;
const AUTUMN = 2 * D;

function village(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  return s;
}

describe("St Martin's Day", () => {
  it('is in the calendar in autumn, after the harvest festival, and opens at one family', () => {
    const def = festivalById('stMartin');
    expect(def.season).toBe('autumn');
    expect(def.day).toBeGreaterThan(festivalById('harvest').day);
    expect(def.minFamilies).toBe(1);
    expect(def.checked).toBe(false);
    expect(FESTIVALS.filter((d) => d.season === 'autumn' && d.day === def.day)).toHaveLength(1);
  });

  it('is named per culture, with a plain default', () => {
    const def = festivalById('stMartin');
    expect(def.names.default).toBe("St Martin's Day");
    expect(def.names.hungarian).toBeTruthy();
    expect(def.names.romanian).toBeTruthy();
    expect(def.names.saxon).toBeTruthy();
    const s = village();
    s.families.forEach((f) => (f.culture = 'saxon'));
    expect(festivalName(s, def)).toBe(def.names.saxon);
  });

  it('asks for a green and a feast but no musician', () => {
    const s = village();
    s.festival.feast = 0;
    expect(festivalReadiness(s, 'stMartin').map((r) => r.met)).toEqual([true, false]);
    expect(festivalProblems(s, 'stMartin')).toEqual(['Set food aside for the feast']);
    s.festival.feast = 20;
    expect(festivalProblems(s, 'stMartin')).toEqual([]);
  });

  it('is the next festival after the harvest one', () => {
    const s = village();
    s.day = AUTUMN; // harvest day
    expect(festivalNext(s)).toEqual({ id: 'stMartin', day: AUTUMN + festivalById('stMartin').day - 1 });
  });

  it('a homestead of one family can hold it', () => {
    const s = village();
    s.families = s.families.slice(0, 1);
    s.villagers = s.villagers.filter((v) => v.familyId === s.families[0].id);
    expect(canHold(s, festivalById('stMartin'))).toBe(true);
  });

  it('the table grows with the households who sit at it', () => {
    const s = village();
    s.festival.feast = 0;
    const before = festivalScore(s, 'stMartin');
    expect(before.houses).toBeGreaterThan(0);
    const house = s.buildings.find((b) => b.kind === 'house' && b.done && b.familyId !== undefined)!;
    house.familyId = undefined;
    expect(festivalScore(s, 'stMartin').houses).toBeLessThan(before.houses);
    expect(festivalScore(s, 'stMartin').music).toBe(0);
  });

  it('offers geese, a longer table, fresh bread, a cheese board and new wine as choices that raise the score', () => {
    const choices = festivalChoices('stMartin');
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(choices.length).toBeLessThanOrEqual(6); // our own geese, the cheese board and new wine are product sinks, listed once learned (#452, #60)
    expect(choices.some((c) => c.part === 'feast')).toBe(true);
    expect(choices.some((c) => c.part === 'decor')).toBe(true);
  });

  it('prepares a choice and scores it when held', () => {
    const s = village();
    s.day = AUTUMN + 5;
    s.festival.next = { id: 'stMartin', day: AUTUMN + 10 };
    s.festival.feast = 30;
    s.resources.food = 300;
    s.resources.coins = 100;
    s.resources.wood = 100;
    const geese = festivalChoices('stMartin').find((c) => c.part === 'feast')!;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'stMartin', choice: geese.id })).toBeNull();
    s.day = AUTUMN + 10;
    holdFestival(s, 'stMartin');
    expect(s.festival.result?.held).toBe(true);
    expect(s.festival.result?.id).toBe('stMartin');
    expect(s.festival.result?.parts.feast).toBeGreaterThanOrEqual(30 + geese.points);
    expect(s.festival.history?.at(-1)).toMatchObject({ id: 'stMartin', held: true });
  });

  it('does not use up the harvest festival result for goals', () => {
    const s = village();
    s.day = AUTUMN + 10;
    s.festival.feast = 30;
    holdFestival(s, 'stMartin');
    expect(s.festival.last).toBeUndefined();
  });

  it('brings a family only at the legendary tier, and the player can welcome it', () => {
    const def = festivalById('stMartin');
    expect(def.newcomers.slice(0, 3).every((n) => n === 0)).toBe(true);
    const s = village();
    s.day = AUTUMN + 10;
    s.festival.feast = 400;
    s.resources.food = 400;
    s.buildings.filter((b) => b.kind === 'house').forEach((b) => (b.familyId = undefined)); // free houses for the guests
    holdFestival(s, 'stMartin');
    expect(s.festival.result?.tier).toBe(3);
    expect(s.festival.offer?.candidates).toHaveLength(2);
    expect(s.festival.offer?.picks).toBe(1); // the village welcomes one of the two
  });

  it('a later festival does not replace an offer the player has not answered', () => {
    const s = village();
    s.day = AUTUMN + 10;
    s.festival.feast = 400;
    s.resources.food = 400;
    holdFestival(s, 'stMartin');
    const offer = s.festival.offer!;
    expect(offer).toBeDefined();
    s.festival.feast = 400;
    s.resources.food = 400;
    holdFestival(s, 'stMartin');
    expect(s.festival.offer).toBe(offer);
  });

  it('a shorter joy from a later festival does not cut a longer one short', () => {
    const s = village();
    s.day = AUTUMN + 10;
    s.festival.joyUntilDay = s.day + 50;
    s.festival.feast = 60;
    holdFestival(s, 'stMartin');
    expect(s.festival.joyUntilDay).toBe(AUTUMN + 10 + 50);
  });

  it('is cancelled without a feast, and nothing is lost', () => {
    const s = village();
    s.day = AUTUMN + 10;
    s.festival.feast = 0;
    holdFestival(s, 'stMartin');
    expect(s.festival.result?.held).toBe(false);
    expect(s.festival.history?.at(-1)).toMatchObject({ id: 'stMartin', held: false });
  });
});

describe('choices that cost a product', () => {
  const offered = (s: GameState) => offeredChoices(s, 'stMartin').map((c) => c.id);

  it('are not offered before the village has learned the product', () => {
    expect(offered(village())).toEqual(['geese', 'bread', 'table']);
  });

  it('are offered once it is learned, stocked or not', () => {
    const s = village();
    s.progression.taken.push('dairy');
    s.products.cheese = 0;
    expect(offered(s)).toContain('cheese');
  });

  it('stay listed when already prepared, so they can be taken back', () => {
    const s = village();
    s.festival.prepared = { stMartin: ['cheese'] };
    expect(offered(s)).toContain('cheese');
  });
});

describe("St Martin's geese from the village's own pen", () => {
  /** A village that keeps geese, on a day before St Martin's when the table is being got ready. */
  function keeping(): GameState {
    const s = village();
    s.day = AUTUMN + 5;
    s.festival.next = { id: 'stMartin', day: AUTUMN + festivalById('stMartin').day - 1 };
    s.progression.taken.push('goosePen');
    s.products.geese = 5;
    s.resources.coins = 100;
    return s;
  }
  const offered = (s: GameState) => offeredChoices(s, 'stMartin').map((c) => c.id);

  it('are offered beside the bought ones, only to a village that keeps them', () => {
    expect(offered(village())).not.toContain('ownGeese');
    expect(offered(keeping())).toEqual(expect.arrayContaining(['geese', 'ownGeese']));
  });

  it('cost four geese and add more to the feast than bought ones', () => {
    const s = keeping();
    const before = festivalScore(s, 'stMartin').feast;
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'stMartin', choice: 'ownGeese' })).toBeNull();
    expect(s.products.geese).toBe(1);
    expect(festivalScore(s, 'stMartin').feast).toBe(before + 50);
    expect(applyCommand(s, { type: 'unprepareFestival', festival: 'stMartin', choice: 'ownGeese' })).toBeNull();
    expect(s.products.geese).toBe(5);
  });

  it.each([['geese', 'ownGeese'], ['ownGeese', 'geese']])('rule each other out: %s then %s', (first, second) => {
    const s = keeping();
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'stMartin', choice: first })).toBeNull();
    expect(applyCommand(s, { type: 'prepareFestival', festival: 'stMartin', choice: second })).toBe('The geese for the table are already seen to');
  });
});
