import balance from './balance.json';
import { addBuilding } from './building';
import { festivalById, festivalChoices } from './festival';
import { growGeese, geesePerPen } from './geese';
import { marketGoods } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay, dailyDelta } from './tick';

const D = balance.daysPerSeason;
const G = balance.geese;

/** A village with `pens` finished goose pens, with or without a child, at the start of `season`. */
function village({ pens = 1, child = true, season = 0 } = {}): GameState {
  const s = createFullVillage();
  s.day = season * D;
  s.villagers = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
  if (child) s.villagers.push({ id: 9000, familyId: s.families[0].id, name: 'Pici', age: 8, job: 'idle', skills: {} } as Villager);
  for (let i = 0; i < pens; i++) addBuilding(s, 'goosePen', { x: 30 + 3 * i, y: 30, rot: 0 }, { done: true });
  s.progression.taken.push('goosePen');
  return s;
}

const geese = (s: GameState) => s.products.geese ?? 0;

describe('geese of the village’s own', () => {
  it('grow by themselves in a pen, faster with a child to mind them, and not in winter', () => {
    for (const season of [0, 1, 2]) {
      const s = village({ season });
      growGeese(s);
      expect(geese(s)).toBeCloseTo(G.perDay);
      const alone = village({ season, child: false });
      growGeese(alone);
      expect(geese(alone)).toBeCloseTo(G.withoutChild);
    }
    const winter = village({ season: 3 });
    growGeese(winter);
    expect(geese(winter)).toBe(0);
  });

  it('are ready for St Martin’s from a pen that stands at the start of spring, child or none', () => {
    const stMartin = 2 * D + festivalById('stMartin').day - 1;
    const cost = festivalChoices('stMartin').find((c) => c.id === 'ownGeese')!.cost.geese!;
    const s = village({ child: false });
    for (; s.day < stMartin; s.day++) growGeese(s);
    expect(geese(s)).toBeGreaterThanOrEqual(cost);
  });

  it('never outgrow their pens, and a stock larger than that is left alone', () => {
    for (const pens of [0, 1, 2]) {
      const s = village({ pens });
      for (let i = 0; i < 200; i++) growGeese(s);
      expect(geese(s)).toBeCloseTo(pens * G.perPen);
    }
    const s = village({ pens: 1 });
    s.products.geese = 10;
    growGeese(s);
    expect(geese(s)).toBe(10);
    expect(geesePerPen).toBe(G.perPen);
  });

  it('add up to whole birds', () => {
    const s = village();
    for (let i = 0; i < 10; i++) growGeese(s);
    expect(geese(s)).toBe(10 * G.perDay);
  });

  it('need a finished pen', () => {
    const s = village({ pens: 0 });
    addBuilding(s, 'goosePen', { x: 30, y: 30, rot: 0 }, { done: false });
    growGeese(s);
    expect(geese(s)).toBe(0);
  });

  it('are forecast as they come on the day', () => {
    const s = village();
    const forecast = (dailyDelta(s) as Record<string, number>).geese;
    advanceDay(s);
    expect(forecast).toBeCloseTo(G.perDay);
    expect(geese(s)).toBeCloseTo(G.perDay);
  });

  it('are kept by a save, and a save without them loads', () => {
    const s = village();
    s.products.geese = 3.4;
    expect(deserialize(serialize(s)).products.geese).toBe(3.4);
    delete s.products.geese;
    expect(geese(deserialize(serialize(s)))).toBe(0);
  });

  it('are not sold, nor eaten in a hungry winter', () => {
    const s = village({ season: 3 });
    s.products.geese = 5;
    expect(marketGoods(s)).not.toContain('geese');
    s.resources.food = 0;
    advanceDay(s);
    expect(geese(s)).toBe(5);
  });
});
