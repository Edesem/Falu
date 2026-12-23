import balance from './balance.json';
import { buildWorkplaces } from './testing/workplaces';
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

  describe('about idle fonó work', () => {
    const fonoVillage = (job: 'spinner' | 'woolSpinner', season: number) => {
      const s = createFullVillage();
      s.day = season * balance.daysPerSeason + 5;
      for (const v of s.villagers) v.job = 'idle';
      s.villagers.find((v) => v.age >= balance.work.minWorkingAge)!.job = job;
      addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
      s.resources.wood = 100;
      s.products.wool = 10;
      return s;
    };
    const cold = (s: ReturnType<typeof createFullVillage>) => hints(s).find((h) => h.includes('fonó is cold'));
    const noWool = (s: ReturnType<typeof createFullVillage>) => hints(s).find((h) => h.includes('no wool'));

    it('says the fonó is cold in winter, to spinners and wool spinners alike', () => {
      for (const job of ['spinner', 'woolSpinner'] as const) {
        const s = fonoVillage(job, 3);
        expect(cold(s)).toBeUndefined();
        s.resources.wood = 0;
        expect(cold(s)).toMatch(/wood/);
      }
    });

    it('does not call the fonó cold in other seasons, or with nobody working there', () => {
      const autumn = fonoVillage('woolSpinner', 2);
      autumn.resources.wood = 0;
      expect(cold(autumn)).toBeUndefined();
      const empty = fonoVillage('woolSpinner', 3);
      empty.resources.wood = 0;
      for (const v of empty.villagers) v.job = 'idle';
      expect(cold(empty)).toBeUndefined();
    });

    it('says when the wool spinners have run out of wool', () => {
      const s = fonoVillage('woolSpinner', 1);
      expect(noWool(s)).toBeUndefined();
      s.products.wool = 0;
      expect(noWool(s)).toMatch(/shepherd/);
    });

    it('does not blame the wool when it is the cloth store that is full', () => {
      const s = fonoVillage('woolSpinner', 1);
      s.resources.cloth = 100_000;
      expect(noWool(s)).toBeUndefined();
    });

    it('says nothing of wool while the shepherds bring in enough for the day', () => {
      const s = fonoVillage('woolSpinner', 1);
      s.products.wool = 0;
      s.villagers.find((v) => v.job === 'idle' && v.age >= balance.work.minWorkingAge)!.job = 'shepherd';
      buildWorkplaces(s, ['shepherd']);
      expect(noWool(s)).toBeUndefined();
    });
  });
});
