import { applyCommand } from './commands';
import { gatherable, generateNodes, harvestNode, isStump, loadFrom, regrowForests, rockAt } from './nodes';
import { plotHousePose, storageCap } from './building';
import { drawPath } from './paths';
import { hints } from './hints';
import { deserialize, serialize } from './save';
import balance from './balance.json';
import { createFullVillage, createInitialState, RESOURCES, type GameState } from './state';
import { tileAt } from './map';
import { unlockAll } from './unlocks';
import { GOODS } from './market';
import { advanceDay } from './tick';

describe('gatherable nodes', () => {
  const s = createFullVillage(1);
  const stones = s.nodes.filter((n) => n.kind === 'stone');

  it('are laid out the same for the same seed and differently for another', () => {
    expect(createFullVillage(1).nodes).toEqual(s.nodes);
    expect(createFullVillage(2).nodes).not.toEqual(s.nodes);
  });

  it('give every node a unique id, a tile on the map and something to gather', () => {
    expect(new Set(s.nodes.map((n) => n.id)).size).toBe(s.nodes.length);
    for (const n of s.nodes) {
      expect(tileAt(s.map, Math.floor(n.x), Math.floor(n.y))).toBeDefined();
      expect(n.amount).toBeGreaterThan(0);
    }
  });

  it('scatter stones in clusters on open meadow, with rarer big boulders', () => {
    expect(stones.length).toBeGreaterThan(10);
    for (const n of stones) {
      const t = tileAt(s.map, Math.floor(n.x), Math.floor(n.y))!;
      expect(t.terrain).toBe('meadow');
      expect(t.street || t.plotId !== undefined || t.buildingId !== undefined).toBeFalsy();
    }
    const amounts = stones.map((n) => n.amount);
    const big = amounts.filter((a) => a === Math.max(...amounts)).length;
    expect(Math.max(...amounts)).toBeGreaterThan(Math.min(...amounts));
    expect(big).toBeLessThan(stones.length / 2);
  });

  it('puts trees on forest tiles and bushes in the open', () => {
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    expect(trees.length).toBeGreaterThan(0);
    for (const t of trees) expect(tileAt(s.map, Math.floor(t.x), Math.floor(t.y))!.terrain).toBe('forest');
    expect(s.nodes.some((n) => n.kind === 'bush')).toBe(true);
  });

  it('keeps stones off the village once it is laid out', () => {
    const map = createFullVillage(1).map;
    expect(generateNodes(map, 1).filter((n) => tileAt(map, Math.floor(n.x), Math.floor(n.y))!.buildingId !== undefined)).toEqual([]);
  });
});

describe('harvesting', () => {
  it('moves stone from the node into the stores and shrinks it', () => {
    const s = createFullVillage(1);
    const node = s.nodes.find((n) => n.kind === 'stone')!;
    const before = node.amount;
    const stoneBefore = s.resources.stone;
    expect(harvestNode(s, node.id, 5)).toBe(5);
    expect(node.amount).toBe(before - 5);
    expect(s.resources.stone).toBe(stoneBefore + 5);
  });

  it('removes a stone for good once it is used up, and gives only what was left', () => {
    const s = createFullVillage(1);
    const node = s.nodes.find((n) => n.kind === 'stone')!;
    const all = node.amount;
    expect(harvestNode(s, node.id, all + 100)).toBe(all);
    expect(s.nodes.find((n) => n.id === node.id)).toBeUndefined();
    expect(harvestNode(s, node.id, 5)).toBe(0);
  });

  it('leaves a tree as an empty stump', () => {
    const s = createFullVillage(1);
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    const wood = s.resources.wood;
    const full = tree.amount;
    harvestNode(s, tree.id, full);
    expect(s.nodes.find((n) => n.id === tree.id)?.amount).toBe(0);
    expect(s.resources.wood).toBe(wood + full);
    expect(harvestNode(s, tree.id, 3)).toBe(0);
  });

  it('gives nothing for an unknown node or a non-positive request', () => {
    const s = createFullVillage(1);
    expect(harvestNode(s, 99999, 3)).toBe(0);
    expect(harvestNode(s, s.nodes[0].id, 0)).toBe(0);
    expect(harvestNode(s, s.nodes[0].id, -2)).toBe(0);
  });

  it('frees the ground of a used-up stone for a path', () => {
    const s = createFullVillage(1);
    unlockAll(s);
    const node = s.nodes.find((n) => n.kind === 'stone')!;
    // A path through the stone is refused until the stone is used up.
    const through: [number, number][] = [[node.x - 1.5, node.y], [node.x + 1.5, node.y]];
    s.nodes = s.nodes.filter((n) => n === node);
    s.map.paths = [];
    expect(drawPath(s, through)).toMatch(/stone|rock/);
    harvestNode(s, node.id, node.amount);
    expect(drawPath(s, through)).toBeNull();
  });
});

