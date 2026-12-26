import balance from './balance.json';
import { addBuilding, buildingObb, groundProblem } from './building';
import { applyCommand } from './commands';
import { obbCircleOverlap, obbPointDistance } from './geom';
import { isExplored, reveal } from './fog';
import { marketPrice, neighbourToday, openMarket, trade, tradeLeft } from './market';
import { villageLayout } from './neighbourLayout';
import { foundNeighbours, groundRise, noticeNeighbours, placeNeighbours, villageHint } from './neighbourSites';
import { homeDoor, villageCentre } from './orders';
import { blockedAt, findPath } from './pathfinding';
import { blockAt, distanceToPaths, laidSamples } from './paths';
import { deserialize, serialize } from './save';
import { distanceToPolyline } from './spline';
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
        for (const m of s.neighbours.slice(i + 1)) expect(Math.hypot(n.x - m.x, n.y - m.y)).toBeGreaterThanOrEqual(n.radius + m.radius);
      });
    }
  });

  it('can be walked to from home', () => {
    for (const s of worlds) for (const n of s.neighbours) expect(findPath(s, homeDoor(s, s.villagers[0]), [n.x, n.y]), `${s.map.seed} ${n.name}`).not.toBeNull();
  });

  it('leaves the rock outcrops alone, which a quarry needs', () => {
    for (const s of worlds)
      for (const n of s.neighbours)
        for (const rock of s.nodes.filter((o) => o.kind === 'outcrop'))
          expect(Math.hypot(rock.x - n.x, rock.y - n.y), `${s.map.seed} ${n.name}`).toBeGreaterThan(n.radius + balance.placement.nodeRadius.outcrop);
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
    expect(tradeLeft(s, 0, 'wood', 'sell')).toBe(balance.market.limitPerGood - 10);
  });

  it('never takes more than the day total, though more villages are found while it is open', () => {
    const s = createInitialState(17);
    expect(s.neighbours.length).toBe(6);
    for (const i of [0, 1, 2]) find(s, i);
    openMarket(s);
    s.resources.wood = 200;
    for (const i of [0, 1, 2]) expect(trade(s, i, 'wood', -20)).toBeNull();
    for (const i of [3, 4, 5]) find(s, i);
    for (const i of [3, 4, 5]) expect(tradeLeft(s, i, 'wood', 'sell')).toBe(0);
    expect(tradeLeft(s, 3, 'stone', 'sell')).toBeGreaterThan(0);
  });

  it('takes more of a good the more villages are known, up to the same total', () => {
    const s = createInitialState(17);
    openMarket(s);
    const total = () => foundNeighbours(s).reduce((t, i) => t + tradeLeft(s, i, 'wood', 'sell'), 0);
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

describe('neighbour spots', () => {
  const apart = (s: GameState) => s.neighbours.every((n, i) => s.neighbours.slice(i + 1).every((m) => Math.hypot(n.x - m.x, n.y - m.y) >= 3));

  it.each([1, 3, 6])('are never shared, even on a map with no fog left (seed %i)', (seed) => {
    const s = createInitialState(seed);
    s.explored.fill(1);
    placeNeighbours(s);
    expect(apart(s)).toBe(true);
    for (const n of s.neighbours) {
      expect(inWater(s.map, n.x, n.y)).toBe(false);
      expect(blockedAt(s, n.x, n.y)).toBe(false);
    }
  });

  it('keep away from the hidden places, passing ones too', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createInitialState(seed);
      for (const n of s.neighbours) for (const p of s.places) expect(Math.hypot(n.x - p.x, n.y - p.y), `seed ${seed}`).toBeGreaterThanOrEqual(n.radius + balance.places.radius);
    }
  });

  it('are found as soon as any of their ground is seen, so nothing is built over an unknown one', () => {
    const s = bare();
    const n = s.neighbours[0];
    reveal(s, n.x + n.radius, n.y, 2);
    expect(isExplored(s, n.x, n.y)).toBe(false);
    noticeNeighbours(s);
    expect(n.foundOn).toBe(s.day);
  });

  it('are found by a single fog cell on a diagonal of their ground', () => {
    const s = bare();
    const n = s.neighbours[0];
    const at = n.radius * 0.65; // inside the circle, between the four points along the axes
    reveal(s, (Math.floor((n.x + at) / balance.fog.cell) + 0.5) * balance.fog.cell, (Math.floor((n.y + at) / balance.fog.cell) + 0.5) * balance.fog.cell, 0.1);
    expect(isExplored(s, n.x + at, n.y + at)).toBe(true);
    noticeNeighbours(s);
    expect(n.foundOn).toBe(s.day);
  });

  it('keep streets out once found', () => {
    const s = bare();
    const n = s.neighbours[0];
    find(s, 0);
    s.explored.fill(1);
    expect(blockAt(s, n.x, n.y)).toMatch(/village lies there/);
  });
});

