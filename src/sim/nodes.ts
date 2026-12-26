import balance from './balance.json';
import start from './start.json';
import { calendarOf, YEAR_DAYS } from './calendar';
import { storageCap } from './building';
import type { GameMap } from './map';
import { buildingHitsCircle } from './fieldShape';
import { obbCircleOverlap, type Obb } from './geom';
import { createPerlin, fractalNoise } from './perlin';
import { createRng } from './rng';
import { distanceToPaths, nearPavedPath } from './paths';
import { isExplored } from './fog';
import { anyTreeWithin } from './nodeIndex';
import { isOpenGround, treesNear } from './world';
import { forestCells, inClearing } from './terrain';
import type { GameState, Resource } from './state';
import { treeTraits } from './treeSpecies';

export type NodeKind = 'tree' | 'stone' | 'bush' | 'outcrop' | 'sheep';

/** Something finite on the map that people gather from. */
export interface GameNode {
  id: number;
  kind: NodeKind;
  /** Its centre in world units (east). */
  x: number;
  /** Its centre in world units (south). */
  y: number;
  /** What is left to gather. */
  amount: number;
  /** The day a player planted this tree; absent on wild trees. A planted tree cannot be cut for `nodes.plant.cuttableYears`. */
  plantedOn?: number;
  /** What a sheep or stone held when it was made, so a work bar knows how much of it is left; absent on other kinds and older stones. */
  full?: number;
  /** A sheep's spot before it last wandered, so the view can glide it across the day; absent on other kinds and sheep that have not moved. */
  fromX?: number;
  fromY?: number;
  /** The way a sheep last walked, as an angle in the plane (0 is east, a quarter turn is south); absent until it has walked. */
  heading?: number;
}

const N = balance.nodes;
/** A random offset within `nodes.jitter` of the middle of a lattice cell. */
const jitter = (rng: () => number) => (rng() * 2 - 1) * N.jitter;
/** Where the founding family lived on maps from before random villages. */
const OLD_HOME: [number, number] = [start.village.layout.firstPlotX, start.village.layout.street.y - 1];

const clearOf = (obstacles: readonly Obb[], x: number, y: number, margin = N.obstacleMargin) => !obstacles.some((o) => obbCircleOverlap(o, [x, y], margin));

/** What each kind of node yields. */
export const NODE_YIELD: Record<NodeKind, Resource> = { tree: 'wood', stone: 'stone', bush: 'food', outcrop: 'stone', sheep: 'food' };

/** Whether a lattice cell's middle is open meadow: nothing built, drawn, flooded or growing there, given the nodes laid out so far. */
const openCell = (map: GameMap, nodes: readonly GameNode[], tx: number, ty: number) => isOpenGround({ map, plots: [], buildings: [], nodes }, tx + 0.5, ty + 0.5);

/** Whether the actual (jittered) point is open meadow: not in the pond or clay, on a path or among trees, given the nodes laid out so far. */
const openPoint = (map: GameMap, nodes: readonly GameNode[], x: number, y: number) => isOpenGround({ map, plots: [], buildings: [], nodes }, x, y);

/**
 * Picks `count` free lattice cells (one candidate point each, jittered) where `score` is highest, in clumps: a pick with no other
 * pick within `clumpRadius` is swapped for the next best candidate until none is left alone (or the candidates run out).
 */
function scatter(map: GameMap, free: (x: number, y: number) => boolean, count: number, rng: () => number, score: (x: number, y: number) => number, clear: (x: number, y: number) => boolean = () => true): [number, number][] {
  const ranked: { x: number; y: number; v: number }[] = [];
  // One candidate per free lattice cell, at a jittered point inside it.
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++)
      if (free(tx, ty)) {
        const x = tx + 0.5 + jitter(rng);
        const y = ty + 0.5 + jitter(rng);
        if (clear(x, y)) ranked.push({ x, y, v: score(x, y) });
      }
  ranked.sort((a, b) => b.v - a.v || a.y - b.y || a.x - b.x);
  let picks = ranked.slice(0, count);
  let next = count;
  const alone = (p: { x: number; y: number }) => !picks.some((o) => o !== p && Math.hypot(o.x - p.x, o.y - p.y) <= N.clumpRadius);
  for (let round = 0; round < 50; round++) {
    const lonely = picks.filter(alone);
    if (!lonely.length) break;
    picks = picks.filter((p) => !lonely.includes(p));
    while (picks.length < count && next < ranked.length) picks.push(ranked[next++]);
    if (next >= ranked.length) {
      picks = picks.filter(alone).length ? picks.filter((p) => !alone(p)) : picks;
      break;
    }
  }
  return picks.map((p) => [p.x, p.y]);
}

