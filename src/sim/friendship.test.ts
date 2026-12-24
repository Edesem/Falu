import balance from './balance.json';
import { applyCommand } from './commands';
import { befriend, fadeFriendships, friendshipLevel, friendshipOf } from './friendship';
import { marketPrice, neighbourToday, openMarket, tradeValue } from './market';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const F = balance.regional.friendship;
const D = balance.daysPerSeason;
const HUNGARIAN = 0;
const ROMANIAN = 1;
const SAXON = 2;

const village = () => {
  const s = knownNeighbours(createFullVillage());
  openMarket(s);
  return s;
};
const friend = (s: GameState, i: number) => friendshipOf(s.neighbours[i]);
/** A neighbour's personality with no say in the gains. */
const plain = (s: GameState) => s.neighbours.forEach((n) => (n.personality = 'quiet'));
const trade = (s: GameState, i: number, amount: number, good = 'food') => expect(applyCommand(s, { type: 'trade', neighbour: i, resource: good, amount })).toBeNull();

describe('friendship', () => {
  it('starts at nothing, in four levels', () => {
    const s = village();
    expect(friend(s, 0)).toBe(0);
    const level = (friendship: number) => friendshipLevel({ ...s.neighbours[0], friendship });
    expect([0, 19, 20, 44, 45, 74, 75, 100].map(level)).toEqual([
      'strangers', 'strangers', 'on good terms', 'on good terms', 'friends', 'friends', 'sworn friends', 'sworn friends',
    ]);
  });

  it('is kept between nothing and a hundred', () => {
    const s = village();
    befriend(s, 0, -5, 'broken');
    expect(friend(s, 0)).toBe(0);
    befriend(s, 0, 500, 'deal');
    expect(friend(s, 0)).toBe(100);
  });

  it('grows with trade, however the trade is split, up to a day’s most', () => {
    const whole = village();
    plain(whole);
    trade(whole, ROMANIAN, F.tradeUnitsPerPoint);
    expect(friend(whole, ROMANIAN)).toBe(1);

    const split = village();
    plain(split);
    for (let i = 0; i < F.tradeUnitsPerPoint; i++) trade(split, ROMANIAN, 1);
    expect(friend(split, ROMANIAN)).toBe(1);
    expect(split.neighbours[ROMANIAN].memory).toHaveLength(1);

    const much = village();
    plain(much);
    much.resources.coins = 10_000;
    much.resources.wood = 100;
    for (const good of ['food', 'wood', 'clay', 'reed']) trade(much, ROMANIAN, F.tradeUnitsPerPoint, good);
    expect(friend(much, ROMANIAN)).toBe(F.tradeMaxPerDay);
  });

  it('weighs each neighbour’s personality', () => {
    const gain = (personality: 'thrifty' | 'busy' | 'proud' | 'welcoming' | 'quiet', reason: 'trade' | 'help' | 'project') => {
      const s = village();
      s.neighbours[0].personality = personality;
      befriend(s, 0, 4, reason);
      return friend(s, 0);
    };
    expect([gain('thrifty', 'trade'), gain('thrifty', 'help')]).toEqual([6, 4]);
    expect([gain('busy', 'help'), gain('busy', 'trade')]).toEqual([6, 4]);
    expect([gain('proud', 'project'), gain('proud', 'help')]).toEqual([6, 4]);
    expect([gain('welcoming', 'trade'), gain('welcoming', 'help'), gain('quiet', 'help')]).toEqual([5, 5, 4]);
  });

  it('remembers the last few things you did', () => {
    const s = village();
    for (let i = 0; i < F.memory + 2; i++) {
      s.day = i;
      befriend(s, 0, 1, 'help', `deed ${i}`);
    }
    expect(s.neighbours[0].memory!.map((m) => m.text)).toEqual(Array.from({ length: F.memory }, (_, i) => `deed ${i + 2}`));
    expect(s.neighbours[0].lastDealOn).toBe(F.memory + 1);
  });

  it('fades when there are no dealings, but not below the floor, and never for quiet villages', () => {
    const s = village();
    s.neighbours.forEach((n) => ((n.personality = 'busy'), (n.lastDealOn = 0)));
    s.neighbours[0].friendship = F.fadeFloor + 1;
    s.neighbours[1].friendship = F.fadeFloor - 1;
    s.neighbours[2].friendship = 90;
    s.neighbours[2].personality = 'quiet';
    s.day = F.fadeAfterDays - 1;
    fadeFriendships(s);
    expect(friend(s, 0)).toBe(F.fadeFloor + 1);
    s.day = F.fadeAfterDays;
    fadeFriendships(s);
    expect([friend(s, 0), friend(s, 1), friend(s, 2)]).toEqual([F.fadeFloor, F.fadeFloor - 1, 90]);
  });

  it('fades at each season’s start', () => {
    const s = knownNeighbours(createFullVillage());
    Object.assign(s.neighbours[0], { personality: 'busy', friendship: 50, lastDealOn: 0 });
    s.day = Math.ceil(F.fadeAfterDays / D) * D - 1;
    advanceDay(s);
    expect(friend(s, 0)).toBe(50 - F.fadePerSeason);
    s.summary = undefined;
    advanceDay(s);
    expect(friend(s, 0)).toBe(50 - F.fadePerSeason);
  });
});