describe('a find made overnight', () => {
  it('opens the market that same morning', () => {
    const s = bare();
    runTo(s, MARKET - 1);
    const n = s.neighbours[0];
    reveal(s, n.x, n.y, balance.fog.sightRadius);
    advanceDay(s);
    expect(s.market?.open).toBe(true);
  });
});

describe('the trader', () => {
  it('points at a village that can be walked to before a nearer one that cannot', () => {
    const s = bare();
    const [cx, cy] = villageCentre(s);
    // One walled in by water just east of home, one farther off to the west.
    const near = { ...s.neighbours[0], x: cx + 26, y: cy };
    const far = { ...s.neighbours[1], x: cx - 27, y: cy };
    s.neighbours = [near, far];
    s.nodes = [];
    s.map.streams = [];
    // Four strips of water make an island of the near one.
    const water = (x0: number, y0: number, x1: number, y1: number) => ({ kind: 'pond', points: [[cx + x0, cy + y0], [cx + x1, cy + y0], [cx + x1, cy + y1], [cx + x0, cy + y1]] });
    s.map.regions = [water(20, -7, 32, -3), water(20, 3, 32, 7), water(19, -7, 23, 7), water(29, -7, 33, 7)] as typeof s.map.regions;
    expect(villageHint(s)).toMatch(/to the west/);
  });
});

describe('neighbour spots in an old village built all over', () => {
  it.each([1, 3, 6])('are not on its buildings or streets (seed %i)', (seed) => {
    const s = createInitialState(seed);
    s.explored.fill(1);
    // Streets right across the map, and a building every few steps between them.
    for (let y = 5; y < s.map.height; y += 12) s.map.paths.push({ id: 1000 + y, width: balance.paths.width, points: [[0, y], [s.map.width, y]] });
    for (let y = 11; y < s.map.height; y += 12)
      for (let x = 6; x < s.map.width; x += 11) addBuilding(s, 'storehouse', { x, y, rot: 0 }, { done: true });
    placeNeighbours(s);
    for (const n of s.neighbours) {
      for (const b of s.buildings) expect(obbCircleOverlap(buildingObb(b), [n.x, n.y], n.radius), n.name).toBe(false);
      expect(distanceToPaths(s, n.x, n.y), n.name).toBeGreaterThanOrEqual(n.radius);
    }
  });
});