/** Lays out the map's trees, stones and bushes from the seed alone, with a berry thicket near `home`. */
export function generateNodes(
  map: GameMap,
  seed: number,
  home: [number, number] = OLD_HOME,
  obstacles: readonly Obb[] = [],
  /** The lattice cells that carry trees; by default from the map's seed (`forestCells`). A save from before regions has its own. */
  forest: readonly [number, number][] = forestCells(map, seed),
): GameNode[] {
  const rng = createRng(seed ^ 0x5a17);
  const nodes: GameNode[] = [];
  const taken = new Set<number>();
  let nextId = 1;
  const add = (kind: NodeKind, x: number, y: number, amount: number) => {
    // A stone's size is not told by what is left of it once it is worked, so it remembers it.
    nodes.push(kind === 'stone' ? { id: nextId++, kind, x, y, amount, full: amount } : { id: nextId++, kind, x, y, amount });
    taken.add(Math.floor(y) * map.width + Math.floor(x));
  };
  // A hash grid of the trees placed so far, cell size = spacing, so the spacing check looks at 9 cells instead of every node.
  const treeCells = new Map<string, { x: number; y: number }[]>();
  const treeCell = (v: number) => Math.floor(v / N.tree.spacing);
  const tooCloseToTree = (x: number, y: number) => {
    const cx = treeCell(x);
    const cy = treeCell(y);
    for (let j = cy - 1; j <= cy + 1; j++)
      for (let i = cx - 1; i <= cx + 1; i++) if (treeCells.get(`${i},${j}`)?.some((o) => Math.hypot(o.x - x, o.y - y) < N.tree.spacing)) return true;
    return false;
  };
  // Whether each lattice cell is open meadow, worked out once: only trees close the ground there, and every tree is laid out before
  // the first question, so the answer cannot change while the stones and bushes are scattered (0: not yet asked, 1: open, 2: closed).
  const open = new Uint8Array(map.width * map.height);
  const free = (tx: number, ty: number) => {
    const i = ty * map.width + tx;
    if (taken.has(i)) return false;
    if (!open[i]) open[i] = openCell(map, nodes, tx, ty) ? 1 : 2;
    return open[i] === 1;
  };

  // Trees: one jittered sample per forest cell, so the stock per forest unit square is steady.
  // A tree that would stand in a plot, a building or a path is left out (the jitter is still drawn, so the rest do not move).
  const pathHalf = balance.paths.width / 2 + balance.paths.nodeRadius;
  for (const [tx, ty] of forest) {
    const x = tx + 0.5 + jitter(rng);
    const y = ty + 0.5 + jitter(rng);
    // Trees keep `spacing` apart so none stands inside another's crown.
    if (!tooCloseToTree(x, y) && clearOf(obstacles, x, y) && distanceToPaths({ map }, x, y) > pathHalf) {
      add('tree', x, y, treeTraits(map, { x, y }).amount);
      const key = `${treeCell(x)},${treeCell(y)}`;
      const cell = treeCells.get(key);
      if (cell) cell.push({ x, y });
      else treeCells.set(key, [{ x, y }]);
    }
  }

  // Stones and bushes gather where a Perlin field of their own peaks, so each map has its own stony patches and thickets.
  const randCount = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));
  const stoneCount = randCount(N.stone.count);
  const rockNoise = createPerlin(seed ^ 0x570e);
  // The village clearing is cleared ground: no loose stones in the way of plots and streets.
  const stoneSpots = scatter(map, (x, y) => free(x, y) && !inClearing(map, x, y), stoneCount, rng, (x, y) => fractalNoise(rockNoise, x * N.stone.scale, y * N.stone.scale, 3) + (rng() - 0.5) * N.stone.jitter, (x, y) => clearOf(obstacles, x, y) && openPoint(map, nodes, x, y));
  for (const [x, y] of stoneSpots) add('stone', x, y, rng() < N.stone.boulderChance ? N.stone.boulder : N.stone.small);

  // Berry bushes grow in thickets, mostly where the meadow meets the forest.
  const nearForest = (x: number, y: number) => anyTreeWithin(nodes, x, y, N.bush.forestReach);
  // A thicket of `bush.count` bushes always grows within `homeRadius` of home, so the lean first year does not come down to luck
  // however big the map is; `bush.wildCount` more are scattered over the rest of it.
  const thicket = createPerlin(seed ^ 0xb005);
  const bushCandidate = (x: number, y: number) => clearOf(obstacles, x, y) && openPoint(map, nodes, x, y) && distanceToPaths({ map }, x, y) > N.pathYard;
  // A cell may hold a home or a wild bush if any point of it can, so the cell filters are loose by half a cell's diagonal and the
  // jittered point decides; a point near the ring then always lands in one pool or the other.
  const CELL_SLACK = Math.SQRT1_2;
  const nearHome = (x: number, y: number, slack = 0) => Math.hypot(x - home[0], y - home[1]) <= N.bush.homeRadius + slack;
  const bushScore = (x: number, y: number) =>
    fractalNoise(thicket, x * N.bush.scale, y * N.bush.scale, 3) + (nearForest(x, y) ? N.bush.edgeBonus : 0) + (rng() - 0.5) * N.bush.jitter;
  const homeCount = randCount(N.bush.count);
  const homeSpots = scatter(
    map,
    (x, y) => free(x, y) && nearHome(x + 0.5, y + 0.5, CELL_SLACK),
    homeCount,
    rng,
    (x, y) => bushScore(x, y) + N.bush.homeBonus * Math.max(0, 1 - Math.hypot(x - home[0], y - home[1]) / N.bush.homeReach),
    (x, y) => nearHome(x, y) && bushCandidate(x, y),
  );
  for (const [x, y] of homeSpots) add('bush', x, y, N.bush.amount);
  const wildSpots = scatter(map, (x, y) => free(x, y) && !nearHome(x + 0.5, y + 0.5, -CELL_SLACK), randCount(N.bush.wildCount), rng, bushScore, (x, y) => !nearHome(x, y) && bushCandidate(x, y));
  for (const [x, y] of wildSpots) add('bush', x, y, N.bush.amount);
  addOutcrops(map, seed, nodes, obstacles);
  addSheep(map, seed, nodes, obstacles, home);
  return nodes;
}