describe('friendship at market', () => {
  const at = (identity: 'hungarian' | 'romanian', friendship: number, side: 'buy' | 'sell', i: number) => {
    const s = knownNeighbours(createFullVillage());
    s.identity = identity;
    s.neighbours[i].friendship = friendship;
    openMarket(s);
    const n = { ...neighbourToday(s, i), surplus: '', wants: '' };
    return marketPrice(s, n, 'food', side);
  };

  it('closes the gap for another culture, though the same culture still pays best', () => {
    const P = balance.market.prices.food;
    const M = balance.market.cultureMatch;
    expect(at('hungarian', 0, 'sell', ROMANIAN)).toBeCloseTo(P.sell * (1 - M), 2);
    expect(at('hungarian', 0, 'buy', ROMANIAN)).toBeCloseTo(P.buy * (1 + M), 2);
    expect(at('hungarian', 100, 'sell', ROMANIAN)).toBeCloseTo(P.sell * (1 + F.sellBonus), 2);
    expect(at('hungarian', 100, 'buy', ROMANIAN)).toBeCloseTo(P.buy, 2);
    expect(at('romanian', 100, 'sell', ROMANIAN)).toBeGreaterThan(at('hungarian', 100, 'sell', ROMANIAN));
    expect(at('romanian', 0, 'sell', ROMANIAN)).toBeGreaterThan(at('hungarian', 100, 'sell', ROMANIAN));
  });

  it('never lets goods bought there be sold straight back for a profit', () => {
    for (const i of [HUNGARIAN, ROMANIAN, SAXON]) {
      for (const identity of ['hungarian', 'romanian'] as const) {
        const s = knownNeighbours(createFullVillage());
        s.identity = identity;
        s.identityStyle = 'szekely';
        s.neighbours[i].friendship = 100;
        s.festival.last = { day: s.day, score: 100 };
        s.resources.coins = 10_000;
        openMarket(s);
        for (const good of ['food', 'wood', 'clay', 'stone', 'cloth']) {
          s.resources[good as 'food'] = 0;
          const n = neighbourToday(s, i);
          const coins = s.resources.coins;
          trade(s, i, 5, good);
          trade(s, i, -5, good);
          expect(s.resources.coins, `${n.name} ${good}`).toBeLessThanOrEqual(coins);
        }
      }
    }
  });

  it('counts from the next market day, so splitting a trade never pays', () => {
    const sell = (lots: number[]) => {
      const s = village();
      s.identity = 'hungarian';
      s.resources.food = 100;
      const coins = s.resources.coins;
      for (const lot of lots) trade(s, ROMANIAN, -lot);
      return s.resources.coins - coins;
    };
    const s = village();
    const n = neighbourToday(s, ROMANIAN);
    const before = tradeValue(s, n, 'food', 'sell', 10);
    trade(s, ROMANIAN, F.tradeUnitsPerPoint, 'wood');
    expect(tradeValue(s, neighbourToday(s, ROMANIAN), 'food', 'sell', 10)).toBe(before);
    expect(sell([10, 10])).toBeLessThanOrEqual(sell([20]));
  });

  it('counts any trade as a dealing, however small', () => {
    const s = village();
    s.day = 40;
    s.market!.day = s.day;
    trade(s, ROMANIAN, 1, 'wood');
    expect(s.neighbours[ROMANIAN].lastDealOn).toBe(40);
  });

  it('holds the opening price on a market opened before it was recorded', () => {
    const s = village();
    s.identity = 'hungarian';
    delete s.market!.neighbours[ROMANIAN].friendship;
    trade(s, ROMANIAN, F.tradeUnitsPerPoint, 'wood');
    expect(neighbourToday(s, ROMANIAN).atOpen).toBe(0);
  });

  it('survives a save, and a save without it still loads', () => {
    const s = village();
    befriend(s, 0, 8, 'help', 'a hand');
    const back = deserialize(serialize(s));
    expect(back.neighbours[0]).toMatchObject({ friendship: s.neighbours[0].friendship, lastDealOn: s.day, memory: [{ day: s.day, text: 'a hand' }] });
    for (const n of s.neighbours) {
      delete n.friendship;
      delete n.lastDealOn;
      delete n.memory;
    }
    expect(friendshipOf(deserialize(serialize(s)).neighbours[0])).toBe(0);
  });
});
