import balance from './balance.json';
import start from './start.json';
import { calendarOf } from './calendar';
import { storageCap } from './building';
import type { GameMap } from './map';
import { obbCircleOverlap, type Obb } from './geom';
import { createPerlin, fractalNoise } from './perlin';
import { createRng } from './rng';
import { distanceToPaths } from './paths';
import { inClearing } from './terrain';
import type { GameState, Resource } from './state';

export type NodeKind = 'tree' | 'stone' | 'bush' | 'outcrop';

/** Something finite on the map that people gather from. */
export interface GameNode {
  id: number;
  kind: NodeKind;
  /** Its centre in world units (1 unit = 1 old tile; east). */
  x: number;
  /** Its centre in world units (south). */
  y: number;
  /** What is left to gather. */
  amount: number;
}

const N = balance.nodes;
/** How far a node's centre may sit from the middle of its lattice cell. */
const JITTER = 0.35;

/** The tile square a world point lies in. */
export const tileOf = (x: number, y: number): [number, number] => [Math.floor(x), Math.floor(y)];

const jitter = (rng: () => number) => (rng() * 2 - 1) * JITTER;
/** Where the founding family lived on maps from before random villages. */
const OLD_HOME: [number, number] = [start.village.layout.firstPlotX, start.village.layout.street.y - 1];

/** Nodes keep this far from plots and buildings when the map is laid out. */
const OBSTACLE_MARGIN = 0.5;
/** Berry bushes keep this far from a path, so there is room beside it for a green, a field or a plot. */
const PATH_YARD = 1.8;
const clearOf = (obstacles: readonly Obb[], x: number, y: number, margin = OBSTACLE_MARGIN) => !obstacles.some((o) => obbCircleOverlap(o, [x, y], margin));

/** What each kind of node yields. */
export const NODE_YIELD: Record<NodeKind, Resource> = { tree: 'wood', stone: 'stone', bush: 'food', outcrop: 'stone' };

function isOpenMeadow(map: GameMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const t = map.tiles[y * map.width + x];
  return t.terrain === 'meadow' && !t.street && t.plotId === undefined && t.buildingId === undefined;
}

/**
 * Picks `count` free tiles where `score` is highest, in clumps: a pick with no other pick within `clumpRadius` tiles
 * is swapped for the next best tile until none is left alone (or the tiles run out).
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
export function generateNodes(map: GameMap, seed: number, home: [number, number] = OLD_HOME, obstacles: readonly Obb[] = []): GameNode[] {
  const rng = createRng(seed ^ 0x5a17);
  const nodes: GameNode[] = [];
  const taken = new Set<number>();
  let nextId = 1;
  const add = (kind: NodeKind, x: number, y: number, amount: number) => {
    nodes.push({ id: nextId++, kind, x, y, amount });
    taken.add(Math.floor(y) * map.width + Math.floor(x));
  };
  const free = (tx: number, ty: number) => isOpenMeadow(map, tx, ty) && !taken.has(ty * map.width + tx);

  // Trees: one jittered sample per lattice cell of forest, so the stock per forest unit square is unchanged.
  map.tiles.forEach((t, i) => {
    if (t.terrain !== 'forest') return;
    const tx = i % map.width;
    const ty = Math.floor(i / map.width);
    add('tree', tx + 0.5 + jitter(rng), ty + 0.5 + jitter(rng), N.tree.amount);
  });

  // Stones and bushes gather where a Perlin field of their own peaks, so each map has its own stony patches and thickets.
  const randCount = ([lo, hi]: number[]) => lo + Math.floor(rng() * (hi - lo + 1));
  const stoneCount = randCount(N.stone.count);
  const rockNoise = createPerlin(seed ^ 0x570e);
  // The village clearing is cleared ground: no loose stones in the way of plots and streets.
  const stoneSpots = scatter(map, (x, y) => free(x, y) && !inClearing(map, x, y), stoneCount, rng, (x, y) => fractalNoise(rockNoise, x * N.stone.scale, y * N.stone.scale, 3) + (rng() - 0.5) * N.stone.jitter, (x, y) => clearOf(obstacles, x, y));
  for (const [x, y] of stoneSpots) add('stone', x, y, rng() < N.stone.boulderChance ? N.stone.boulder : N.stone.small);

  // Berry bushes grow in thickets, mostly where the meadow meets the forest.
  const nearForest = (px: number, py: number) => {
    const [x, y] = tileOf(px, py);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.tiles[ny * map.width + nx].terrain === 'forest')
          return true;
      }
    return false;
  };
  const bushCount = randCount(N.bush.count);
  const thicket = createPerlin(seed ^ 0xb005);
  const bushSpots = scatter(
    map,
    free,
    bushCount,
    rng,
    (x, y) =>
      fractalNoise(thicket, x * N.bush.scale, y * N.bush.scale, 3) +
      (nearForest(x, y) ? N.bush.edgeBonus : 0) +
      // A thicket always grows near home, so the lean first year does not come down to luck.
      N.bush.homeBonus * Math.max(0, 1 - Math.hypot(x - home[0], y - home[1]) / N.bush.homeReach) +
      (rng() - 0.5) * N.bush.jitter,
    (x, y) => clearOf(obstacles, x, y) && distanceToPaths({ map }, x, y) > PATH_YARD,
  );
  for (const [x, y] of bushSpots) add('bush', x, y, N.bush.amount);
  addOutcrops(map, seed, nodes, obstacles);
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
    if (!isOpenMeadow(map, x, y) || taken.has(y * map.width + x)) continue;
    const ox = x + 0.5 + jitter(rng);
    const oy = y + 0.5 + jitter(rng);
    if (inClearing(map, ox, oy) || !clearOf(obstacles, ox, oy, balance.placement.nodeRadius.outcrop + 0.1)) continue;
    nodes.push({ id: nextId++, kind: 'outcrop', x: ox, y: oy, amount: N.outcrop.amount });
    taken.add(y * map.width + x);
    placed++;
  }
}

/** Whether bushes carry berries on this day: summer and autumn only. */
export function bearsBerries(day: number): boolean {
  const { season } = calendarOf(day);
  return season === 'summer' || season === 'autumn';
}

