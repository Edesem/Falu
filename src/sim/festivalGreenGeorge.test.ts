import balance from './balance.json';
import { addBuilding } from './building';
import { canHold, festivalById, festivalName, festivalProblems, holdDueFestivals, upcomingFestivals, FESTIVALS } from './festival';
import { createFullVillage, type Culture, type GameState } from './state';

const D = balance.daysPerSeason;
const def = () => festivalById('greenGeorge');

/** A village of one culture on Green George's day, with a green and food set aside. */
function village(culture: Culture = 'roma'): GameState {
  const s = createFullVillage();
  s.families.forEach((f) => (f.culture = culture));
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  s.day = def().day - 1;
  s.resources.food = 500;
  s.festival.feast = 60;
  return s;
}

describe('Green George, the Roma spring festival', () => {
  it('is a spring festival of its own, on a free date, with its sources', () => {
    expect(def().season).toBe('spring');
    expect(def().day).toBeLessThanOrEqual(D);
    expect(FESTIVALS.filter((d) => d.season === 'spring' && d.day === def().day)).toHaveLength(1);
    expect(def().checked).toBe(false);
    expect(def().source).toContain('sacred-texts.com/pag/frazer');
    expect(def().source).toContain('wikipedia.org');
    expect(festivalName(village(), def())).toBe('Green George');
  });

  it('gives an all-Roma village a spring festival', () => {
    const s = village();
    expect(canHold(s, def())).toBe(true);
    s.day -= 1;
    expect(upcomingFestivals(s, 1)[0].id).toBe('greenGeorge');
  });

  it('is held by a village with a Roma family, and not by one without', () => {
    for (const culture of ['hungarian', 'romanian', 'saxon'] as const) expect(canHold(village(culture), def())).toBe(false);
    const mixed = village('hungarian');
    mixed.families[0].culture = 'roma';
    expect(canHold(mixed, def())).toBe(true);
  });

  it('asks for a green and a feast, and brings joy but no newcomers', () => {
    const s = village();
    expect(festivalProblems(s, 'greenGeorge')).toEqual([]);
    const renown = s.renown;
    holdDueFestivals(s);
    expect(s.festival.result).toMatchObject({ held: true, id: 'greenGeorge' });
    expect(s.renown).toBeGreaterThan(renown);
    expect(def().newcomers).toEqual([0, 0, 0, 0]);
  });
});
