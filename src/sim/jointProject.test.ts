import balance from './balance.json';
import { applyCommand } from './commands';
import { isGone } from './events';
import { projectKind } from './jointProject';
import type { Stream } from './map';
import { marketPrice, neighbourToday, openMarket, tradeLeft } from './market';
import { tradeLimits } from './neighbours';
import { villageCentre } from './orders';
import { regionalOf } from './regional';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const J = balance.regional.joint;

function village(): GameState {
  const s = knownNeighbours(createFullVillage());
  const [x, y] = villageCentre(s);
  s.neighbours.forEach((n, i) => Object.assign(n, { x: x + 40, y: y + 10 * i, personality: 'quiet', friendship: J.from }));
  s.map.streams = [];
  Object.assign(s.resources, { wood: 300, stone: 300 });
  return s;
}
/** A stream running north to south between home and the neighbours. */
function stream(s: GameState, kind: Stream['kind']): Stream {
  const [x, y] = villageCentre(s);
  return { kind, points: [[x + 20, y - 100], [x + 20, y + 100]], widths: [1, 1], levels: [0, 0] };
}
const start = (s: GameState, neighbour = 0) => applyCommand(s, { type: 'startProject', neighbour });
const run = (s: GameState, days: number) => {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
  }
};
const built = () => {
  const s = village();
  s.neighbours[0].road = { kind: 'road', builtOn: 0 };
  return s;
};

/** Has stall `i` already bought `n` food from the village today. */
function setSold(s: GameState, i: number, n: number): void {
  s.market!.neighbours[i].traded = { food: n };
  s.market!.neighbours[i].sold = { food: n };
}

describe('which project', () => {
  it('is a bridge where a river lies between, a road otherwise, a creek being no river', () => {
    const s = village();
    expect(projectKind(s, 0)).toBe('road');
    s.map.streams = [stream(s, 'creek')];
    expect(projectKind(s, 0)).toBe('road');
    s.map.streams = [stream(s, 'river')];
    expect(projectKind(s, 0)).toBe('bridge');
  });
});

describe('starting a joint project', () => {
  it('pays our half and sends two out of the village', () => {
    const s = village();
    expect(start(s)).toBeNull();
    expect([s.resources.wood, s.resources.stone]).toEqual([300 - J.cost.road.wood, 300 - J.cost.road.stone]);
    expect(s.events.away).toHaveLength(J.workers);
    expect(s.events.away.every((a) => isGone(s, a.villagerId) && a.until === J.days)).toBe(true);
    expect(regionalOf(s).project).toEqual({ neighbour: 0, kind: 'road', until: J.days });
  });

  it('is refused, costing nothing, when it cannot be done', () => {
    const cases: [string, (s: GameState) => void][] = [
      ['not found', (s) => delete s.neighbours[0].foundOn],
      ['too little friendship', (s) => (s.neighbours[0].friendship = J.from - 1)],
      ['no materials', (s) => (s.resources.stone = J.cost.road.stone - 1)],
      ['no hands', (s) => s.villagers.forEach((v) => (v.age = 5))],
      ['already built', (s) => (s.neighbours[0].road = { kind: 'road', builtOn: 0 })],
      ['one under way', (s) => (regionalOf(s).project = { neighbour: 1, kind: 'road', until: 9 })],
    ];
    for (const [why, spoil] of cases) {
      const s = village();
      spoil(s);
      const before = [s.resources.wood, s.resources.stone, s.events.away.length];
      expect(start(s), why).not.toBeNull();
      expect([s.resources.wood, s.resources.stone, s.events.away.length], why).toEqual(before);
    }
  });

  it('finishes after its days, rewarded once', () => {
    const s = village();
    start(s);
    const renown = s.renown;
    run(s, J.days - 1);
    expect(s.neighbours[0].road).toBeUndefined();
    run(s, 1);
    expect(s.neighbours[0].road).toEqual({ kind: 'road', builtOn: J.days });
    expect(s.neighbours[0].friendship).toBe(J.from + J.friendship);
    expect(s.renown).toBeGreaterThanOrEqual(renown + J.renown);
    expect(regionalOf(s).project).toBeUndefined();
    expect(s.events.away).toHaveLength(0);
    expect(s.log.some((l) => l.chronicle && l.text.includes(s.neighbours[0].name))).toBe(true);
    run(s, 1);
    expect(s.neighbours[0].friendship).toBe(J.from + J.friendship);
  });

  it('survives a save midway', () => {
    const s = village();
    start(s);
    run(s, 2);
    const back = deserialize(serialize(s));
    expect(back.regional?.project).toEqual(s.regional!.project);
    run(back, J.days - 2);
    expect(back.neighbours[0].road).toEqual({ kind: 'road', builtOn: J.days });
  });
});

