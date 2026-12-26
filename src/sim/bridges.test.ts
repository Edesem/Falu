import balance from './balance.json';
import { addBuilding, canAfford, hasSpot, moveProblem, rotateBuilding } from './building';
import { bridgeCost, planBridge, resizeBridge, steppedSize } from './bridges';
import { applyCommand } from './commands';
import type { Building, Stream } from './map';
import { markBuilt, walkPerDay } from './orders';
import { drawPath } from './paths';
import { crossingsOf, findPath } from './pathfinding';
import { deserialize, serialize } from './save';
import type { GameState } from './state';
import { finishedBridge } from './testing/bridge';
import { bareWorld } from './testing/testPose';
import { inWater } from './world';

/** A bare world with the barn at (20, 40) and a river from edge to edge at x = 40. */
function split(width = 5, kind: Stream['kind'] = 'river'): GameState {
  const s = bareWorld();
  const points = Array.from({ length: s.map.height + 1 }, (_, y): [number, number] => [40, y]);
  s.map.streams = [{ kind, points, widths: points.map(() => width), levels: points.map(() => -0.3) }];
  s.buildings = [{ id: 9001, kind: 'villageHall', x: 20, y: 40, rot: 0, w: 4, h: 3, progress: 1, required: 1, done: true }];
  s.nodes = [];
  Object.assign(s.resources, { wood: 900, stone: 900, clay: 900, reed: 900 });
  return s;
}
const bridgeOf = (s: GameState) => s.buildings.find((b) => b.kind === 'bridge') as Building;
const place = (s: GameState, x = 40, y = 30, rest: { rot?: number; width?: number; longer?: number } = {}) => applyCommand(s, { type: 'placeBridge', x, y, rot: 0, ...rest });

describe('planning a bridge', () => {
  it('lies square across the river and reaches from bank to bank, wide river or narrow', () => {
    for (const width of [3.6, 5, 7]) {
      const s = split(width);
      const { box, problem } = planBridge(s, 38, 30, 0);
      expect(problem).toBeNull();
      expect(box.x).toBeCloseTo(40, 1);
      expect(box.y).toBeCloseTo(30, 1);
      expect(Math.abs(Math.sin(box.rot))).toBeLessThan(0.01);
      expect(box.w).toBeGreaterThan(width + 1);
      expect(box.w).toBeLessThan(width + 3);
      for (const side of [-1, 1]) expect(inWater(s.map, box.x + (side * box.w) / 2, box.y)).toBe(false);
    }
  });

  it('is longer when it is turned to cross at a slant', () => {
    const s = split();
    const turned = planBridge(s, 40, 30, Math.PI / 6);
    expect(turned.problem).toBeNull();
    expect(turned.box.w).toBeGreaterThan(planBridge(s, 40, 30, 0).box.w + 0.5);
  });

  it('can be made longer and wider than it needs to be, within limits', () => {
    const s = split();
    const plain = planBridge(s, 40, 30, 0).box;
    const big = planBridge(s, 40, 30, 0, { width: 1.8, longer: 1 }).box;
    expect(big.w).toBeCloseTo(plain.w + 1, 2);
    expect(big.h).toBe(1.8);
    expect(planBridge(s, 40, 30, 0, { width: 99 }).box.h).toBe(balance.bridge.width.max);
  });

  it('is refused away from a river, over a creek and over water that is too wide', () => {
    expect(planBridge(split(), 20, 20, 0).problem).toMatch(/river/);
    expect(planBridge(split(1.5, 'creek'), 40, 30, 0).problem).toMatch(/river/);
    expect(planBridge(split(16), 40, 30, 0).problem).toMatch(/too wide/);
  });

  it('is refused where something stands on the bank, and between two far banks', () => {
    const s = split();
    s.nodes.push({ id: 5000, kind: 'tree', x: 36.8, y: 30, amount: 10 });
    expect(planBridge(s, 40, 30, 0).problem).toMatch(/tree/);
    const far = split();
    far.map.streams!.push({ ...far.map.streams![0], points: far.map.streams![0].points.map(([, y]) => [60, y]) });
    expect(planBridge(far, 60, 30, 0).problem).toMatch(/No way across/);
  });
});