describe('stone as a resource', () => {
  it('is stored, traded and needed for houses', () => {
    expect(RESOURCES).toContain('stone');
    expect(GOODS).toContain('stone');
    const s = createFullVillage(1);
    expect(s.resources.stone).toBeGreaterThan(0);
  });

  it('a house will not go up without stone', () => {
    const s = createFullVillage(1);
    Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000, stone: 0 });
    expect(applyCommand(s, { type: 'markPlot', x: 26.5, y: 12.5 })).toBeNull();
    const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot })).toBe('Not enough materials');
  });
});

describe('saves', () => {
  it('round-trips harvested nodes', () => {
    const s = createFullVillage(4);
    harvestNode(s, s.nodes.find((n) => n.kind === 'stone')!.id, 3);
    expect(deserialize(serialize(s))).toEqual(s);
  });

  it('an old save gets the same nodes its seed would generate and no stone', () => {
    const fresh = createFullVillage(6);
    const old = JSON.parse(JSON.stringify(fresh));
    delete old.nodes;
    delete old.resources.stone;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 2, state: old }));
    expect(loaded.nodes).toEqual(fresh.nodes);
    expect(loaded.resources.stone).toBe(0);
  });
});

describe('season summary', () => {
  it('reports the stone in store', () => {
    const s = createFullVillage(1);
    s.day = 29;
    advanceDay(s);
    expect(s.summary?.stone).toBe(s.resources.stone);
  });
});

describe('review fixes', () => {
  it('an old save with a season summary open gets a stone figure in it', () => {
    const fresh = createFullVillage(6);
    const old = JSON.parse(JSON.stringify(fresh));
    old.summary = { year: 1, season: 'spring', food: 1, wood: 1, people: 1, peopleChange: 0, next: '', story: '' };
    delete old.nodes;
    delete old.resources.stone;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 2, state: old }));
    expect(loaded.summary?.stone).toBe(0);
  });

  it('leaves what the stores cannot hold on the node instead of losing it', () => {
    const s = createFullVillage(1);
    const node = s.nodes.find((n) => n.kind === 'stone')!;
    const room = 4;
    s.resources.stone = storageCap(s) - room;
    const before = node.amount;
    expect(harvestNode(s, node.id, 10)).toBe(room);
    expect(node.amount).toBe(before - room);
    expect(harvestNode(s, node.id, 10)).toBe(0);
    expect(node.amount).toBe(before - room);
  });

  it('the first hint tells that houses need stone', () => {
    expect(hints(createFullVillage()).some((h) => h.includes('stone'))).toBe(true);
  });
});