describe('a finished road at market', () => {
  it('raises what they pay, never what they ask', () => {
    const price = (s: GameState, side: 'buy' | 'sell') => {
      openMarket(s);
      return marketPrice(s, { ...neighbourToday(s, 0), surplus: '', wants: '' }, 'food', side);
    };
    const bare = village();
    bare.resources.food = 0;
    const road = built();
    road.resources.food = 0;
    expect(price(road, 'sell')).toBeGreaterThan(price(bare, 'sell'));
    expect(price(road, 'buy')).toBe(price(bare, 'buy'));
  });

  it('lets that stall, and no other, trade more of each good', () => {
    const bare = village();
    openMarket(bare);
    const road = built();
    openMarket(road);
    for (const good of ['food', 'wood']) {
      expect(tradeLeft(road, 0, good, 'sell')).toBe(tradeLeft(bare, 0, good, 'sell') + J.extraTrade);
      expect(tradeLeft(road, 1, good, 'sell')).toBe(tradeLeft(bare, 1, good, 'sell'));
    }
    // The extra is on top of the day's total: the others' being used up does not eat into it.
    setSold(road, 1, tradeLeft(road, 1, 'food', 'sell'));
    setSold(road, 2, tradeLeft(road, 2, 'food', 'sell'));
    expect(tradeLeft(road, 0, 'food', 'sell')).toBe(tradeLeft(bare, 0, 'food', 'sell') + J.extraTrade);
  });

  it('keeps its extra to its own stall when a village found late shrinks the shares', () => {
    const s = built();
    delete s.neighbours[2].foundOn;
    openMarket(s);
    // Both known stalls trade all of the shared total, the road's extra untouched.
    setSold(s, 0, 0);
    setSold(s, 1, tradeLeft(s, 1, 'food', 'sell'));
    s.neighbours[2].foundOn = s.day;
    const limits = tradeLimits(s.neighbours);
    const shared = Math.max(0, limits.reduce((a, b) => a + b, 0) - s.market!.neighbours[1].sold!.food!);
    expect(tradeLeft(s, 2, 'food', 'sell')).toBe(Math.min(limits[2], shared));
    // What the road stall trades over its extra is shared trade, and once that is gone only the extra is left to it.
    setSold(s, 0, shared + J.extraTrade);
    expect(tradeLeft(s, 2, 'food', 'sell')).toBe(0);
    setSold(s, 0, 0);
    setSold(s, 2, tradeLeft(s, 2, 'food', 'sell'));
    expect(tradeLeft(s, 0, 'food', 'sell')).toBeGreaterThanOrEqual(J.extraTrade);
  });

  it('still never pays for buying and selling straight back', () => {
    const s = built();
    s.neighbours[0].friendship = 100;
    s.resources.coins = 10_000;
    s.resources.food = 0;
    openMarket(s);
    const coins = s.resources.coins;
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: 10 })).toBeNull();
    expect(applyCommand(s, { type: 'trade', neighbour: 0, resource: 'food', amount: -10 })).toBeNull();
    expect(s.resources.coins).toBeLessThanOrEqual(coins);
  });
});
