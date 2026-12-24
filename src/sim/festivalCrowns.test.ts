import { addBuilding } from './building';
import balance from './balance.json';
import { hoursOn } from './dayHours';
import { festivalById, holdFestival, prepareFestival } from './festival';
import { festivalCrowned, partsAt } from './positions';
import { createFullVillage, type Culture, type GameState, type Villager } from './state';

const DAY = balance.daysPerSeason + festivalById('midsummer').day - 1;
const EVENING = 0.85;

/** Midsummer day with one villager of each kind, in a family of `culture`. */
function midsummer(culture: Culture, wreaths = false): { s: GameState; who: Record<string, Villager> } {
  const s = createFullVillage();
  s.day = DAY;
  s.families.forEach((f) => (f.culture = culture));
  addBuilding(s, 'green', { x: 14, y: 14, rot: 0 }, { done: true });
  s.resources.wood = 500;
  s.resources.food = 100;
  const person = (id: number, sex: 'f' | 'm', age: number, spouseId?: number): Villager => {
    const v: Villager = { id, familyId: s.families[0].id, name: `P${id}`, age, sex, job: 'idle', skills: {}, spouseId };
    s.villagers.push(v);
    return v;
  };
  const who = { maiden: person(9001, 'f', 20), wife: person(9002, 'f', 20, 9003), man: person(9003, 'm', 20, 9002), girl: person(9004, 'f', 8), toddler: person(9005, 'f', 4), boy: person(9006, 'm', 8), teen: person(9007, 'f', 15), widow: person(9008, 'f', 60) };
  if (wreaths) {
    s.festival.next = { id: 'midsummer', day: DAY + 1 };
    s.day = DAY - 1;
    expect(prepareFestival(s, 'midsummer', 'wreaths')).toBeNull();
    s.day = DAY;
  }
  holdFestival(s, 'midsummer');
  expect(s.festival.result?.held).toBe(true);
  return { s, who };
}

const crowned = (s: GameState, who: Record<string, Villager>, at = EVENING) => Object.keys(who).filter((k) => festivalCrowned(s, who[k], at));

describe('flower crowns at Midsummer', () => {
  it('always crown the unmarried young women of Romanian families', () => {
    const { s, who } = midsummer('romanian');
    expect(crowned(s, who)).toEqual(['maiden']);
  });

  it('crown nobody of another culture unless the wreaths were made', () => {
    const { s, who } = midsummer('hungarian');
    expect(crowned(s, who)).toEqual([]);
  });

  it('crown every girl from six and every unmarried young woman once the wreaths were made', () => {
    const { s, who } = midsummer('saxon', true);
    expect(crowned(s, who)).toEqual(['maiden', 'girl', 'teen']);
  });

  it('crown a founder too, whose sex only their name tells', () => {
    const { s, who } = midsummer('romanian');
    delete who.maiden.sex;
    who.maiden.name = 'Katalin';
    expect(festivalCrowned(s, who.maiden, EVENING)).toBe(true);
  });

  it('crown a betrothed girl, who is not married yet, but no widow', () => {
    const { s, who } = midsummer('romanian');
    who.maiden.betrothedId = who.man.id;
    expect(festivalCrowned(s, who.maiden, EVENING)).toBe(true);
    who.maiden.betrothedId = undefined;
    who.maiden.widowed = true;
    expect(festivalCrowned(s, who.maiden, EVENING)).toBe(false);
  });

  it('are worn from leaving work to the end of the evening', () => {
    const { s, who } = midsummer('romanian');
    expect(crowned(s, who, hoursOn(s.day).gatherAt)).toEqual(['maiden']);
    expect(crowned(s, who, 0.3)).toEqual([]);
    expect(crowned(s, who, partsAt(s))).toEqual([]);
  });

  it('are not worn on another day, nor by one sent elsewhere', () => {
    const { s, who } = midsummer('romanian');
    who.maiden.task = { type: 'go', x: 1, y: 1 } as Villager['task'];
    expect(crowned(s, who)).toEqual([]);
    who.maiden.task = undefined;
    s.day += 1;
    expect(crowned(s, who)).toEqual([]);
  });
});
