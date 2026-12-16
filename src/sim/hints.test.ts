import balance from './balance.json';
import { hints } from './hints';
import { addBuilding } from './building';
import { createFullVillage } from './state';

describe('hints', () => {
  it('in the first season, says when winter comes and how much wood it needs', () => {
    const s = createFullVillage();
    s.day = 10;
    const families = s.families.filter((f) => f.leftOnDay === undefined).length;
    const winterIn = 3 * balance.daysPerSeason - 10;
    const wood = families * balance.heating.winter * balance.daysPerSeason;
    expect(hints(s)).toContain(`Winter is coming in ${winterIn} days. You’ll need about ${wood} wood to stay warm.`);
  });

  it('explains the job board on the first days', () => {
    expect(hints(createFullVillage()).some((h) => h.includes('job board'))).toBe(true);
  });

  it('points to the reed bed and clay pit until they exist', () => {
    const s = createFullVillage();
    expect(hints(s).some((h) => h.includes('reed bed'))).toBe(true);
    addBuilding(s, 'reedBed', { x: 25, y: 5, rot: 0 }, { done: true });
    addBuilding(s, 'clayPit', { x: 30, y: 20, rot: 0 }, { done: true });
    expect(hints(s).some((h) => h.includes('reed bed'))).toBe(false);
  });

  it('tells reed cutters with no reed bed that they have no work', () => {
    const s = createFullVillage();
    s.families[0].trade = ['reedCutter'];
    expect(hints(s).some((h) => h.includes('reed cutters'))).toBe(true);
    addBuilding(s, 'reedBed', { x: 25, y: 5, rot: 0 }, { done: true });
    expect(hints(s).some((h) => h.includes('reed cutters'))).toBe(false);
  });

  it('suggests a spinning house to a village with a spinning family and no fonó', () => {
    const s = createFullVillage();
    s.day = 2 * balance.daysPerSeason + 5;
    s.families[0].trade = ['spinner'];
    expect(hints(s).some((h) => h.includes('spinning house'))).toBe(true);
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    expect(hints(s).some((h) => h.includes('spinning house'))).toBe(false);
  });

  it('shows at most four hints, and none after the first year', () => {
    const s = createFullVillage();
    expect(hints(s).length).toBeLessThanOrEqual(4);
    s.day = 4 * balance.daysPerSeason + 10;
    expect(hints(s)).toEqual([]);
  });
});
