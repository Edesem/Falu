import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { festivalChoices } from './festival';
import { eligibleTemplates, goalProgress, startGoal } from './goals';
import { workerOutputMultiplier } from './jobs';
import { NEIGHBOUR_VILLAGES, marketPrice, neighbourToday, openMarket } from './market';
import { createFullVillage, type GameState } from './state';
import { fameProducts } from './fame';
import { productDefs, addStock } from './workshops';

function marketDay(): GameState {
  const s = createFullVillage();
  openMarket(s);
  s.resources.coins = 1000;
  return s;
}
const neighbourOf = (culture: string) => NEIGHBOUR_VILLAGES.findIndex((n) => n.culture === culture);

describe('every product has at least two uses', () => {
  it.each(fameProducts())('%s is on a festival table and sold at market', (p) => {
    const festivalUse =
      (p === 'bread' && balance.festival.breadPoints > 0) ||
      (p === 'embroidery' && balance.festival.embroideryPoints > 0) ||
      festivalChoices('stMartin').some((c) => Object.hasOwn(c.cost ?? {}, p));
    expect(festivalUse).toBe(true);
    expect(Object.hasOwn(balance.market.prices, p)).toBe(true);
    expect(productDefs()[p].famous).toBe(true);
  });
});

describe('market buyers want different products', () => {
  const liked: Record<string, string> = { saxon: 'embroidery', romanian: 'cheese', hungarian: 'bread' };
  it.each(Object.entries(liked))('the %s buyer pays more for %s than the others do', (culture, good) => {
    const s = marketDay();
    s.identity = undefined;
    for (const n of s.market!.neighbours) {
      n.surplus = 'wood';
      n.wants = 'stone';
    }
    const i = neighbourOf(culture);
    const others = NEIGHBOUR_VILLAGES.map((_, k) => k).filter((k) => k !== i);
    const mine = marketPrice(s, neighbourToday(s, i), good, 'sell');
    for (const k of others) expect(mine).toBeGreaterThan(marketPrice(s, neighbourToday(s, k), good, 'sell'));
  });
});

describe('coins buy things', () => {
  it('better seed raises the farmers\' yield, for a price, on market day only', () => {
    const s = marketDay();
    const farmer = s.villagers.find((v) => v.job === 'farmer')!;
    const before = workerOutputMultiplier(s, farmer);
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'buyUpgrade', id: 'seed' })).toBeNull();
    expect(s.resources.coins).toBeLessThan(coins);
    expect(workerOutputMultiplier(s, farmer)).toBeGreaterThan(before);
    s.market!.open = false;
    expect(applyCommand(s, { type: 'buyUpgrade', id: 'seed' })).toMatch(/market/i);
  });

  it('tools speed up every worker, each level dearer, up to a limit', () => {
    const s = marketDay();
    const worker = s.villagers.find((v) => v.job === 'woodcutter')!;
    const before = workerOutputMultiplier(s, worker);
    s.resources.coins = 10000;
    let last = 0;
    for (let k = 0; k < balance.purchases.tools.max; k++) {
      const c = s.resources.coins;
      expect(applyCommand(s, { type: 'buyUpgrade', id: 'tools' })).toBeNull();
      const paid = c - s.resources.coins;
      expect(paid).toBeGreaterThan(last);
      last = paid;
    }
    expect(workerOutputMultiplier(s, worker)).toBeGreaterThan(before);
    expect(applyCommand(s, { type: 'buyUpgrade', id: 'tools' })).toMatch(/no better|enough/i);
  });

  it('refuses a purchase the village cannot afford', () => {
    const s = marketDay();
    s.resources.coins = 0;
    expect(applyCommand(s, { type: 'buyUpgrade', id: 'seed' })).toMatch(/coins/i);
  });

  it('hires a craftsperson family of a product trade at market day', () => {
    const s = marketDay();
    s.progression.taken.push('embroidery');
    addBuilding(s, 'house', { x: 20, y: 20, rot: 0 }, { done: true });
    const families = s.families.length;
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toBeNull();
    expect(s.families.length).toBe(families + 1);
    expect(s.families[families].trade).toContain('embroiderer');
    expect(s.resources.coins).toBe(coins - balance.purchases.hire.cost);
  });

  it('refuses, without throwing or drawing random numbers, when no craftsperson of the trade is left', () => {
    const s = marketDay();
    s.progression.taken.push('embroidery');
    addBuilding(s, 'house', { x: 20, y: 20, rot: 0 }, { done: true });
    for (let k = 0; k < 10; k++) {
      const err = applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' });
      if (err) {
        const rng = s.rngSeed;
        expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toMatch(/no .*left|empty house/i);
        expect(s.rngSeed).toBe(rng);
        return;
      }
      addBuilding(s, 'house', { x: 20 + k * 6, y: 30, rot: 0 }, { done: true });
    }
    throw new Error('never ran out of embroiderers');
  });

  it('will not hire a trade whose product the village has not learned', () => {
    const s = marketDay();
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toMatch(/learn|know/i);
  });
});

describe('product goals', () => {
  it('offers a bread goal once bread is learned, and completes it from the stock', () => {
    const s = createFullVillage();
    expect(eligibleTemplates(s).some((t) => t.id === 'stockBread')).toBe(false);
    s.progression.taken.push('bakery');
    expect(eligibleTemplates(s).some((t) => t.id === 'stockBread')).toBe(true);
    const g = startGoal(s, 'stockBread');
    expect(goalProgress(s, g).have).toBe(0);
    addStock(s, 'bread', g.target);
    expect(goalProgress(s, g).have).toBe(g.target);
    applyCommand(s, { type: 'dismissGoalNotices' });
    expect(s.goals.completed).toContain('stockBread');
  });
});
