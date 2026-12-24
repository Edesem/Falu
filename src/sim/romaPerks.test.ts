import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { activePerks } from './cultures';
import { isLent } from './events';
import { festivalScore } from './festival';
import { marketPrice, neighbourToday, openMarket, poorSeason, poorSeasonDrop } from './market';
import { nextRandom } from './rng';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';

const D = balance.daysPerSeason;
const romaBand = (s: GameState) => {
  const roma = s.families.filter((f) => f.culture === 'roma').map((f) => f.id);
  return s.villagers.filter((v) => v.job === 'musician' && roma.includes(v.familyId));
};
const silence = (s: GameState) => s.villagers.forEach((v) => v.job === 'musician' && (v.job = 'idle'));

describe('Roma musicians and the feast (#850)', () => {
  const village = () => {
    const s = createFullVillage();
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    s.resources.food = 300;
    s.festival.feast = 40;
    return s;
  };

  it('counts each set-aside food for more with a Roma musician', () => {
    const s = village();
    expect(festivalScore(s).feast).toBeCloseTo(40 * (1 + balance.cultures.romaFeastBonus));
    expect(festivalScore(s).spent).toBe(40);
    silence(s);
    expect(festivalScore(s).feast).toBe(40);
  });

  it('does not stack with a second Roma musician', () => {
    const s = village();
    const roma = s.families.find((f) => f.culture === 'roma')!;
    s.villagers.find((v) => v.familyId === roma.id && v.job !== 'musician')!.job = 'musician';
    expect(activePerks(s).romaFeast).toBe(balance.cultures.romaFeastBonus);
  });
});

/** A season of the wanted kind, found by walking the calendar. */
const seasonDay = (s: GameState, poor: boolean) => {
  for (let season = 1; season < 200; season++) if (poorSeason({ ...s, day: season * D }) === poor) return season * D;
  throw new Error('no such season');
};

const sellWood = (s: GameState, day: number) => {
  s.day = day;
  openMarket(s);
  s.market!.neighbours = s.market!.neighbours.map(() => ({ surplus: '', wants: '', traded: {} }));
  return marketPrice(s, neighbourToday(s, 0), 'wood', 'sell');
};

describe('a poor market season (#852)', () => {
  const M = balance.market.poorSeason;

  it('comes now and then, the same for the same village and season, never in the first year', () => {
    const s = createFullVillage(7);
    const seasons = Array.from({ length: 400 }, (_, i) => poorSeason({ ...s, day: i * D }));
    expect(seasons.slice(0, 4)).toEqual([false, false, false, false]);
    expect(seasons.filter(Boolean).length / 396).toBeGreaterThan(M.chance / 2);
    expect(seasons.filter(Boolean).length / 396).toBeLessThan(M.chance * 2);
    expect(poorSeason({ ...s, day: 9 * D })).toBe(poorSeason({ ...s, day: 10 * D - 1 }));
  });

  it('does not change as the game draws its random numbers', () => {
    const s = createFullVillage();
    const day = seasonDay(s, true);
    for (let i = 0; i < 20; i++) {
      nextRandom(s);
      expect(poorSeason({ ...s, day })).toBe(true);
    }
  });

  it('lowers what neighbours pay, but not what they ask', () => {
    const s = createFullVillage();
    s.villagers = s.villagers.filter((v) => s.families.find((f) => f.id === v.familyId)!.culture !== 'roma');
    const [good, poor] = [seasonDay(s, false), seasonDay(s, true)];
    expect(sellWood(s, poor) / sellWood(s, good)).toBeCloseTo(1 - M.sellDrop, 1);
    s.day = poor;
    const buy = marketPrice(s, neighbourToday(s, 0), 'wood', 'buy');
    s.day = good;
    expect(marketPrice(s, neighbourToday(s, 0), 'wood', 'buy')).toBe(buy);
  });

  it('hurts a Roma village most, and a mixed one by its share of Roma', () => {
    const s = createFullVillage();
    s.day = seasonDay(s, true);
    const share = s.villagers.filter((v) => s.families.find((f) => f.id === v.familyId)!.culture === 'roma').length / s.villagers.length;
    expect(poorSeasonDrop(s)).toBeCloseTo(M.sellDrop + M.romaExtraDrop * (share / balance.cultures.identityShare));
    s.identity = 'roma';
    expect(poorSeasonDrop(s)).toBeCloseTo(M.sellDrop + M.romaExtraDrop);
    s.day = seasonDay(s, false);
    expect(poorSeasonDrop(s)).toBe(0);
  });
});

describe('hiring the band out (#853)', () => {
  const B = balance.market.band;
  const market = () => {
    const s = createFullVillage();
    s.day = balance.market.daysOfSeason[0] - 1;
    openMarket(s);
    return s;
  };

  it('pays coins and takes one Roma musician away for a few days', () => {
    const s = market();
    const [player] = romaBand(s);
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'hireOutBand' })).toBeNull();
    expect(s.resources.coins).toBe(coins + B.coins);
    expect(player.job).toBe('idle');
    expect(isLent(s, player.id)).toBe(true);
    for (let i = 0; i < B.days; i++) advanceDay(s);
    expect(isLent(s, player.id)).toBe(false);
    expect(player.job).toBe('musician');
  });

  it('only once on a market day', () => {
    const s = market();
    const roma = s.families.find((f) => f.culture === 'roma')!;
    s.villagers.find((v) => v.familyId === roma.id && v.job !== 'musician' && v.age >= 16)!.job = 'musician';
    applyCommand(s, { type: 'hireOutBand' });
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'hireOutBand' })).toBe('A player has already gone out today');
    expect(s.resources.coins).toBe(coins);
  });

  it('needs an open market and a Roma musician', () => {
    const s = createFullVillage();
    expect(applyCommand(s, { type: 'hireOutBand' })).toBe('The market is not open today');
    const t = market();
    silence(t);
    expect(applyCommand(t, { type: 'hireOutBand' })).toBe('No Roma musician is free to go');
  });

  it('keeps the player away until they are back: no job, no order', () => {
    const s = market();
    const [player] = romaBand(s);
    applyCommand(s, { type: 'hireOutBand' });
    const away = 'They are away until their errand is done';
    expect(applyCommand(s, { type: 'setJob', villagerId: player.id, job: 'musician' })).toBe(away);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: player.id, target: { type: 'point', x: 1, y: 1 } })).toBe(away);
    expect(player.job).toBe('idle');
    for (let i = 0; i < B.days; i++) advanceDay(s);
    expect(player.job).toBe('musician');
  });

  it('sends only a grown-up, not a child or an elder', () => {
    const s = market();
    const [player] = romaBand(s);
    for (const age of [balance.work.minWorkingAge, balance.elderFromYears]) {
      player.age = age;
      expect(applyCommand(s, { type: 'hireOutBand' })).toBe('No Roma musician is free to go');
    }
  });

  it('keeps the coming-of-age card waiting while they are away', () => {
    const s = market();
    const [player] = romaBand(s);
    applyCommand(s, { type: 'hireOutBand' });
    s.decisions.push({ id: 999, type: 'comingOfAge', villagerId: player.id, wish: 'fisher' });
    for (const accept of [true, false]) {
      expect(applyCommand(s, { type: 'resolveDecision', decisionId: 999, accept })).toBe('They are away until their errand is done');
    }
    expect(player.job).toBe('idle');
    expect(s.decisions.some((d) => d.id === 999)).toBe(true);
  });
});
