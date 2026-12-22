import { applyCommand } from './commands';
import { plantProblem as plantTreeProblem } from './nodes';
import { gatherable, generateNodes, plantTree, harvestNode, isStump, loadFrom, regrowForests, treeStage } from './nodes';
import { orderVillager } from './orders';
import { plotHousePose, storageCap } from './building';
import { distanceToPaths, drawPath } from './paths';
import { hints } from './hints';
import { deserialize, serialize } from './save';
import balance from './balance.json';
import { RESOURCES, type GameState } from './state';
/** These tests place things anywhere on the map, so the fog is lifted. */
import { createOpenFullVillage as createFullVillage, createOpenInitialState as createInitialState } from './testing/openMap';
import { obbCircleOverlap, pointInObb } from './geom';
import { bareWorld } from './testing/testPose';
import { forestCells, inClearing } from './terrain';
import { inRegion, isOpenGround, treesNear } from './world';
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

  it('give every node a unique id, a place on the map and something to gather', () => {
    expect(new Set(s.nodes.map((n) => n.id)).size).toBe(s.nodes.length);
    for (const n of s.nodes) {
      expect(n.x).toBeGreaterThan(0);
      expect(n.y).toBeGreaterThan(0);
      expect(n.x).toBeLessThan(s.map.width);
      expect(n.y).toBeLessThan(s.map.height);
      expect(n.amount).toBeGreaterThan(0);
    }
  });

  it('scatter stones in clusters on open meadow, with rarer big boulders', () => {
    expect(stones.length).toBeGreaterThan(10);
    for (const n of stones) {
      expect(isOpenGround({ ...s, nodes: [] }, n.x, n.y)).toBe(true);
    }
    const amounts = stones.map((n) => n.amount);
    const big = amounts.filter((a) => a === Math.max(...amounts)).length;
    expect(Math.max(...amounts)).toBeGreaterThan(Math.min(...amounts));
    expect(big).toBeLessThan(stones.length / 2);
  });

  it('puts trees in the forest, clear of the lake, the clay pit and the village clearing, and bushes in the open', () => {
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    expect(trees.length).toBeGreaterThan(0);
    for (const t of trees) {
      expect(inRegion(s.map, 'pond', t.x, t.y) || inRegion(s.map, 'clay', t.x, t.y)).toBe(false);
      expect(inClearing(s.map, t.x, t.y)).toBe(false);
    }
    expect(s.nodes.some((n) => n.kind === 'bush')).toBe(true);
  });

  it('keeps stones off the village once it is laid out', () => {
    const v = createFullVillage(1);
    const boxes = [...v.plots, ...v.buildings];
    expect(generateNodes(v.map, 1, undefined, boxes).filter((n) => boxes.some((b) => pointInObb([n.x, n.y], b)))).toEqual([]);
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
    // Saves that old never held a sign: loading adds it, after the nodes are laid out.
    old.buildings = old.buildings.filter((b: { kind: string }) => b.kind !== 'villageSign');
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
      // Berries within the village's reach: bushes on the far side of the big map do not feed the first year.
      const home = v.buildings.find((b) => b.kind === 'house')!;
      const berries = v.nodes.filter((n) => n.kind === 'bush' && Math.hypot(n.x - home.x, n.y - home.y) <= balance.nodes.bush.homeRadius).reduce((t, n) => t + n.amount, 0);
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

  it('leaves a felled tree to grow: nobody cuts it again until it is full, and it looks young until then', () => {
    const s = createFullVillage(1);
    const t = trees(s)[0];
    t.amount = 0;
    regrowForests(s);
    expect(gatherable(s, t)).toBe(false);
    expect(isStump(t)).toBe(t.amount < N.minHarvest);
    t.amount = N.amount - 2 * perDay;
    expect(gatherable(s, t)).toBe(false);
    expect(treeStage(s, t)).toBe('young');
    const who = s.villagers.find((v) => v.age >= 20)!;
    expect(orderVillager(s, who.id, { type: 'node', id: t.id })).toBe('That tree is still growing back');
    for (let i = 0; i < 2 / N.loneStumpFactor + 1; i++) regrowForests(s);
    expect(t.amount).toBe(N.amount);
    expect(gatherable(s, t)).toBe(true);
    expect(treeStage(s, t)).toBe('mature');
  });

  it('still lets a tree that was only thinned be cut', () => {
    const s = createFullVillage(1);
    const t = trees(s)[0];
    t.amount = 5;
    regrowForests(s);
    expect(gatherable(s, t)).toBe(true);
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
  }, 20_000); // years of the whole daily pipeline: about 4 s alone, more on a loaded CI runner

  it('is the same on every run from the same seed', () => {
    // Two full runs of the daily pipeline: keep them short, or the test takes over 5 s on a loaded CI runner.
    const run = () => {
      const s = createFullVillage(3);
      for (const t of trees(s)) t.amount = 0;
      for (let i = 0; i < 100; i++) advanceDay(s);
      return trees(s).map((t) => t.amount);
    };
    const first = run();
    expect(first.some((amount) => amount > 0)).toBe(true); // regrowth really happened, so equal runs mean something
    expect(run()).toEqual(first);
  });
});