describe('turning a building that already stands in a village', () => {
  it('is still stopped by a tree it would turn into', () => {
    const s = createFullVillage(1);
    // An empty corner of the world: only the building, the village around it and one tree.
    Object.assign(s, { nodes: [], places: [], plots: [], buildings: [] });
    Object.assign(s.map, { paths: [], regions: [], streams: [] });
    s.explored.fill(1);
    const b = addBuilding(s, 'storehouse', { x: 10, y: 10, rot: 0 }, { done: true });
    const step = (balance.placement.rotationStep * Math.PI) / 180;
    // A tree just off the long side, in the way only once turned.
    const { w, h } = buildingObb(b);
    const hits = (at: { x: number; y: number }, rot: number) => groundProblem({ ...s, buildings: [], neighbours: [], nodes: [{ id: 9999, kind: 'tree', amount: 1, ...at }] }, { x: 10, y: 10, w, h, rot }) !== null;
    const around = Array.from({ length: 80 * 80 }, (_, i) => ({ x: 8 + (i % 80) * 0.05, y: 8 + Math.floor(i / 80) * 0.05 }));
    const tree = around.find((p) => !hits(p, 0) && hits(p, step))!;
    expect(tree).toBeDefined();
    s.nodes = [{ id: 9999, kind: 'tree', amount: 1, ...tree }];
    s.neighbours = [{ ...s.neighbours[0], x: 10, y: 10, foundOn: 0 }];
    expect(applyCommand(s, { type: 'rotateBuilding', buildingId: b.id, steps: 1 })).toMatch(/tree/i);
  });
});

describe('the ground a village has', () => {
  it('is bigger the bigger the village is', () => {
    const { small, middling, large } = N.radius;
    expect(small).toBeLessThan(middling);
    expect(middling).toBeLessThan(large);
    for (let seed = 1; seed <= 8; seed++) for (const n of createInitialState(seed).neighbours) expect(n.radius).toBe(N.radius[n.size]);
  });

  it('is fairly level where the land allows', () => {
    let steep = 0;
    let of = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = createInitialState(seed);
      for (const n of s.neighbours) {
        of++;
        if (groundRise(s.map, n.x, n.y, n.radius) > N.rise[1]) steep++;
      }
    }
    expect(steep / of).toBeLessThan(0.2);
  });

  it('in a save from before it had a size reaches only as far as what already stands there', () => {
    const s = createInitialState(3);
    const n = s.neighbours[0];
    n.foundOn = 0;
    n.size = 'large';
    s.nodes = [];
    addBuilding(s, 'storehouse', { x: n.x + 5, y: n.y, rot: 0 }, { done: true });
    const data = JSON.parse(serialize(s));
    for (const m of data.state.neighbours) delete m.radius;
    const loaded = deserialize(JSON.stringify(data));
    expect(loaded.neighbours[0].radius).toBeLessThanOrEqual(4.5);
    expect(loaded.neighbours[0].radius).toBeGreaterThanOrEqual(N.minRadius);
    expect(loaded.neighbours[1].radius).toBeGreaterThan(N.minRadius);
  });
});

describe('the ground a found village stands on', () => {
  const inTheWay = (s: GameState, i: number) => {
    const l = villageLayout(s, i);
    const lines = l.lanes.map(laidSamples);
    return s.nodes.filter((n) => n.kind !== 'sheep' && ([...l.plots, ...l.pieces].some((o) => obbPointDistance(o, [n.x, n.y]) < 0.5) || lines.some((line) => distanceToPolyline(line, [n.x, n.y]) < 0.7)));
  };
  const planted = () => {
    const s = createInitialState(3);
    const [{ x, y }] = villageLayout(s, 0).plots;
    s.nodes.push({ id: s.nextId++, kind: 'tree', x, y, amount: 10 });
    return s;
  };

  it('is cleared of trees where it is built on when it is found', () => {
    const s = planted();
    expect(inTheWay(s, 0)).not.toEqual([]);
    find(s, 0);
    expect(inTheWay(s, 0)).toEqual([]);
  });

  it('is cleared in a save that already knew the village', () => {
    const s = planted();
    s.neighbours[0].foundOn = 1;
    expect(inTheWay(deserialize(serialize(s)), 0)).toEqual([]);
  });

  it('keeps the trees that are in nobody’s way', () => {
    const s = createInitialState(3);
    const { x, y, radius } = s.neighbours[0];
    s.nodes.push({ id: s.nextId++, kind: 'tree', x: x + radius + 1.5, y, amount: 10 });
    const id = s.nextId - 1;
    find(s, 0);
    expect(s.nodes.some((n) => n.id === id)).toBe(true);
  });
});