describe('random scatter of stones and bushes', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
  const villages = seeds.map((seed) => createInitialState(seed));
  const countOf = (st: GameState, kind: string) => st.nodes.filter((n) => n.kind === kind).length;

  it('gives some maps many more stones and bushes than others', () => {
    const stones = villages.map((v) => countOf(v, 'stone'));
    const bushes = villages.map((v) => countOf(v, 'bush'));
    expect(Math.max(...stones)).toBeGreaterThan(Math.min(...stones) * 1.5);
    expect(Math.max(...bushes)).toBeGreaterThan(Math.min(...bushes) * 1.3);
  });

  it('always leaves berries enough for the lean first year, but not a glut', () => {
    const need = 2.5 * 3 * balance.daysPerSeason;
    for (const v of villages) {
      const berries = v.nodes.filter((n) => n.kind === 'bush').reduce((t, n) => t + n.amount, 0);
      expect(berries).toBeGreaterThanOrEqual(need);
      expect(berries).toBeLessThan(need * 1.8);
    }
  });

  it('always grows a berry thicket close to home, so the lean first year is not down to luck', () => {
    for (const v of villages) {
      const home = v.buildings.find((b) => b.kind === 'house')!;
      const near = v.nodes.filter((n) => n.kind === 'bush' && Math.hypot(n.x - home.x, n.y - home.y) <= 6);
      expect(near.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps stones and bushes in clumps, never one alone', () => {
    for (const v of villages)
      for (const kind of ['stone', 'bush']) {
        const list = v.nodes.filter((n) => n.kind === kind);
        for (const n of list) expect(list.some((o) => o !== n && Math.hypot(o.x - n.x, o.y - n.y) <= 3)).toBe(true);
      }
  });
});

describe('forest regrowth', () => {
  const N = balance.nodes.tree;
  const perDay = N.amount / (N.regrowYears * 4 * balance.daysPerSeason);
  const trees = (s: GameState) => s.nodes.filter((n) => n.kind === 'tree');

  it('thinned trees grow back a little each day, up to full stock', () => {
    const s = createFullVillage(1);
    const t = trees(s)[0];
    t.amount = 10;
    regrowForests(s);
    expect(t.amount).toBeCloseTo(10 + perDay);
    t.amount = N.amount - perDay / 2;
    regrowForests(s);
    expect(t.amount).toBe(N.amount);
  });

  it('regrows a tree at the full rate beside grown forest and at the slow rate on its own', () => {
    const s = createFullVillage(1);
    const [cut, ...rest] = trees(s);
    for (const t of rest) t.amount = N.amount;
    cut.amount = 0;
    expect(rest.some((o) => Math.hypot(o.x - cut.x, o.y - cut.y) <= N.spreadRadius)).toBe(true);
    regrowForests(s);
    expect(cut.amount).toBeCloseTo(perDay);
    // Out on its own, with nothing grown near: slow.
    for (const t of rest) t.amount = 0;
    cut.amount = 0;
    regrowForests(s);
    expect(cut.amount).toBeCloseTo(perDay * N.loneStumpFactor);
  });

  it('counts any cuttable tree as forest, so a lightly cut forest still regrows at the full rate', () => {
    const s = createFullVillage(1);
    const [cut, ...rest] = trees(s);
    const next = rest.find((o) => Math.hypot(o.x - cut.x, o.y - cut.y) <= N.spreadRadius);
    expect(next).toBeDefined();
    for (const t of rest) t.amount = 0;
    next!.amount = N.amount - 0.1;
    cut.amount = 0;
    regrowForests(s);
    expect(cut.amount).toBeCloseTo(perDay);
  });

  it('lets a few scraps of tree count for nothing: only real stock makes forest that speeds a clearing up', () => {
    const s = createFullVillage(1);
    const [cut, ...rest] = trees(s);
    const next = rest.find((o) => Math.hypot(o.x - cut.x, o.y - cut.y) <= N.spreadRadius)!;
    for (const t of rest) t.amount = 0;
    cut.amount = 0;
    next.amount = N.minHarvest; // one cuttable survivor
    regrowForests(s);
    expect(cut.amount).toBeCloseTo(perDay * N.loneStumpFactor);
    next.amount = N.matureStock;
    cut.amount = 0;
    regrowForests(s);
    expect(cut.amount).toBeCloseTo(perDay);
  });

  it('takes the whole remnant when a cut would leave less than one load', () => {
    expect(loadFrom({ id: 1, kind: 'tree', x: 0, y: 0, amount: 1.4 }, 0.9)).toBeCloseTo(1.4);
    expect(loadFrom({ id: 1, kind: 'tree', x: 0, y: 0, amount: 5 }, 4)).toBeCloseTo(4);
    expect(loadFrom({ id: 1, kind: 'tree', x: 0, y: 0, amount: 2 }, 4)).toBe(2);
    expect(loadFrom({ id: 1, kind: 'stone', x: 0, y: 0, amount: 1.4 }, 0.9)).toBeCloseTo(0.9);
  });

  it('never strands a sliver when woodcutters or orders cut a tree', () => {
    const s = createFullVillage(1);
    const t = trees(s)[0];
    t.amount = 1.4;
    s.resources.wood = 0;
    const got = harvestNode(s, t.id, loadFrom(t, 0.9));
    expect(got).toBeCloseTo(1.4);
    expect(t.amount).toBe(0);
  });

  it('keeps a lone stump slow for the whole climb, not just the first night', () => {
    const s = createFullVillage(1);
    const stump = { ...trees(s)[0], amount: 0 };
    s.nodes = [stump];
    const days = Math.round((N.regrowYears / N.loneStumpFactor) * 4 * balance.daysPerSeason);
    for (let i = 0; i < days / 2; i++) regrowForests(s);
    expect(stump.amount).toBeCloseTo(N.amount / 2);
    expect(stump.amount).toBeLessThan(N.amount);
  });

  it('does not offer a barely regrown tree to woodcutters or orders', () => {
    const s = createFullVillage(1);
    const t = trees(s)[0];
    t.amount = 0;
    regrowForests(s);
    expect(t.amount).toBeGreaterThan(0);
    expect(gatherable(s, t)).toBe(false);
    expect(isStump(t)).toBe(true);
    t.amount = N.minHarvest;
    expect(gatherable(s, t)).toBe(true);
    expect(isStump(t)).toBe(false);
  });

  it('leaves stones, bushes and outcrops alone', () => {
    const s = createFullVillage(1);
    const others = () => s.nodes.filter((n) => n.kind !== 'tree').map((n) => n.amount);
    for (const n of s.nodes) if (n.kind === 'bush') n.amount = 1;
    const before = others();
    regrowForests(s);
    expect(others()).toEqual(before);
  });

  it('runs every day: a felled forest is back to full stock after the regrowth years plus slack', () => {
    const s = createFullVillage(1);
    for (const t of trees(s)) t.amount = 0;
    s.buildings = s.buildings.filter((b) => b.kind !== 'woodcutterHut');
    const days = Math.ceil((N.regrowYears / N.loneStumpFactor) * 4 * balance.daysPerSeason) + 10;
    for (let i = 0; i < days; i++) advanceDay(s);
    expect(trees(s).every((t) => t.amount === N.amount)).toBe(true);
  });

  it('is the same on every run from the same seed', () => {
    const run = () => {
      const s = createFullVillage(3);
      for (const t of trees(s)) t.amount = 0;
      for (let i = 0; i < 400; i++) advanceDay(s);
      return trees(s).map((t) => t.amount);
    };
    expect(run()).toEqual(run());
  });
});

describe('float node positions', () => {
  const s = createFullVillage(1);
  const trees = s.nodes.filter((n) => n.kind === 'tree');
  const forestTiles = s.map.tiles.filter((t) => t.terrain === 'forest').length;

  it('puts trees at jittered, non-integer centres, roughly one per forest unit square', () => {
    expect(trees.length).toBeGreaterThan(0);
    expect(trees.every((n) => !Number.isInteger(n.x) && !Number.isInteger(n.y))).toBe(true);
    expect(trees.length / forestTiles).toBeGreaterThan(0.85);
    expect(trees.length / forestTiles).toBeLessThan(1.15);
  });

  it('keeps every tree within 0.35 of a lattice centre', () => {
    for (const n of trees) {
      expect(Math.abs(n.x - (Math.floor(n.x) + 0.5))).toBeLessThanOrEqual(0.35 + 1e-9);
      expect(Math.abs(n.y - (Math.floor(n.y) + 0.5))).toBeLessThanOrEqual(0.35 + 1e-9);
    }
  });

  it('gives stones, bushes and outcrops float centres too', () => {
    for (const kind of ['stone', 'bush', 'outcrop'] as const) {
      const ns = s.nodes.filter((n) => n.kind === kind);
      expect(ns.length).toBeGreaterThan(0);
      expect(ns.every((n) => !Number.isInteger(n.x) && !Number.isInteger(n.y))).toBe(true);
    }
  });

  it('lays out identical nodes for the same seed', () => {
    expect(generateNodes(s.map, 5)).toEqual(generateNodes(s.map, 5));
  });

  it('regrows by distance: a stump next to a grown tree at a non-lattice offset still regrows fast', () => {
    const t = (id: number, x: number, y: number, amount: number) => ({ id, kind: 'tree' as const, x, y, amount });
    const N = balance.nodes.tree;
    const perDay = N.amount / (N.regrowYears * 4 * balance.daysPerSeason);
    const near = { nodes: [t(1, 10.2, 10.3, 0), t(2, 10.2 + N.spreadRadius * 0.9, 10.3, N.amount)] };
    regrowForests(near);
    expect(near.nodes[0].amount).toBeCloseTo(perDay);
    const far = { nodes: [t(1, 10.2, 10.3, 0), t(2, 10.2 + N.spreadRadius * 1.1, 10.3, N.amount)] };
    regrowForests(far);
    expect(far.nodes[0].amount).toBeCloseTo(perDay * N.loneStumpFactor);
  });

  it('rockAt finds a rock whose centre lies within the tile square', () => {
    const rocks = { nodes: [{ id: 1, kind: 'stone' as const, x: 4.8, y: 7.2, amount: 3 }] };
    expect(rockAt(rocks, 4, 7)?.id).toBe(1);
    expect(rockAt(rocks, 5, 7)).toBeUndefined();
  });
});