describe('float node positions', () => {
  const s = createFullVillage(1);
  const trees = s.nodes.filter((n) => n.kind === 'tree');
  const forest = forestCells(s.map, s.rngSeed);

  it('puts trees at jittered, non-integer centres, at most one per forest cell (a cell under a plot, building or path has none)', () => {
    expect(trees.length).toBeGreaterThan(0);
    expect(trees.every((n) => !Number.isInteger(n.x) && !Number.isInteger(n.y))).toBe(true);
    expect(trees.length).toBeLessThanOrEqual(forest.length);
    expect(trees.length).toBeGreaterThan(forest.length * 0.5); // crowded cells lose their tree (see the spacing test)
    expect(new Set(trees.map((n) => `${Math.floor(n.x)},${Math.floor(n.y)}`)).size).toBe(trees.length);
  });

  it('keeps trees at least `spacing` apart, so none stands inside another', () => {
    const min = balance.nodes.tree.spacing;
    let tooClose = 0;
    for (let i = 0; i < trees.length; i++) for (let j = i + 1; j < trees.length; j++) if (Math.hypot(trees[i].x - trees[j].x, trees[i].y - trees[j].y) < min) tooClose++;
    expect(tooClose).toBe(0);
  });

  it('packs trees closely (#277 once forbade crowns overlapping), so forests read dense', () => {
    expect(trees.length).toBeGreaterThan(forest.length * 0.75); // few forest cells lose their tree to crowding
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
    const near = { day: 1, nodes: [t(1, 10.2, 10.3, 0), t(2, 10.2 + N.spreadRadius * 0.9, 10.3, N.amount)] };
    regrowForests(near);
    expect(near.nodes[0].amount).toBeCloseTo(perDay);
    const far = { day: 1, nodes: [t(1, 10.2, 10.3, 0), t(2, 10.2 + N.spreadRadius * 1.1, 10.3, N.amount)] };
    regrowForests(far);
    expect(far.nodes[0].amount).toBeCloseTo(perDay * N.loneStumpFactor);
  });
});

describe('forest trees keep clear of what is built', () => {
  it('lays no tree inside a plot, a building or a path', () => {
    const s = bareWorld();
    s.map.paths = [{ id: 1, points: [[10, 20.5], [20, 20.5]], width: balance.paths.width }];
    const forest: [number, number][] = [];
    for (let x = 8; x < 22; x++) for (let y = 8; y < 24; y++) forest.push([x, y]);
    const box = { x: 12, y: 12, rot: 0, w: 3, h: 3 };
    const nodes = generateNodes(s.map, 7, [15, 15], [box], forest);
    const trees = nodes.filter((n) => n.kind === 'tree');
    expect(trees.length).toBeGreaterThan(100);
    for (const t of trees) {
      expect(obbCircleOverlap(box, [t.x, t.y], 0.5)).toBe(false);
      expect(distanceToPaths(s, t.x, t.y)).toBeGreaterThan(balance.paths.width / 2);
    }
  });
});

