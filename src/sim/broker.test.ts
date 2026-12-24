import balance from './balance.json';
import { brokerOffer } from './broker';
import { applyCommand } from './commands';
import { isGone } from './events';
import { isMixedVillage } from './cultures';
import { welcomeFamily } from './festival';
import { openMarket } from './market';
import { regionalOf } from './regional';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';
import { ambitionProgress, availableAmbitions, checkGoals } from './goals';

const B = balance.regional.broker;
const HUNGARIAN = 0;
const ROMANIAN = 1;
const SAXON = 2;

/** A village of two peoples, with a market open and both of the others on good enough terms. */
function village(): GameState {
  const s = knownNeighbours(createFullVillage());
  while (!isMixedVillage(s)) {
    welcomeFamily(s, {
      surname: `Pop${s.families.length}`,
      culture: 'romanian',
      trade: ['farmer'],
      tradeSkill: 0.1,
      color: '#000',
      members: Array.from({ length: 4 }, (_, i) => ({ name: `M${i}`, age: 30 })),
    });
  }
  s.neighbours.forEach((n) => Object.assign(n, { personality: 'quiet', friendship: B.from }));
  openMarket(s);
  return s;
}
const broker = (s: GameState) => applyCommand(s, { type: 'brokerDeal' });
/** What the same days bring a village that carries nothing. */
const idleCoins = (s: GameState) => {
  const twin = structuredClone(s);
  run(twin, B.days);
  return twin.resources.coins;
};
const run = (s: GameState, days: number) => {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
  }
};

describe('a deal to carry', () => {
  it('is between two of different peoples, neither Saxon, and the same all day', () => {
    const s = village();
    const offer = brokerOffer(s)!;
    expect([offer.a, offer.b].sort()).toEqual([HUNGARIAN, ROMANIAN]);
    s.neighbours[HUNGARIAN].friendship = 0;
    expect(brokerOffer(s)).toEqual(offer);
  });

  it('is not there without a mixed village, such a pair, their goodwill or a market', () => {
    const cases: [string, (s: GameState) => void][] = [
      ['one people', (s) => (s.identity = 'hungarian')],
      ['the same people', (s) => (s.neighbours[ROMANIAN].culture = 'hungarian')],
      ['only a Saxon left', (s) => delete s.neighbours[ROMANIAN].foundOn],
      ['too little goodwill', (s) => (s.neighbours[ROMANIAN].friendship = B.from - 1)],
      ['no market', (s) => (s.market = undefined)],
    ];
    for (const [why, spoil] of cases) {
      const s = village();
      spoil(s);
      openMarketAgain(s);
      expect(brokerOffer(s), why).toBeUndefined();
      expect(broker(s), why).not.toBeNull();
    }
  });
  // Friendship counts as it stood when the stalls opened.
  const openMarketAgain = (s: GameState) => s.market && openMarket(s);

  it('pays more between friends', () => {
    const s = village();
    expect(brokerOffer(s)!.coins).toBe(B.coins);
    s.neighbours[HUNGARIAN].friendship = s.neighbours[ROMANIAN].friendship = B.friendFrom;
    openMarket(s);
    expect(brokerOffer(s)!.coins).toBe(B.friendCoins);
    expect(s.neighbours[SAXON].friendship).toBe(B.from);
  });
});

describe('carrying it', () => {
  it('sends one away, counts as trading, and pays on their return, once', () => {
    const s = village();
    const coins = s.resources.coins;
    const without = idleCoins(s);
    expect(broker(s)).toBeNull();
    expect(s.events.away).toHaveLength(1);
    expect(isGone(s, s.events.away[0].villagerId)).toBe(true);
    expect(s.goals.ambitions.traded).toBe(true);
    expect(s.resources.coins).toBe(coins);
    run(s, B.days);
    expect(s.resources.coins - without).toBeCloseTo(B.coins);
    expect(s.neighbours[HUNGARIAN].friendship).toBe(B.from + B.friendship);
    expect(s.neighbours[ROMANIAN].friendship).toBe(B.from + B.friendship);
    expect(regionalOf(s).brokered).toBe(1);
    expect(regionalOf(s).deal).toBeUndefined();
    run(s, 1);
    expect(regionalOf(s).brokered).toBe(1);
  });

  it('is once a market day, with one go-between out at a time', () => {
    const s = village();
    broker(s);
    expect(broker(s)).not.toBeNull();
    openMarket(s);
    expect(broker(s)).not.toBeNull();
    expect(s.events.away).toHaveLength(1);
  });

  it('pays nothing if the go-between does not come back', () => {
    const s = village();
    broker(s);
    const id = s.events.away[0].villagerId;
    s.villagers = s.villagers.filter((v) => v.id !== id);
    const without = idleCoins(s);
    run(s, B.days);
    expect(s.resources.coins).toBeCloseTo(without);
    expect(regionalOf(s).brokered ?? 0).toBe(0);
  });

  it('survives a save while away', () => {
    const s = village();
    broker(s);
    const back = deserialize(serialize(s));
    expect(back.regional?.deal).toEqual(s.regional!.deal);
    run(back, B.days);
    expect(back.regional?.brokered).toBe(1);
  });

  it('makes a go-between of the village after ten', () => {
    const s = village();
    regionalOf(s).brokered = 9;
    expect(ambitionProgress(s, 'goBetween')).toMatchObject({ have: 9, need: 10 });
    checkGoals(s);
    expect(s.goals.ambitions.completed).not.toContain('goBetween');
    const renown = s.renown;
    s.regional!.brokered = 10;
    checkGoals(s);
    expect(s.goals.ambitions.completed).toContain('goBetween');
    expect(s.renown).toBeGreaterThanOrEqual(renown + 25);
  });
});

describe('the go-between ambition', () => {
  const offered = (s: GameState) => availableAmbitions(s).some((a) => a.id === 'goBetween');

  it('is not offered to a village that has claimed one people', () => {
    const s = village();
    expect(offered(s)).toBe(true);
    s.identity = 'romanian';
    expect(offered(s)).toBe(false);
  });

  it('is not offered where no two neighbours could need a go-between', () => {
    const s = village();
    s.neighbours[ROMANIAN].culture = 'hungarian';
    expect(offered(s)).toBe(false);
  });

  it('unpins when it can no longer be done', () => {
    const s = village();
    applyCommand(s, { type: 'pinAmbition', id: 'goBetween' });
    expect(s.goals.ambitions.pinned).toBe('goBetween');
    s.identity = 'romanian';
    run(s, 1);
    expect(s.goals.ambitions.pinned).toBeUndefined();
  });
});