/** Adds the map's large rock outcrops (for quarries) to `nodes`, from the seed alone; ids continue after the existing ones. */
export function addOutcrops(map: GameMap, seed: number, nodes: GameNode[], obstacles: readonly Obb[] = []): void {
  const rng = createRng(seed ^ 0x0c47);
  let nextId = nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
  const taken = new Set(nodes.map((n) => Math.floor(n.y) * map.width + Math.floor(n.x)));
  for (let placed = 0, tries = 0; placed < N.outcrop.count && tries < 500; tries++) {
    const x = Math.floor(rng() * map.width);
    const y = Math.floor(rng() * map.height);
    if (taken.has(y * map.width + x) || !openCell(map, nodes, x, y)) continue;
    const ox = x + 0.5 + jitter(rng);
    const oy = y + 0.5 + jitter(rng);
    if (inClearing(map, ox, oy) || !clearOf(obstacles, ox, oy, balance.placement.nodeRadius.outcrop + 0.1) || !openPoint(map, nodes, ox, oy)) continue;
    nodes.push({ id: nextId++, kind: 'outcrop', x: ox, y: oy, amount: N.outcrop.amount });
    taken.add(y * map.width + x);
    placed++;
  }
}

/**
 * Places one flock on open meadow, from the seed alone, a walk from the village; ids continue after the existing ones. Sheep wander together (`flock.ts`)
 * (placeholder livestock) and each holds `nodes.sheep.amount` food, a whole number from its range.
 */