describe('building a bridge', () => {
  it('costs a good deal, and more the longer and wider it is', () => {
    const s = split();
    const { box } = planBridge(s, 40, 30, 0);
    const cost = bridgeCost(s, box);
    expect(cost.wood).toBeGreaterThan(balance.buildings.storehouse.cost.wood);
    expect(bridgeCost(s, { w: box.w + 2, h: box.h }).wood).toBeGreaterThan(cost.wood!);
    expect(bridgeCost(s, { w: box.w, h: box.h + 0.4 }).stone).toBeGreaterThan(cost.stone!);
    expect(place(s)).toBeNull();
    expect(s.resources.wood).toBe(900 - cost.wood!);
    s.resources.wood = 10;
    expect(place(s, 40, 60)).toBe('Not enough materials');
  });

  it('opens a way over only once the builders have finished it', () => {
    const s = split();
    expect(place(s)).toBeNull();
    expect(bridgeOf(s).done).toBe(false);
    expect(s.map.pads).toHaveLength(0);
    expect(findPath(s, [30, 30], [50, 30])).toBeNull();
    markBuilt(s, bridgeOf(s));
    expect(crossingsOf(s.map).map((c) => c.kind)).toEqual(['bridge']);
    expect(findPath(s, [30, 30], [50, 30])).not.toBeNull();
  });

  it('is found room for by the build menu only where there is a river', () => {
    expect(hasSpot(split(), 'bridge')).toBe(true);
    expect(hasSpot(split(1.5, 'creek'), 'bridge')).toBe(false);
  });

  it('gives everything back when the site is called off', () => {
    const s = split();
    place(s);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: bridgeOf(s).id })).toBeNull();
    expect(s.resources.wood).toBe(900);
    expect(bridgeOf(s)).toBeUndefined();
  });

  it('is not turned or moved like a house', () => {
    const s = split();
    const b = finishedBridge(s, 40, 30);
    expect(rotateBuilding(s, b.id, 1)).toMatch(/bridge/);
    expect(moveProblem(s, b.id, { x: 40, y: 60, rot: 0 })).toMatch(/bridge/);
  });
});

describe('changing a bridge that stands', () => {
  it('makes it longer or wider for the price of what is added, and gives back what is taken off', () => {
    const s = split();
    place(s);
    const b = bridgeOf(s);
    markBuilt(s, b);
    const before = { w: b.w, h: b.h, wood: s.resources.wood };
    expect(resizeBridge(s, b.id, { longer: 1, wider: 1 })).toBeNull();
    expect(bridgeOf(s).w).toBeCloseTo(before.w + balance.bridge.length.step);
    expect(bridgeOf(s).h).toBeCloseTo(before.h + balance.bridge.width.step);
    expect(s.resources.wood).toBeLessThan(before.wood);
    expect(crossingsOf(s.map)[0].length).toBeGreaterThan(before.w - 1.6);
    expect(resizeBridge(s, b.id, { longer: -1, wider: -1 })).toBeNull();
    expect(s.resources.wood).toBe(before.wood);
  });

  it('never makes it too short for the river, too narrow or dearer than the village can pay', () => {
    const s = split();
    const b = finishedBridge(s, 40, 30, { width: balance.bridge.width.min });
    expect(resizeBridge(s, b.id, { longer: -1 })).toMatch(/dry land/);
    expect(resizeBridge(s, b.id, { wider: -1 })).toMatch(/narrow/);
    s.resources.wood = 0;
    expect(resizeBridge(s, b.id, { wider: 1 })).toBe('Not enough materials');
    expect(bridgeOf(s).h).toBe(balance.bridge.width.min);
  });

  it('gives nothing back for a bridge nobody paid for', () => {
    const s = split();
    s.villagers = [];
    const b = finishedBridge(s, 40, 30, { longer: 1 });
    expect(resizeBridge(s, b.id, { longer: -1 })).toBeNull();
    expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toBeNull();
    expect(s.resources.wood).toBe(900);
  });

  it('is taken down for its materials, unless something needs it', () => {
    const s = split();
    s.villagers = [];
    place(s);
    const b = bridgeOf(s);
    markBuilt(s, b);
    const hut = addBuilding(s, 'gatherersHut', { x: 60, y: 40, rot: 0 }, { done: true });
    expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toMatch(/depends on this bridge/);
    s.buildings = s.buildings.filter((o) => o !== hut);
    drawPath(s, [[34, 30], [46, 30]]);
    expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toMatch(/path/);
    s.map.paths = [];
    expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toBeNull();
    expect(s.resources.wood).toBe(900);
    expect(crossingsOf(s.map)).toEqual([]);
  });
});

