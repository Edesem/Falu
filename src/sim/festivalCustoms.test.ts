import { addBuilding } from './building';
import { FESTIVALS, festivalChoices, festivalScore, holdFestival, offeredChoices, prepareFestival, resetFestivalCalendar, setFestivalCalendar, unprepareFestival } from './festival';
import { createFullVillage, type Culture, type GameState } from './state';

function village(cultures: Culture[], festival: string): GameState {
  const s = createFullVillage();
  s.families.forEach((f, i) => (f.culture = cultures[i % cultures.length]));
  addBuilding(s, 'green', { x: 14, y: 14, rot: 0 }, { done: true });
  s.festival.next = { id: festival, day: s.day + 5 };
  s.resources.coins = 100;
  s.resources.food = 100;
  return s;
}

const ids = (s: GameState, festival: string) => offeredChoices(s, festival).map((c) => c.id);

describe.each([
  { festival: 'easter', choice: 'sprinkling', culture: 'hungarian' as const, other: 'saxon' as const, cost: { coins: 6 } },
  { festival: 'carolling', choice: 'gifts', culture: 'romanian' as const, other: 'hungarian' as const, cost: { food: 12 } },
])('the $culture custom at $festival', ({ festival, choice, culture, other, cost }) => {
  it('is data: a small extra on the houses, with its source', () => {
    const c = festivalChoices(festival).find((x) => x.id === choice)!;
    expect(c).toMatchObject({ part: 'houses', points: 20, cost, cultures: [culture] });
    expect(FESTIVALS.find((d) => d.id === festival)!.source).toContain('https://en.wikipedia.org/wiki/');
  });

  it('is offered only to a village with a family that keeps it', () => {
    expect(ids(village([other], festival), festival)).not.toContain(choice);
    expect(ids(village([other, culture], festival), festival)).toContain(choice);
  });

  it('is refused to a village without one, and spends nothing', () => {
    const s = village([other], festival);
    const before = { ...s.resources };
    expect(prepareFestival(s, festival, choice)).toBe('No family here keeps this custom');
    expect(s.resources).toEqual(before);
  });

  it('stays listed, counts, and is refunded in full after the family has left', () => {
    const s = village([culture, other], festival);
    const before = { ...s.resources };
    const houses = festivalScore(s, festival).houses;
    expect(prepareFestival(s, festival, choice)).toBeNull();
    s.families.forEach((f) => (f.culture = other));
    expect(ids(s, festival)).toContain(choice);
    expect(festivalScore(s, festival).houses).toBe(houses + 20);
    expect(unprepareFestival(s, festival, choice)).toBeNull();
    expect(s.resources).toEqual(before);
  });
});

describe('a custom at the festival itself', () => {
  afterEach(resetFestivalCalendar);

  it('counts on the result card even if the last family that keeps it has left', () => {
    const s = village(['hungarian', 'saxon'], 'easter');
    setFestivalCalendar(FESTIVALS.map((d) => ({ ...d, requirements: [] })));
    expect(prepareFestival(s, 'easter', 'sprinkling')).toBeNull();
    s.families.forEach((f) => (f.culture = 'saxon'));
    s.festival.feast = 40;
    const houses = festivalScore(s, 'easter').houses;
    holdFestival(s, 'easter');
    expect(s.festival.result?.held).toBe(true);
    expect(s.festival.result?.parts.houses).toBe(houses);
  });
});

describe('red eggs', () => {
  it('are what a child gets at Orthodox Easter', () => {
    expect(festivalChoices('orthodoxEaster').find((c) => c.id === 'eggs')!.label).toBe('Red eggs for every child: 20 food');
  });
});
