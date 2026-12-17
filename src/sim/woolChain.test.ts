import balance from './balance.json';
import { BUILDING_SPECS } from './map';
import { festivalScore } from './festival';
import { marketGoods } from './market';
import { isUnlocked } from './progression';
import { createFullVillage, type GameState } from './state';
import { dailyDelta, advanceDay } from './tick';
import { stockOf, visibleProducts, workshopStatus } from './workshops';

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

  it('a region that is known for embroidery makes it faster', () => {
    const plain = village(['embroiderer'], winter);
    plain.location = 'Mezőség';
    const kalo = village(['embroiderer'], winter);
    kalo.location = 'Kalotaszeg';
    plain.resources.cloth = kalo.resources.cloth = 100;
    expect(workshopStatus(kalo, 'embroiderer').batches).toBeGreaterThan(workshopStatus(plain, 'embroiderer').batches);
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
});