describe('taking a bridge down with people about', () => {
  /** A village with one grown-up, at home at the barn's side, and a finished bridge. */
  const walkerWorld = () => {
    const s = split();
    const b = finishedBridge(s, 40, 30);
    const v = s.villagers[0];
    s.villagers = [v];
    v.job = 'idle';
    s.dayClock = 0.3;
    return { s, b, v };
  };
  const walk = (from: number, to: number) => ({ type: 'go' as const, x: to, y: 30, fromX: from, fromY: 30, walked: 0, previousJob: 'idle' as const });

  it('is refused while someone is on it, across the river or on the way there', () => {
    // Standing across the water, setting out for there, and coming back over the deck.
    for (const [from, to] of [[50, 48], [30, 48], [39.5, 30]]) {
      const { s, b, v } = walkerWorld();
      const task = walk(from, to);
      v.task = { ...task, walked: -s.dayClock * walkPerDay(s, task) };
      expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toMatch(/someone/i);
      expect(s.map.bridges).toHaveLength(1);
    }
  });

  it('goes ahead when everyone is on the village side', () => {
    const { s, b, v } = walkerWorld();
    v.task = walk(30, 28);
    expect(applyCommand(s, { type: 'removeBridge', buildingId: b.id })).toBeNull();
  });
});

describe('paths and rivers', () => {
  it('may not cross a river without a finished bridge', () => {
    const s = split();
    expect(drawPath(s, [[34, 30], [46, 30]])).toMatch(/bridge/);
    place(s);
    expect(drawPath(s, [[34, 30], [46, 30]])).toMatch(/bridge/);
    markBuilt(s, bridgeOf(s));
    expect(drawPath(s, [[34, 30], [46, 30]])).toBeNull();
    expect(drawPath(s, [[34, 50], [46, 50]])).toMatch(/bridge/);
    // Out in the river, off the deck, or stopping on it.
    expect(drawPath(s, [[34, 30], [40, 30]])).toMatch(/dry land/);
    expect(crossingsOf(s.map)).toHaveLength(1);
  });

  it('may still cross a creek by itself, on stepping stones', () => {
    const s = split(1.5, 'creek');
    expect(drawPath(s, [[34, 30], [46, 30]])).toBeNull();
    expect(crossingsOf(s.map).map((c) => c.kind)).toEqual(['ford']);
  });
});

describe('saves', () => {
  it('keep a bridge', () => {
    const s = split();
    finishedBridge(s, 40, 30);
    expect(crossingsOf(deserialize(serialize(s)).map)).toEqual(crossingsOf(s.map));
  });

  it('from before bridges were built get one, free, wherever a path crossed a river', () => {
    const s = split();
    s.map.paths = [
      { id: 1, points: [[34, 30], [46, 30]], width: 1 },
      { id: 2, points: [[34, 60], [46, 60]], width: 1, built: 0 },
    ];
    const old = JSON.parse(serialize(s));
    old.version = 16;
    const loaded = deserialize(JSON.stringify(old));
    const bridges = loaded.buildings.filter((b) => b.kind === 'bridge');
    expect(bridges.map((b) => [Math.round(b.x), Math.round(b.y), b.done])).toEqual([[40, 30, true], [40, 60, true]]);
    expect(crossingsOf(loaded.map)).toHaveLength(2);
    expect(findPath(loaded, [30, 30], [50, 30])).not.toBeNull();
    expect(new Set(loaded.buildings.map((b) => b.id)).size).toBe(loaded.buildings.length);
  });
});

it('a village can afford one early on', () => {
  const s = split(7);
  Object.assign(s.resources, { wood: balance.storage.base, stone: balance.storage.base });
  expect(canAfford(s, bridgeCost(s, planBridge(s, 40, 30, 0).box))).toBe(true);
});

describe('the size chosen for a bridge', () => {
  it('goes by whole steps, no narrower, wider, shorter or longer than a bridge can be', () => {
    const usual = steppedSize({}, {});
    expect(usual).toEqual({ width: 1.4, longer: 0 });
    expect(steppedSize({}, { wider: 1, longer: 2 })).toEqual({ width: 1.8, longer: 1 });
    expect(steppedSize({}, { wider: -5, longer: -1 })).toEqual({ width: 1, longer: 0 });
    expect(steppedSize({}, { wider: 9, longer: 99 })).toEqual({ width: 2.2, longer: 3 });
  });
});
