import families from './families.json';
import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { festivalChoices, generateCandidate } from './festival';
import { eligibleTemplates, goalProgress, startGoal } from './goals';
import { workerOutputMultiplier } from './jobs';
import { NEIGHBOUR_VILLAGES, marketPrice, neighbourToday, openMarket } from './market';
import { createFullVillage, type FamilyCandidate, type GameState } from './state';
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

  it('only seed and tools can be bought as upgrades, whatever else is listed under purchases', () => {
    const s = marketDay();
    const purchases = balance.purchases as Record<string, unknown>;
    purchases.someNewKey = { cost: 10 };
    try {
      for (const id of ['someNewKey', 'hire']) {
        expect(applyCommand(s, { type: 'buyUpgrade', id: id as 'seed' })).toMatch(/nothing like that/i);
      }
      expect(s.resources.coins).toBe(1000);
    } finally {
      delete purchases.someNewKey;
    }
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

  it('hires no more families than there are empty houses', () => {
    const s = marketDay();
    s.progression.taken.push('embroidery', 'dairy', 'bakery');
    s.buildings.filter((b) => b.kind === 'house' && b.familyId === undefined).forEach((b) => (b.familyId = -1));
    addBuilding(s, 'house', { x: 20, y: 20, rot: 0 }, { done: true });
    const empty = () => s.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId === undefined).length;
    expect(empty()).toBe(1);
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toBeNull();
    expect(empty()).toBe(0); // the new family took the house at once
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'cheesemaker' })).toMatch(/house/i);
  });

  it('will not hire a trade whose product the village has not learned', () => {
    const s = marketDay();
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toMatch(/learn|know/i);
  });
});

describe('surnames of families waiting for an answer', () => {
  const embroiderers = Object.values(families.surnames)
    .flat()
    .filter((x) => x.trade.includes('embroiderer'))
    .map((x) => x.surname);
  const waiting = (surname: string): FamilyCandidate => ({ surname, culture: 'hungarian', trade: ['embroiderer'], tradeSkill: 1, color: '#fff', members: [] });
  function ready(): GameState {
    const s = marketDay();
    s.progression.taken.push('embroidery');
    addBuilding(s, 'house', { x: 20, y: 20, rot: 0 }, { done: true });
    return s;
  }
  const places = {
    'asking to settle': (s: GameState, names: string[]) => void (s.settlers = waiting(names[0])),
    'offered after a festival': (s: GameState, names: string[]) => void (s.festival.offer = { candidates: names.map(waiting), picks: 1 }),
  };

  it.each(Object.entries(places))('is not drawn for a hired family while one is %s', (_, hold) => {
    const s = ready();
    hold(s, [embroiderers[0]]);
    for (let seed = 0; seed < 100; seed++) {
      const c = structuredClone(s);
      c.rngSeed = seed;
      expect(applyCommand(c, { type: 'hireCraftsperson', trade: 'embroiderer' })).toBeNull();
      expect(c.families.at(-1)!.surname).not.toBe(embroiderers[0]);
    }
  });

  it('refuses the hire when the families waiting hold the last surnames of the trade', () => {
    const s = ready();
    s.festival.offer = { candidates: embroiderers.map(waiting), picks: 1 };
    expect(applyCommand(s, { type: 'hireCraftsperson', trade: 'embroiderer' })).toMatch(/no .*left/i);
  });

  it('is drawn again rather than failing when waiting families hold the last names', () => {
    const s = ready();
    const common = Object.values(families.surnames)
      .flat()
      .filter((x) => !(x as { fame?: boolean }).fame);
    for (const x of common.slice(1)) s.families.push({ ...s.families[0], id: 9000 + s.families.length, surname: x.surname });
    s.families = s.families.filter((f) => f.surname !== common[0].surname);
    s.settlers = waiting(common[0].surname);
    expect(generateCandidate(s).surname).toBe(common[0].surname);
  });

  it('is not drawn again for another family that asks', () => {
    const s = ready();
    for (let seed = 0; seed < 100; seed++) {
      s.rngSeed = seed;
      const first = generateCandidate(s);
      s.settlers = first;
      s.rngSeed = seed;
      expect(generateCandidate(s).surname).not.toBe(first.surname);
      s.settlers = undefined;
    }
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

describe('hiring when only a rare culture has a craftsperson left', () => {
  it('still finds the family instead of throwing', () => {
    const s = marketDay();
    s.progression.taken.push('embroidery');
    addBuilding(s, 'house', { x: 20, y: 20, rot: 0 }, { done: true });
    // Every embroiderer family but one Saxon one is already here.
    const left = families.surnames.saxon.find((x) => x.trade.includes('embroiderer'))!;
    for (const list of Object.values(families.surnames)) for (const x of list) if (x.trade.includes('embroiderer') && x !== left) s.families.push({ ...s.families[0], id: 9000 + s.families.length, surname: x.surname });
    for (let seed = 0; seed < 300; seed++) {
      const c = structuredClone(s);
      c.rngSeed = seed;
      expect(applyCommand(c, { type: 'hireCraftsperson', trade: 'embroiderer' })).toBeNull();
      expect(c.families.at(-1)!.surname).toBe(left.surname);
    }
  });
});