export function addSheep(map: GameMap, seed: number, nodes: GameNode[], obstacles: readonly Obb[] = [], village?: [number, number]): void {
  const rng = createRng(seed ^ 0x5ee9);
  const [lo, hi] = N.sheep.amount;
  const count = N.sheep.count[0] + Math.floor(rng() * (N.sheep.count[1] - N.sheep.count[0] + 1));
  const nextId = nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
  const room = balance.placement.nodeRadius.sheep;
  // Trees are looked up near the spot (`nodeIndex.ts`): there are thousands of them, and this runs for every spot tried.
  const treeGap = room + balance.placement.nodeRadius.tree + N.sheep.spacing;
  const others = nodes.filter((n) => n.kind !== 'tree');
  // One flock: the first sheep picks the meadow, the rest settle within `flockRadius` of it. A cramped meadow tries another.
  let best: GameNode[] = [];
  for (let attempt = 0; attempt < 40 && best.length < count; attempt++) {
    const flock: GameNode[] = [];
    let home: [number, number] | undefined;
    for (let tries = 0; flock.length < count && tries < 200; tries++) {
      let x = rng() * map.width;
      let y = rng() * map.height;
      if (!home && village) {
        // The flock first settles a walk from the village, so some sheep are in reach early on.
        const a = rng() * Math.PI * 2;
        const d = N.sheep.homeReach[0] + rng() * (N.sheep.homeReach[1] - N.sheep.homeReach[0]);
        x = village[0] + Math.cos(a) * d;
        y = village[1] + Math.sin(a) * d;
      } else if (home) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * N.sheep.flockRadius;
        x = home[0] + Math.cos(a) * d;
        y = home[1] + Math.sin(a) * d;
      }
      if (x < 0 || y < 0 || x > map.width || y > map.height) continue;
      if (inClearing(map, x, y) || !clearOf(obstacles, x, y, room + N.sheep.clearance) || !openPoint(map, nodes, x, y)) continue;
      const tooClose = (n: GameNode) => Math.hypot(n.x - x, n.y - y) < room + balance.placement.nodeRadius[n.kind] + N.sheep.spacing;
      if (others.some(tooClose) || flock.some(tooClose) || anyTreeWithin(nodes, x, y, treeGap, tooClose)) continue;
      const amount = lo + Math.floor(rng() * (hi - lo + 1));
      flock.push({ id: nextId + flock.length, kind: 'sheep', x, y, amount, full: amount });
      home ??= [x, y];
    }
    if (flock.length > best.length) best = flock;
  }
  nodes.push(...best);
}

/** Clear of every plot and of the ground each building takes: a field's own shape, not the box round it. */
const clearOfBuilt = (state: GameState, x: number, y: number, room: number) => clearOf(state.plots, x, y, room) && !state.buildings.some((b) => buildingHitsCircle(b, [x, y], room));

/** Why a sheep cannot be set down at a point (off the map, in the pond, on a building, among trees or other things), or null if it can. */
export function sheepSpotProblem(state: GameState, id: number, x: number, y: number): string | null {
  const room = balance.placement.nodeRadius.sheep;
  if (!(x >= 0 && y >= 0 && x <= state.map.width && y <= state.map.height)) return 'Sheep must stay on the map';
  if (!isExplored(state, x, y)) return 'Sheep cannot be moved into unexplored land';
  if (!isOpenGround(state, x, y)) return 'Sheep need open meadow';
  if (!clearOfBuilt(state, x, y, room)) return 'Too close to a building or plot';
  if (state.nodes.some((n) => n.id !== id && n.kind !== 'tree' && Math.hypot(n.x - x, n.y - y) < room + balance.placement.nodeRadius[n.kind])) return 'Something else is there';
  return null;
}

/** Adds `count` sheep or berry bushes on free, known meadow between `reach` units of `home`; as many as there is room for. */
export function addNearHome(state: GameState, kind: 'sheep' | 'bush', count: number, home: [number, number], reach: [number, number], rng: () => number): void {
  // Ids come from the state's counter, as for a planted tree.
  state.nextId = Math.max(state.nextId, state.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1);
  for (let tries = 0, added = 0; added < count && tries < N.nearHomeTries; tries++) {
    const a = rng() * Math.PI * 2;
    const d = reach[0] + rng() * (reach[1] - reach[0]);
    const [x, y] = [home[0] + Math.cos(a) * d, home[1] + Math.sin(a) * d];
    if (sheepSpotProblem(state, -1, x, y)) continue;
    const [lo, hi] = N.sheep.amount;
    const amount = kind === 'sheep' ? lo + Math.floor(rng() * (hi - lo + 1)) : N.bush.amount;
    state.nodes.push(kind === 'sheep' ? { id: state.nextId++, kind, x, y, amount, full: amount } : { id: state.nextId++, kind, x, y, amount });
    added++;
  }
}

