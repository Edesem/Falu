import balance from './balance.json';
import { groundProblem } from './building';
import { isExplored, reveal } from './fog';
import { marketPrice, neighbourToday, openMarket, trade, tradeLeft } from './market';
import { foundNeighbours, noticeNeighbours, villageHint } from './neighbourSites';
import { homeDoor, villageCentre } from './orders';
import { findPath } from './pathfinding';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type GameState } from './state';
import { GameStore } from './store';
import { advanceDay } from './tick';
import { inWater } from './world';

const N = balance.neighbours;
const D = balance.daysPerSeason;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The day the season's first market opens (calendar days count from 1). */
const MARKET = balance.market.daysOfSeason[0] - 1;

const find = (s: GameState, i: number) => {
  reveal(s, s.neighbours[i].x, s.neighbours[i].y, balance.fog.sightRadius);
  noticeNeighbours(s);
};
/** A bare start with a second family, as a market needs. */
function bare(seed = 3): GameState {
  const s = createInitialState(seed);
  s.families.push({ ...s.families[0], id: s.nextId++ });
  return s;
}
function runTo(s: GameState, day: number) {
  while (s.day < day) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
  }
}

describe('where the neighbours are', () => {
  const worlds = SEEDS.map((seed) => createInitialState(seed));

  it('is under the fog, a real journey from home, apart from each other and on dry land', () => {
    for (const s of worlds) {
      const [cx, cy] = villageCentre(s);
      s.neighbours.forEach((n, i) => {
        expect(n.foundOn).toBeUndefined();
        expect(isExplored(s, n.x, n.y)).toBe(false);
        expect(Math.hypot(n.x - cx, n.y - cy)).toBeGreaterThanOrEqual(N.minDistance);
        expect(inWater(s.map, n.x, n.y)).toBe(false);
        for (const m of s.neighbours.slice(i + 1)) expect(Math.hypot(n.x - m.x, n.y - m.y)).toBeGreaterThanOrEqual(N.spacing);
      });
    }
  });

  it('can be walked to from home', () => {
    for (const s of worlds) for (const n of s.neighbours) expect(findPath(s, homeDoor(s, s.villagers[0]), [n.x, n.y]), `${s.map.seed} ${n.name}`).not.toBeNull();
  });

  it('is kept clear of buildings', () => {
    const s = createInitialState(1);
    const n = s.neighbours[0];
    find(s, 0);
    s.explored.fill(1);
    expect(groundProblem(s, { x: n.x, y: n.y, w: 2, h: 2, rot: 0 })).toMatch(/village lies there/);
  });
});

describe('finding a neighbour', () => {
  it('happens when its ground is seen, and is told in the chronicle', () => {
    const s = bare();
    expect(foundNeighbours(s)).toEqual([]);
    find(s, 1);
    expect(foundNeighbours(s)).toEqual([1]);
    expect(s.neighbours[1].foundOn).toBe(s.day);
    expect(s.log.some((l) => l.chronicle && l.text.includes(s.neighbours[1].name))).toBe(true);
    expect(s.news.some((t) => t.includes(s.neighbours[1].name))).toBe(true);
  });

  it('happens when the map is revealed from the dev menu', () => {
    const g = new GameStore(bare());
    g.revealMap();
    expect(foundNeighbours(g.state)).toHaveLength(g.state.neighbours.length);
  });

  it('is already done in the test village, which knows its neighbours', () => {
    const s = createFullVillage();
    expect(foundNeighbours(s)).toHaveLength(s.neighbours.length);
  });
});

describe('the market before and after finding a neighbour', () => {
  it('does not open while none is found, and a trader says which way one lies', () => {
    const s = bare();
    runTo(s, MARKET);
    expect(s.market).toBeUndefined();
    const hint = villageHint(s)!;
    expect(hint).toMatch(/a village to the (north|south|east|west)/);
    expect(s.news).toContain(hint);
    for (const n of s.neighbours) expect(hint).not.toContain(n.name);
  });

  it('gives that hint once a season, not on every market day', () => {
    const s = bare();
    runTo(s, D - 1);
    expect(s.log.filter((l) => /a village to the/.test(l.text))).toHaveLength(1);
  });

  it('opens once one is found, with that village alone to trade with', () => {
    const s = bare();
    find(s, 0);
    runTo(s, MARKET);
    expect(s.market?.open).toBe(true);
    s.resources.wood = 100;
    expect(trade(s, 1, 'wood', -10)).toMatch(/no such neighbour/);
    expect(trade(s, 0, 'wood', -10)).toBeNull();
    expect(tradeLeft(s, 0, 'wood')).toBe(balance.market.limitPerGood - 10);
  });

  it('takes more of a good the more villages are known, up to the same total', () => {
    const s = createInitialState(17);
    openMarket(s);
    const total = () => foundNeighbours(s).reduce((t, i) => t + tradeLeft(s, i, 'wood'), 0);
    const totals = s.neighbours.map((_, i) => {
      find(s, i);
      return total();
    });
    expect(totals.slice(0, 3)).toEqual([20, 40, 60]);
    expect(totals.at(-1)).toBe(60);
    expect(marketPrice(s, neighbourToday(s, 0), 'wood', 'sell')).toBeGreaterThan(0);
  });
});

describe('where the neighbours are, in a save', () => {
  it('is kept, found or not', () => {
    const s = bare();
    find(s, 0);
    expect(deserialize(serialize(s)).neighbours).toEqual(s.neighbours);
  });

  it.each([12, 13])('in a version %i save: the village already knows them, and each gets a spot', (version) => {
    const data = JSON.parse(serialize(bare()));
    data.version = version;
    for (const n of data.state.neighbours) for (const key of ['x', 'y', 'foundOn']) delete n[key];
    if (version < 13) delete data.state.neighbours;
    const s = deserialize(JSON.stringify(data));
    expect(foundNeighbours(s)).toHaveLength(s.neighbours.length);
    for (const n of s.neighbours) expect(Math.hypot(n.x - villageCentre(s)[0], n.y - villageCentre(s)[1])).toBeGreaterThanOrEqual(N.minDistance);
  });
});
