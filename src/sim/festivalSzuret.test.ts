import balance from './balance.json';
import { addBuilding } from './building';
import { canHold, festivalById, festivalName, festivalProblems, festivalScore, holdDueFestivals, offeredChoices, upcomingFestivals, FESTIVALS } from './festival';
import { createFullVillage, type GameState } from './state';

const D = balance.daysPerSeason;
const AUTUMN = 2 * D;
const def = () => festivalById('szuret');

/** A village on the grape harvest's day, with a green, a vineyard and food set aside. */
function village({ vineyard = true, press = false } = {}): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  if (vineyard) addBuilding(s, 'vineyard', { x: 26, y: 16, rot: 0 }, { done: true });
  if (press) addBuilding(s, 'pressHouse', { x: 30, y: 16, rot: 0 }, { done: true });
  s.day = AUTUMN + def().day - 1;
  s.resources.food = 500;
  s.festival.feast = 60;
  return s;
}

describe('the grape harvest festival (szüret)', () => {
  it('is in autumn, between the harvest festival and St Martin’s Day', () => {
    expect(def().season).toBe('autumn');
    expect(def().day).toBeGreaterThan(festivalById('harvest').day);
    expect(def().day).toBeLessThan(festivalById('stMartin').day);
    expect(FESTIVALS.filter((d) => d.season === 'autumn' && d.day === def().day)).toHaveLength(1);
    expect(def().source).toContain('wikipedia.org');
    const s = village();
    s.families.forEach((f) => (f.culture = 'hungarian'));
    expect(festivalName(s, def())).toBe('szüret');
  });

  it('is held only by a village with a finished vineyard; others pass it without a word', () => {
    const none = village({ vineyard: false });
    expect(canHold(none, def())).toBe(false);
    none.day -= 1;
    expect(upcomingFestivals(none, 9).map((f) => f.id)).not.toContain('szuret');
    none.day += 1;
    const logged = none.log.length;
    holdDueFestivals(none);
    expect(none.festival.result).toBeUndefined();
    expect(none.log).toHaveLength(logged);
    const site = village();
    site.buildings.find((b) => b.kind === 'vineyard')!.done = false;
    expect(canHold(site, def())).toBe(false);
  });

  it('asks for a green and a feast, not a press house or a musician', () => {
    expect(festivalProblems(village(), 'szuret')).toEqual([]);
  });

  it('is a smaller celebration without a press house', () => {
    const without = festivalScore(village(), 'szuret');
    const withPress = festivalScore(village({ press: true }), 'szuret');
    expect(without.press).toBe(0);
    expect(withPress.press).toBe(def().pressPoints);
    expect(withPress.total - without.total).toBe(def().pressPoints);
    const s = village({ press: true });
    holdDueFestivals(s);
    expect(s.festival.result).toMatchObject({ held: true, id: 'szuret' });
    expect(s.festival.result!.parts.press).toBe(def().pressPoints);
    expect(s.festival.result!.parts.feast).toBe(festivalScore(village({ press: true }), 'szuret').feast);
  });

  it('brings joy and Renown, and no newcomers', () => {
    expect(def().newcomers).toEqual([0, 0, 0, 0]);
    const s = village({ press: true });
    const renown = s.renown;
    holdDueFestivals(s);
    expect(s.renown).toBeGreaterThan(renown);
    expect(s.festival.offer).toBeUndefined();
  });

  it('offers wine only once the village makes it', () => {
    const s = village();
    expect(offeredChoices(s, 'szuret').map((c) => c.id)).not.toContain('wine');
  });
});