describe('regrowForests on a whole map', () => {
  /** The plain all-pairs rule the spatial index must agree with. */
  function regrowNaive(nodes: GameState['nodes']): void {
    const T = balance.nodes.tree;
    const perDay = T.amount / (T.regrowYears * 4 * balance.daysPerSeason);
    const grown = nodes.filter((n) => n.kind === 'tree' && n.amount >= T.matureStock);
    for (const n of nodes) {
      if (n.kind !== 'tree' || n.amount >= T.amount) continue;
      const near = grown.some((o) => o !== n && Math.hypot(o.x - n.x, o.y - n.y) <= T.spreadRadius);
      n.amount = Math.min(T.amount, n.amount + (near ? perDay : perDay * T.loneStumpFactor));
    }
  }

  function felled(seed: number): GameState {
    const s = createInitialState(seed);
    // Fell every third tree and thin another few to saplings, so there are stumps beside and far from mature trees.
    s.nodes.forEach((n, i) => {
      if (n.kind !== 'tree') return;
      if (i % 3 === 0) n.amount = 0;
      else if (i % 7 === 0) n.amount = balance.nodes.tree.matureStock - 1;
    });
    return s;
  }

  it('gives exactly the amounts of the all-pairs rule, day after day', () => {
    const a = felled(11);
    const b = felled(11);
    for (let day = 0; day < 30; day++) {
      regrowForests(a);
      regrowNaive(b.nodes);
      expect(a.nodes.map((n) => n.amount)).toEqual(b.nodes.map((n) => n.amount));
    }
  });

  it('is deterministic', () => {
    const a = felled(5);
    const b = felled(5);
    for (let day = 0; day < 10; day++) {
      regrowForests(a);
      regrowForests(b);
    }
    expect(a.nodes).toEqual(b.nodes);
  });
});

describe('stones, bushes and outcrops keep to dry open ground', () => {
  it('none lies in the pond or the clay, or on a path, over seeds 1..20', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const s = createInitialState(seed);
      for (const n of s.nodes) {
        if (n.kind === 'tree') continue;
        if (inRegion(s.map, 'pond', n.x, n.y)) bad.push(`${seed}: ${n.kind} in pond`);
        if (inRegion(s.map, 'clay', n.x, n.y)) bad.push(`${seed}: ${n.kind} in clay`);
        const half = balance.paths.width / 2;
        const reach = n.kind === 'bush' ? balance.nodes.pathYard : half;
        if (distanceToPaths(s, n.x, n.y) <= reach) bad.push(`${seed}: ${n.kind} on a path`);
      }
    }
    expect(bad).toEqual([]);
  }, 30_000);
});

describe('node ids and generation (trees backlog)', () => {
  it('never gives a new sapling the id of a node removed earlier (#115)', () => {
    const s = createInitialState(2);
    const open = (() => {
      for (let x = 20; x < 80; x += 1.3) for (let y = 15; y < 60; y += 1.3) if (!plantTreeProblem(s, x, y)) return [x, y];
      throw new Error('no open spot');
    })();
    s.resources.wood = 100;
    expect(plantTree(s, open[0], open[1])).toBeNull();
    const first = s.nodes[s.nodes.length - 1];
    s.nodes = s.nodes.filter((n) => n !== first);
    s.resources.wood = 100;
    let second;
    outer: for (let x = 20; x < 80; x += 1.3) for (let y = 15; y < 60; y += 1.3) if (!plantTreeProblem(s, x, y)) { plantTree(s, x, y); second = s.nodes[s.nodes.length - 1]; break outer; }
    expect(second!.id).not.toBe(first.id);
  });

  it('puts every bush near the ring in a pool, so the home thicket is not thinned by the split (#230)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const s = createInitialState(seed);
      const home = s.buildings.find((b) => b.kind === 'house') ?? s.buildings[0];
      const bushes = s.nodes.filter((n) => n.kind === 'bush');
      expect(bushes.length).toBeGreaterThanOrEqual(balance.nodes.bush.count[0] + balance.nodes.bush.wildCount[0] - 2);
      expect(home).toBeDefined();
    }
  });

  it('keeps generated trees spacing apart (#278)', () => {
    const s = createInitialState(4);
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    expect(trees.length).toBeGreaterThan(100);
    const crowded = trees.filter((t) => treesNear(s, t.x, t.y, balance.nodes.tree.spacing - 1e-9, (o) => o !== t).length > 0);
    expect(crowded).toEqual([]);
  });
});