/** Drags a sheep to a new spot; anyone working it follows. Returns why not, or null. */
export function moveSheep(state: GameState, id: number, x: number, y: number): string | null {
  const sheep = state.nodes.find((n) => n.id === id);
  if (!sheep || sheep.kind !== 'sheep') return 'Only sheep can be moved';
  const problem = sheepSpotProblem(state, id, x, y);
  if (problem) return problem;
  sheep.x = sheep.fromX = x;
  sheep.y = sheep.fromY = y;
  for (const v of state.villagers) if (v.task?.type === 'gather' && v.task.nodeId === id) {
    v.task.x = x;
    v.task.y = y;
  }
  return null;
}

/** Whether bushes carry berries on this day: summer and autumn only. */
export function bearsBerries(day: number): boolean {
  const { season } = calendarOf(day);
  return season === 'summer' || season === 'autumn';
}

/** Whether there is anything to gather from a node right now. */
export function gatherable(state: Pick<GameState, 'day' | 'map'>, n: GameNode): boolean {
  return n.amount > 0 && !(n.kind === 'tree' && isSapling(state, n)) && (n.kind !== 'bush' || bearsBerries(state.day));
}

/** Whether a tree was planted by the player and is still too young to cut. */
export function isSapling(state: Pick<GameState, 'day' | 'map'>, n: GameNode): boolean {
  return n.kind === 'tree' && n.plantedOn !== undefined && state.day - n.plantedOn < treeTraits(state.map, n).cuttableYears * YEAR_DAYS;
}

/** Every bush fruits again: run at the start of summer. */
export function refillBushes(state: Pick<GameState, 'nodes'>): void {
  for (const n of state.nodes) if (n.kind === 'bush') n.amount = N.bush.amount;
}

/**
 * Takes up to `want` from a node into the stores and returns what was taken; what the stores cannot hold stays on the node.
 * A used-up tree, stone or outcrop is gone for good (`isUsedUp`).
 */
export function harvestNode(state: GameState, id: number, want: number): number {
  const node = state.nodes.find((n) => n.id === id);
  if (!node || !(want > 0)) return 0;
  const room = Math.max(0, storageCap(state) - state.resources[NODE_YIELD[node.kind]]);
  const got = Math.min(node.amount, want, room);
  node.amount -= got;
  state.resources[NODE_YIELD[node.kind]] += got;
  if (isUsedUp(node)) state.nodes = state.nodes.filter((n) => n.id !== id);
  return got;
}

/**
 * Takes up to `want` off a node as a villager gathers it, and returns what came off (a tree's last sliver comes with it,
 * see `loadFrom`). Nothing goes to the stores: the villager carries it home. A used-up node is gone for good.
 */
export function takeFromNode(state: GameState, id: number, want: number): number {
  const node = state.nodes.find((n) => n.id === id);
  if (!node || !(want > 0)) return 0;
  const take = loadFrom(node, want);
  node.amount = Math.max(0, node.amount - take);
  if (isUsedUp(node)) state.nodes = state.nodes.filter((n) => n.id !== id);
  return take;
}

/**
 * Whether a node has nothing more to give and leaves the map: no stump is left of a tree. A tree under one load (`minHarvest`)
 * counts, as nobody could carry the sliver away. Bushes stay, to fruit again next summer.
 */
export function isUsedUp(n: GameNode): boolean {
  if (n.kind === 'bush') return false;
  return n.kind === 'tree' ? n.amount < N.tree.minHarvest : n.amount <= 1e-9;
}

/** A bush with no berries left to pick. It blocks nothing, and building or paving over it clears it away. */
export function isBareBush(n: GameNode): boolean {
  return n.kind === 'bush' && n.amount <= 0;
}