/** Whether there is anything to gather from a node right now. */
export function gatherable(state: Pick<GameState, 'day'>, n: GameNode): boolean {
  return n.amount > 0 && !(n.kind === 'tree' && isStump(n)) && (n.kind !== 'bush' || bearsBerries(state.day));
}

/** Every bush fruits again: run at the start of summer. */
export function refillBushes(state: Pick<GameState, 'nodes'>): void {
  for (const n of state.nodes) if (n.kind === 'bush') n.amount = N.bush.amount;
}

/** Whether a node's centre lies within the tile square (tx, ty). */
export function inTile(n: Pick<GameNode, 'x' | 'y'>, tx: number, ty: number): boolean {
  return Math.floor(n.x) === tx && Math.floor(n.y) === ty;
}

/** A stone or rock outcrop within the tile: something that blocks building. */
export function rockAt(state: Pick<GameState, 'nodes'>, x: number, y: number): GameNode | undefined {
  return state.nodes.find((n) => (n.kind === 'stone' || n.kind === 'outcrop') && inTile(n, x, y));
}

export function stoneAt(state: Pick<GameState, 'nodes'>, x: number, y: number): GameNode | undefined {
  return state.nodes.find((n) => n.kind === 'stone' && inTile(n, x, y));
}

/**
 * Takes up to `want` from a node into the stores and returns what was taken; what the stores cannot hold stays on the node.
 * A used-up stone or outcrop is gone for good; a tree or bush is left at 0 (a stump) for regrowth to bring back.
 */
export function harvestNode(state: GameState, id: number, want: number): number {
  const node = state.nodes.find((n) => n.id === id);
  if (!node || !(want > 0)) return 0;
  const room = Math.max(0, storageCap(state) - state.resources[NODE_YIELD[node.kind]]);
  const got = Math.min(node.amount, want, room);
  node.amount -= got;
  state.resources[NODE_YIELD[node.kind]] += got;
  if ((node.kind === 'stone' || node.kind === 'outcrop') && node.amount <= 0) state.nodes = state.nodes.filter((n) => n.id !== id);
  return got;
}

/**
 * Trees: holding less than one load (`minHarvest`), so a stump or sapling too small to cut. Bushes: picked clean (0).
 * A display and gating rule, not a berry check; whether a bush can be picked now is `gatherable`'s call (the season).
 * The inspector describes these as stumps today; the view's stumps and saplings come with the feedback story.
 */
export function isStump(n: GameNode): boolean {
  return n.kind === 'tree' ? n.amount < N.tree.minHarvest : n.kind === 'bush' && n.amount <= 0;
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
 * Forests grow back slowly: every tree below full stock gains stock each night. Beside forest, meaning trees holding at least `matureStock`
 * (within `spreadRadius`), it takes `regrowYears` to fill up, so the forest spreads back onto its clearings; with none near,
 * `1 / loneStumpFactor` times as long. Run once a day. Distances are between node centres.
 */
export function regrowForests(state: Pick<GameState, 'nodes'>): void {
  const T = N.tree;
  const perDay = T.amount / (T.regrowYears * 4 * balance.daysPerSeason);
  const grown = state.nodes.filter((n) => n.kind === 'tree' && n.amount >= T.matureStock);
  const hasGrownNear = (n: GameNode) => grown.some((o) => o !== n && Math.hypot(o.x - n.x, o.y - n.y) <= T.spreadRadius);
  for (const n of state.nodes) {
    if (n.kind !== 'tree' || n.amount >= T.amount) continue;
    n.amount = Math.min(T.amount, n.amount + (hasGrownNear(n) ? perDay : perDay * T.loneStumpFactor));
  }
}
