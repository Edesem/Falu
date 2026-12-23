import balance from './balance.json';
import { addBuilding } from './building';
import { BUILDING_SPECS } from './map';
import { festivalChoices, festivalScore } from './festival';
import { marketGoods } from './market';
import { isUnlocked } from './progression';
import { attendsFono } from './fonoAttendance';
import { dailyProduction, gainSkill } from './jobs';
import { buildWorkplaces } from './testing/workplaces';
import { createFullVillage, type GameState } from './state';
import { dailyHeatingNeed } from './winter';
import { dailyDelta, advanceDay } from './tick';
import { planWorkshops, stockOf, visibleProducts, workshopStatus, workshopStocks } from './workshops';

/** A village whose adults hold exactly these jobs (one each, in order), with the chain's buildings listed in `balance`. */
function village(jobs: string[], day = 0): GameState {
  const s = createFullVillage();
  s.day = day;
  for (const v of s.villagers) v.job = 'idle';
  const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge);
  jobs.forEach((j, i) => {
    adults[i].job = j as never;
    adults[i].skills = {};
  });
  s.products ??= {};
  buildWorkplaces(s, jobs);
  return s;
}
const winter = 3 * balance.daysPerSeason;

describe('wool → cloth → embroidery chain', () => {
  it('defines the sheepfold, fonó places for wool spinners and the embroidery workshop', () => {
    expect(BUILDING_SPECS.sheepfold.jobs?.shepherd).toBeGreaterThan(0);
    expect(BUILDING_SPECS.spinningHouse.jobs?.woolSpinner).toBeGreaterThan(0);
    expect(BUILDING_SPECS.embroideryWorkshop.jobs?.embroiderer).toBeGreaterThan(0);
  });

  it('a shepherd shears wool from no input', () => {
    const s = village(['shepherd']);
    advanceDay(s);
    expect(stockOf(s, 'wool')).toBeGreaterThan(0);
  });

  it('a wool spinner spins wool into cloth', () => {
    const s = village(['woolSpinner']);
    s.products.wool = 10;
    const cloth = s.resources.cloth;
    advanceDay(s);
    expect(stockOf(s, 'wool')).toBeLessThan(10);
    expect(s.resources.cloth).toBeGreaterThan(cloth);
  });

  it('an embroiderer turns cloth into embroidery, and idles with a reason when there is no cloth', () => {
    const s = village(['embroiderer']);
    s.resources.cloth = 0;
    expect(workshopStatus(s, 'embroiderer').reason).toMatch(/cloth/i);
    s.resources.cloth = 20;
    advanceDay(s);
    expect(stockOf(s, 'embroidery')).toBeGreaterThan(0);
    expect(s.resources.cloth).toBeLessThan(20);
  });

  it('embroidery is made faster in winter', () => {
    const made = (day: number) => {
      const s = village(['embroiderer'], day);
      s.resources.cloth = 100;
      return workshopStatus(s, 'embroiderer').batches;
    };
    expect(made(winter)).toBeGreaterThan(made(0));
  });

  it('a region that is known for embroidery makes more of it from the same cloth', () => {
    const made = (location: string) => {
      const s = village(['embroiderer'], winter);
      s.location = location;
      s.resources.cloth = 100;
      return planWorkshops(s, workshopStocks(s)).made.embroidery;
    };
    expect(made('Kalotaszeg')).toBeCloseTo(made('Mezőség') * 1.25, 5);
  });

  it('works end to end over a year, and the forecast sees it', () => {
    const s = village(['shepherd', 'woolSpinner', 'embroiderer']);
    s.progression.taken.push('embroidery');
    s.resources.food = 500;
    s.resources.wood = 500;
    const delta = dailyDelta(s);
    expect(delta.wool).toBeGreaterThan(0);
    for (let i = 0; i < balance.daysPerSeason * 4; i++) advanceDay(s);
    expect(stockOf(s, 'embroidery')).toBeGreaterThan(0);
    expect(visibleProducts(s)).toContain('embroidery');
    expect(visibleProducts(s)).not.toContain('wool'); // an intermediate: only in the workshop card
  });

  it('the Know-how tree opens the sheepfold and the embroidery workshop', () => {
    const s = createFullVillage();
    expect(isUnlocked(s, 'sheepfold')).toBe(false);
    expect(isUnlocked(s, 'embroideryWorkshop')).toBe(false);
    s.progression.taken.push('sheepfold', 'embroidery');
    expect(isUnlocked(s, 'sheepfold')).toBe(true);
    expect(isUnlocked(s, 'embroideryWorkshop')).toBe(true);
  });

  it('embroidery is sold at market once learned, and for more than the cloth in it', () => {
    const s = village([]);
    expect(marketGoods(s)).not.toContain('embroidery');
    s.progression.taken.push('embroidery');
    expect(marketGoods(s)).toContain('embroidery');
    const p = balance.market.prices as Record<string, { sell: number }>;
    expect(p.embroidery.sell).toBeGreaterThan(p.cloth.sell * balance.workshops.embroiderer.inputs.cloth);
  });

  it('embroidery on show raises the festival decorations score, up to a limit', () => {
    const s = village([]);
    const base = festivalScore(s, 'harvest').decor;
    s.products.embroidery = 2;
    const two = festivalScore(s, 'harvest').decor;
    expect(two).toBeGreaterThan(base);
    s.products.embroidery = 1000;
    expect(festivalScore(s, 'harvest').decor).toBe(base + balance.festival.embroideryMax * balance.festival.embroideryPoints);
  });

  it('shepherds and others with no winter work still gather at the fonó', () => {
    const s = village(['shepherd', 'embroiderer']);
    const [shepherd] = s.villagers.filter((v) => v.job === 'shepherd');
    expect(attendsFono(shepherd)).toBe(true);
  });

  it('wool is only spun in winter while the fonó can be kept warm', () => {
    const s = village([], winter);
    s.villagers.find((v) => v.age >= balance.work.minWorkingAge)!.job = 'woolSpinner';
    s.products.wool = 10;
    s.resources.wood = 0;
    expect(workshopStatus(s, 'woolSpinner').batches).toBe(0);
    expect(workshopStatus(s, 'woolSpinner').reason).toBe('no workshop');
    addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    expect(workshopStatus(s, 'woolSpinner').reason).toMatch(/cold/i);
    s.resources.wood = 100;
    expect(workshopStatus(s, 'woolSpinner').batches).toBeGreaterThan(0);
  });

  it('embroidery only decorates festivals that have a decorations choice', () => {
    const s = village([]);
    s.products.embroidery = 3;
    expect(festivalScore(s, 'harvest').decor).toBe(6); // the harvest table is decorated
    expect(festivalScore(s, 'carolling').decor).toBe(6);
    expect(festivalChoices('stMartin').some((c) => c.part === 'decor')).toBe(true);
    expect(festivalScore(s, 'stMartin').decor).toBe(6);
  });

  describe('on a winter day when only the wood brought in today heats the fonó', () => {
    const borderline = () => {
      const s = village(['woolSpinner', 'woodcutter'], winter);
      addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
      addBuilding(s, 'woodcutterHut', { x: 10, y: 10, rot: 0 }, { done: true });
      s.products.wool = 10;
      s.resources.wood = dailyHeatingNeed(s) - 0.5;
      expect(dailyProduction(s).wood).toBeGreaterThan(0.5);
      return s;
    };

    it('the forecast counts the wool spun', () => {
      expect(dailyDelta(borderline()).cloth).toBeGreaterThan(0);
    });

    it('the workshop card shows the wool spinners at work', () => {
      expect(workshopStatus(borderline(), 'woolSpinner').batches).toBeGreaterThan(0);
    });

    it('the day spins the wool', () => {
      const s = borderline();
      advanceDay(s);
      expect(stockOf(s, 'wool')).toBeLessThan(10);
    });
  });

  describe('wool spinners practise only when they can work', () => {
    const spinning = (day: number, wood: number) => {
      const s = village(['woolSpinner'], day);
      addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
      s.resources.wood = wood;
      return s;
    };
    const practised = (s: GameState) => {
      gainSkill(s);
      return s.villagers.filter((v) => v.job === 'woolSpinner').map((v) => v.skills.woolSpinner ?? 0);
    };

    it('not at a cold fonó in winter', () => {
      expect(practised(spinning(winter, 0))).toEqual([0]);
    });

    it('at a warm fonó in winter, and in the other seasons', () => {
      expect(practised(spinning(winter, 100))[0]).toBeGreaterThan(0);
      expect(practised(spinning(0, 0))[0]).toBeGreaterThan(0);
    });

    it('not without a place at a fonó', () => {
      // The helper builds the one fonó.
      const s = village(['woolSpinner', 'woolSpinner', 'woolSpinner'], 0);
      expect(practised(s).filter((skill) => skill > 0)).toHaveLength(BUILDING_SPECS.spinningHouse.jobs!.woolSpinner!);
    });
  });
});