/** Clears a berry bush off the map for good, for wood. Whoever was picking it moves on to the next. Returns why not, or null. */
export function clearBush(state: GameState, id: number): string | null {
  const bush = state.nodes.find((n) => n.id === id);
  if (!bush || bush.kind !== 'bush') return 'Only bushes can be cleared away';
  if (!isExplored(state, bush.x, bush.y)) return 'That is unexplored land';
  const { wood } = N.bush.clearCost;
  if (state.resources.wood < wood) return `Clearing a bush costs ${wood} wood`;
  state.resources.wood -= wood;
  // A new array, so the node index is rebuilt.
  state.nodes = state.nodes.filter((n) => n !== bush);
  return null;
}

/**
 * What one trip or day's work takes from a node: up to `want`, but a tree whose leftover would be under one load
 * (`minHarvest`) is taken whole, so no unreachable sliver is stranded on it.
 */
export function loadFrom(n: GameNode, want: number): number {
  const take = Math.min(n.amount, want);
  return n.kind === 'tree' && n.amount - take > 0 && n.amount - take < N.tree.minHarvest ? n.amount : take;
}

/**
 * Planted saplings grow each night, and are full when they can be cut. Nothing else grows: wood taken from a tree is gone,
 * so a forest comes back only where the player plants it. Run once a day.
 */
export function growSaplings(state: Pick<GameState, 'nodes' | 'day' | 'map'>): void {
  for (const n of state.nodes) {
    if (!isSapling(state, n)) continue;
    const { amount, cuttableYears } = treeTraits(state.map, n);
    n.amount = Math.min(amount, n.amount + amount / (cuttableYears * YEAR_DAYS));
  }
}

/** What a tree is: a planted sapling, a young tree (under `matureStock`) or a mature tree. */
export type TreeStage = 'sapling' | 'young' | 'mature';

export function treeStage(state: Pick<GameState, 'day' | 'map'>, n: GameNode): TreeStage {
  if (isSapling(state, n)) return 'sapling';
  return n.amount < N.tree.matureStock ? 'young' : 'mature';
}

/** Why a sapling cannot be planted at a point (ground, room, cost), or null if it can. */
export function plantProblem(state: GameState, x: number, y: number): string | null {
  const P = N.plant;
  if (treesNear(state, x, y, P.spacing).length) return 'Too close to another tree';
  if (!isOpenGround(state, x, y)) return 'Trees need open meadow here';
  const room = balance.placement.nodeRadius.tree;
  if (state.nodes.some((n) => n.kind !== 'tree' && Math.hypot(n.x - x, n.y - y) < room + balance.placement.nodeRadius[n.kind])) return 'Something else is growing there';
  if (!clearOfBuilt(state, x, y, room)) return 'Too close to a building or plot';
  if (state.places.some((p) => Math.hypot(p.x - x, p.y - y) < room + balance.places.radius)) return 'Something else is there';
  if (state.neighbours.some((n) => n.foundOn !== undefined && Math.hypot(n.x - x, n.y - y) < room + n.radius)) return 'Another village lies there';
  if (nearPavedPath(state, x, y, room)) return 'Too close to a path';
  if (state.resources.wood < P.cost.wood) return `Saplings cost ${P.cost.wood} wood`;
  return null;
}

/** Whole seasons until a planted tree can be cut (0 for a tree that is not a sapling). */
export function saplingSeasonsLeft(state: Pick<GameState, 'day' | 'map'>, n: GameNode): number {
  if (!isSapling(state, n) || n.plantedOn === undefined) return 0;
  return Math.ceil((n.plantedOn + treeTraits(state.map, n).cuttableYears * YEAR_DAYS - state.day) / balance.daysPerSeason);
}

/** Plants one sapling at a point, for wood. Returns why not, or null. */
export function plantTree(state: GameState, x: number, y: number): string | null {
  const problem = plantProblem(state, x, y);
  if (problem) return problem;
  state.resources.wood -= N.plant.cost.wood;
  // Ids come from the state's counter, which only grows, so a removed node's id is never given to a new one.
  state.nextId = Math.max(state.nextId, state.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1);
  const id = state.nextId++;
  // A new array, so the tree index is rebuilt.
  state.nodes = [...state.nodes, { id, kind: 'tree', x, y, amount: N.tree.minHarvest, plantedOn: state.day }];
  return null;
}
