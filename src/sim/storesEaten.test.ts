import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { createFullVillage, type GameState } from './state';
import { advanceDay, dailyDelta } from './tick';

const D = balance.daysPerSeason;
const WINTER = 3 * D;

/** A village that knows how to make cheese, on `day`, with no food in store and nobody working. */
function hungryVillage(day = WINTER, stock: Record<string, number> = { cheese: 500 }): GameState {
  const s = createFullVillage();
  s.progression.taken.push('cowshed', 'dairy');
  for (const v of s.villagers) v.job = 'idle';
  s.day = day;
  s.resources.food = 0;
  s.resources.wood = 200;
  Object.assign(s.products, stock);
  return s;
}

const lines = (s: GameState) => s.log.filter((l) => /food has run out/.test(l.text));

describe('a winter of eating the stored products', () => {
  it('tells the player and the chronicle the day cheese is first eaten', () => {
    const s = hungryVillage();
    advanceDay(s);
    expect(lines(s)).toEqual([expect.objectContaining({ day: WINTER, kind: 'warning', chronicle: true })]);
    expect(lines(s)[0].text).toContain('cheese');
    expect(s.news).toContain(lines(s)[0].text);
  });

  it('names bread too, and only what was eaten', () => {
    const s = hungryVillage(WINTER, { bread: 500, cheese: 0 });
    advanceDay(s);
    expect(lines(s)[0].text).toContain('bread');
    expect(lines(s)[0].text).not.toContain('cheese');
  });

  it('says it once in a winter, and again the next', () => {
    const s = hungryVillage();
    advanceDay(s);
    s.resources.food = 0;
    advanceDay(s);
    expect(lines(s)).toHaveLength(1);
    s.day = WINTER + YEAR_DAYS;
    s.resources.food = 0;
    advanceDay(s);
    expect(lines(s)).toHaveLength(2);
  });

  it('says nothing outside winter', () => {
    const s = hungryVillage(D);
    advanceDay(s);
    expect(lines(s)).toHaveLength(0);
  });

  it('says nothing while the food lasts', () => {
    const s = hungryVillage();
    s.resources.food = 200;
    advanceDay(s);
    expect(lines(s)).toHaveLength(0);
  });

  it('the top bar forecast neither tells nor uses up the winter’s notice', () => {
    const s = hungryVillage();
    const news = [...s.news];
    dailyDelta(s);
    expect(lines(s)).toHaveLength(0);
    expect(s.news).toEqual(news);
    advanceDay(s);
    expect(lines(s)).toHaveLength(1);
  });
});
