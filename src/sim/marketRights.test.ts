import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { applyCommand } from './commands';
import { availableAmbitions, checkGoals } from './goals';
import { judgeRights, rivalStrength, strengthOf } from './marketRights';
import { tradeLeft } from './market';
import { fairInfo, judgeFair } from './regionalFair';
import { deserialize, serialize } from './save';
import { createFullVillage, type Competition, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const R = balance.regional.rights;
const DAYS = balance.daysPerSeason;
const FAIR = (year: number) => (year - 1) * YEAR_DAYS + DAYS + balance.regional.fair.day - 1;
const TIER = 3;

/** A village in the summer of a year, big and famous enough to be worth the rights. */
function village(competition: Competition = 'ambitious', day = FAIR(2) - 2): GameState {
  const s = knownNeighbours(createFullVillage());
  s.settings.competition = competition;
  s.day = day;
  s.progression.tier = TIER;
  s.resources = { ...s.resources, food: 2000, wood: 2000 };
  s.fame = { cheese: { points: 150, peak: 5, sold: 0, lastMade: s.day } };
  s.neighbours.forEach((n) => Object.assign(n, { size: 'small', personality: 'quiet' }));
  while (s.villagers.length < 80) s.villagers.push({ ...s.villagers[0], id: s.nextId++, spouseId: undefined });
  s.events.days = [];
  return s;
}
const run = (s: GameState, days: number) => {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
    s.festival.result = undefined;
  }
};
const judged = (s: GameState) => {
  judgeRights(s, { day: s.day - 1, year: 2, host: 0, results: [] });
  return s.regional?.rights;
};

describe('strength', () => {
  it('grows with people, tier and fame', () => {
    const s = village();
    const before = strengthOf(s, 0);
    s.villagers.push({ ...s.villagers[0], id: s.nextId++ });
    expect(strengthOf(s, 0) - before).toBe(R.you.person);
    expect(strengthOf(s, 1) - strengthOf(s, 0)).toBe(R.you.win);
  });

  it('never reads a neighbour’s culture', () => {
    const s = village();
    const before = rivalStrength(s, 0, 3);
    s.neighbours[0].culture = 'saxon';
    expect(rivalStrength(s, 0, 3)).toBe(before);
  });
});

describe('the market rights', () => {
  it('are nobody’s outside Ambitious', () => {
    for (const c of ['off', 'friendly'] as const) expect(judged(village(c))).toBeUndefined();
    expect(judged(village())).toBe('you');
  });

  it('are not yours below the market town tier', () => {
    const s = village();
    s.progression.tier = TIER - 1;
    expect(judged(s)).not.toBe('you');
  });

  it('stay with the holder unless beaten by the margin', () => {
    const s = village();
    const mine = strengthOf(s, 0);
    Object.assign(s.neighbours[0], { size: 'large', personality: 'proud' });
    const theirs = rivalStrength(s, 0, 2);
    // Sized so that we are ahead of them, but by less than the margin.
    while (strengthOf(s, 0) >= theirs + R.margin) s.villagers.pop();
    while (strengthOf(s, 0) < theirs + 1) s.villagers.push({ ...s.villagers[0], id: s.nextId++ });
    expect(mine).toBeGreaterThan(0);
    s.regional = { rights: 0 };
    expect(judged(s)).toBe(0);
    while (strengthOf(s, 0) < theirs + R.margin) s.villagers.push({ ...s.villagers[0], id: s.nextId++ });
    expect(judged(s)).toBe('you');
  });

  it('give the holder the next fair, not this one', () => {
    const s = village();
    expect(fairInfo(s)!.host).toBe(0);
    run(s, 3);
    expect(s.regional!.rights).toBe('you');
    expect(s.regional!.hosted).toBeUndefined();
    s.day = FAIR(3) - 2;
    expect(fairInfo(s)!.host).toBe('you');
    s.settings.competition = 'friendly';
    expect(fairInfo(s)!.host).not.toBe('you');
  });
});

describe('a fair at home', () => {
  const home = () => {
    const s = village('ambitious', FAIR(3) - 1);
    s.regional = { rights: 'you' };
    return s;
  };

  it('opens a market with double limits, and pays fees and Renown once', () => {
    const s = home();
    s.goals.ambitions.completed.push('marketTown'); // its Renown is not the fair's
    const twin = structuredClone(s);
    twin.settings.competition = 'off';
    run(s, 1);
    run(twin, 1);
    expect(s.market).toMatchObject({ open: true, day: FAIR(3), fair: true });
    expect(s.resources.coins - twin.resources.coins).toBeCloseTo(3 * R.host.feePerVillage);
    expect(s.renown - twin.renown).toBe(R.host.renown);
    const doubled = tradeLeft(s, 0, 'food');
    s.market!.fair = false;
    expect(doubled).toBe(R.host.limitFactor * tradeLeft(s, 0, 'food'));
    expect(s.regional!.hosted).toBe(1);
    run(s, 1);
    expect(s.regional!.hosted).toBe(1);
  });

  it('never pays for buying and selling back', () => {
    const s = home();
    run(s, 1);
    s.identity = 'hungarian';
    s.neighbours[0].friendship = 100;
    s.resources = { ...s.resources, coins: 1000, food: 100, wood: 0 };
    const coins = s.resources.coins;
    for (let i = 0; i < 2; i++) { // 40 units: what the stall trades today
      expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toBeNull();
      expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: -10 })).toBeNull();
    }
    expect(s.resources.coins).toBeLessThanOrEqual(coins);
  });

  it('completes the market town ambition', () => {
    const s = home();
    run(s, 1);
    checkGoals(s);
    expect(s.goals.ambitions.completed).toContain('marketTown');
  });
});

describe('the market town ambition', () => {
  it('is offered in Ambitious only, and unpins when that is left', () => {
    const offered = (s: GameState) => availableAmbitions(s).some((a) => a.id === 'marketTown');
    expect(offered(village('friendly'))).toBe(false);
    const s = village();
    expect(offered(s)).toBe(true);
    applyCommand(s, { type: 'pinAmbition', id: 'marketTown' });
    s.settings.competition = 'friendly';
    run(s, 1);
    expect(s.goals.ambitions.pinned).toBeUndefined();
  });
});

it('keeps the rights in a save', () => {
  const s = village();
  s.regional = { rights: 'you', hosted: 1 };
  expect(deserialize(serialize(s)).regional).toEqual(s.regional);
  judgeFair(s);
});
