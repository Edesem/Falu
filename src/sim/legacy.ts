/**
 * Migrations for saves from before the map was gridless. Those saves describe the land as a grid of unit cells
 * (terrain, a street flag, plot and building ids); the game no longer has one, so everything that needs the old grid
 * (the lake and clay pit polygons, the streets as paths, buildings and plots as free boxes, the forest of a save with
 * no nodes yet) is done here, in `migrateLegacyMap`, before the grid is dropped. Nothing outside save loading uses this.
 */
import balance from './balance.json';
import { chaikin, maskToPolygons } from './regions';
import { obbOverlap, obbPolylineDistance, obbCorners, pointInObb, type Obb } from './geom';
import { nearestOnPolyline, rdp, samplePath, type Pt } from './spline';
import { pathSamples } from './paths';
import { vertexHeight } from './terrain';
import { BUILDING_SPECS, type Building, type GameMap, type Path, type Plot } from './map';
import type { GameState } from './state';
import { NODES, settleTier, takePresent } from './progression';

/** One cell of an old save's grid. */
interface Cell {
  terrain: 'meadow' | 'forest' | 'pond' | 'clay';
  street?: boolean;
  plotId?: number;
  buildingId?: number;
}

/** The plot of a save from before plots were boxes: a line of cells reaching away from the street, front cell first. */
interface CellPlot {
  id: number;
  front: [number, number];
  tiles: [number, number][];
}

/** A hair of room beyond the clearance, so rounding cannot put a house back inside it. */
const SLACK = 0.01;
const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const P = balance.paths;
const STEPS4: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** The old grid of a map, if the save has one. */
export function legacyCells(map: GameMap): Cell[] | undefined {
  return (map as unknown as { tiles?: Cell[] }).tiles;
}

/** The cells of the old grid that were forest, as (x, y) corners. */
export function legacyForest(map: GameMap): [number, number][] | undefined {
  const cells = legacyCells(map);
  return cells?.flatMap((c, i) => (c.terrain === 'forest' ? [[i % map.width, Math.floor(i / map.width)] as [number, number]] : []));
}

/** Half the length of the stub a lone street cell becomes (a migration detail of old saves, not a balance number). */
const STUB = 0.3;
/** How far a traced path may pass from an old street cell's centre: half the width streets had on the grid. */
export const STREET_HALF = 0.55;
/** How far the simplified chain of an old street may stray from the cell centres it replaces. */
const MIGRATE_EPSILON = 0.1;

/**
 * Old street cells as paths: the graph of 4-connected cells is split into chains at junctions and ends, each chain runs
 * through the cell centres and is simplified (rdp), and a lone cell becomes a short stub. Every cell centre ends up within
 * half a path's width of a path.
 */
export function pathsFromStreetCells(cells: readonly { street?: boolean }[], width: number, nextId: () => number): Path[] {
  const street = new Set<number>();
  cells.forEach((t, i) => t.street && street.add(i));
  const neighbours = (i: number) =>
    STEPS4.map(([dx, dy]) => [(i % width) + dx, Math.floor(i / width) + dy] as const)
      .filter(([x, y]) => x >= 0 && y >= 0 && x < width && street.has(y * width + x))
      .map(([x, y]) => y * width + x);
  const degree = new Map([...street].map((i) => [i, neighbours(i).length]));
  const edge = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const used = new Set<string>();
  const chains: number[][] = [];

  const walk = (start: number, first: number): number[] => {
    const chain = [start, first];
    used.add(edge(start, first));
    let prev = start;
    let cur = first;
    while (degree.get(cur) === 2 && cur !== start) {
      const next = neighbours(cur).find((n) => n !== prev && !used.has(edge(cur, n)));
      if (next === undefined) break;
      used.add(edge(cur, next));
      chain.push(next);
      prev = cur;
      cur = next;
    }
    return chain;
  };
  const order = [...street].sort((a, b) => a - b);
  for (const start of order.filter((i) => degree.get(i) !== 2))
    for (const nb of neighbours(start)) if (!used.has(edge(start, nb))) chains.push(walk(start, nb));
  // What is left is closed loops of cells with two neighbours each.
  for (const start of order) for (const nb of neighbours(start)) if (!used.has(edge(start, nb))) chains.push(walk(start, nb));

  const centre = (i: number): Pt => [(i % width) + 0.5, Math.floor(i / width) + 0.5];
  const covers = (points: Pt[], chain: number[]) => {
    const line = samplePath(points, P.sampleStep);
    return chain.every((i) => nearestOnPolyline(line, centre(i)).dist <= STREET_HALF);
  };
  const out: Path[] = [];
  for (const chain of chains) {
    const all = chain.map(centre);
    let points = rdp(all, MIGRATE_EPSILON);
    if (!covers(points, chain)) points = rdp(all, 0);
    out.push({ id: nextId(), points: points.map(([x, y]) => [round3(x), round3(y)]), width: P.width });
  }
  for (const i of order.filter((t) => degree.get(t) === 0)) {
    const [cx, cy] = centre(i);
    out.push({ id: nextId(), points: [[cx - STUB, cy], [cx + STUB, cy]], width: P.width });
  }
  return out;
}

/**
 * Which way a building faced in saves from before buildings had a rotation (the view's old rule): local -z towards the
 * street, so on a plot away from its front, otherwise towards a street cell beside the footprint, else 0.
 */
function oldFacing(map: GameMap, cells: readonly Cell[], plots: CellPlot[], b: Building): number {
  const here = cells[b.y * map.width + b.x];
  const plot = here?.plotId !== undefined ? plots.find((p) => p.id === here.plotId) : undefined;
  if (plot && plot.tiles.length > 1) return Math.atan2(plot.tiles[1][0] - plot.tiles[0][0], plot.tiles[1][1] - plot.tiles[0][1]);
  const street = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && !!cells[y * map.width + x].street;
  for (const [dx, dy] of STEPS4)
    for (let i = 0; i < b.w; i++) if (street(b.x + dx + i, b.y + dy) || street(b.x + dx, b.y + dy + i)) return Math.atan2(-dx, -dy);
  return 0;
}

/**
 * Buildings and plots of saves from before they were free-standing boxes: a building stood on whole cells (its top-left
 * cell), a plot was a line of cells. The building moves to its centre and takes the rotation of the old facing rule, and
 * its ground is levelled by a pad at the height it already had; the plot becomes a box over the same cells, facing the nearest path.
 */
function migrateToBoxes(state: GameState, cells: readonly Cell[]): void {
  const map = state.map;
  const oldPlots = state.plots as unknown as CellPlot[];
  const facings = new Map(state.buildings.map((b) => [b.id, oldFacing(map, cells, oldPlots, b)]));
  map.pads = [];
  for (const b of state.buildings) {
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
    const level = corners.reduce((t, [cx, cy]) => t + vertexHeight(map, cx, cy), 0) / 4;
    b.x += b.w / 2;
    b.y += b.h / 2;
    b.rot = round3(-facings.get(b.id)!);
    map.pads.push({ x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h, level: round3(level), blend: balance.placement.pad.blend, ownerId: b.id });
  }
  const migrated = oldPlots.map((p): Plot => {
    const n = p.tiles.length;
    let dx = 0;
    let dy = 1;
    if (n > 1) {
      dx = Math.sign(p.tiles[1][0] - p.tiles[0][0]);
      dy = Math.sign(p.tiles[1][1] - p.tiles[0][1]);
    } else {
      // A lone cell reaches away from the street cell beside it.
      const [fx, fy] = p.front;
      const away = STEPS4.find(([ax, ay]) => cells[(fy - ay) * map.width + fx - ax]?.street);
      if (away) [dx, dy] = away;
    }
    const front: [number, number] = [p.front[0] + 0.5, p.front[1] + 0.5];
    let pathId = 0;
    let best = Infinity;
    for (const path of map.paths) {
      const d = nearestOnPolyline(pathSamples(path), front).dist;
      if (d < best) [best, pathId] = [d, path.id];
    }
    return {
      id: p.id,
      x: round3(front[0] + (dx * (n - 1)) / 2),
      y: round3(front[1] + (dy * (n - 1)) / 2),
      rot: round3(Math.atan2(-dx, dy)),
      w: balance.placement.plot.width,
      h: n,
      pathId,
    };
  });
  state.plots = clearPlotsOfPaths(state, migrated);
}

/** The least depth a plot may keep: the deepest house footprint that stands on a plot. */
const MIN_PLOT_DEPTH = Math.max(...Object.values(BUILDING_SPECS).filter((sp) => sp.rule === 'plot').map((sp) => sp.size[1]));

/**
 * Walks the plots in order and clears each of the path (see `clearOfPath`), comparing every one with the plots already
 * adjusted before it and the untouched ones after it. A plot that cannot be made both clear of the path and at least a
 * house deep is dropped: it was empty, and a sliver would only be a plot no house fits on.
 */
export function clearPlotsOfPaths(state: GameState, plots: readonly Plot[]): Plot[] {
  const work = [...plots];
  const kept: Plot[] = [];
  work.forEach((plot, i) => {
    const adjusted = clearOfPath(state, plot, work);
    if (adjusted) {
      work[i] = adjusted;
      kept.push(adjusted);
    } else {
      work[i] = { ...plot, h: 0 }; // gone: it no longer stands in anyone's way
    }
  });
  return kept;
}

/**
 * An old plot's front edge lay half a cell from the street's centre line, closer than a building may stand to a path.
 * An empty plot is pushed back along its depth, away from the path, until a house at its front is clear; if that would
 * leave the map or touch another plot or building, it is shortened from the front instead, and if that would leave it
 * shallower than a house, it is dropped (null). A plot with a house on it stays as it was, so it still fits its house.
 */
function clearOfPath(state: GameState, plot: Plot, all: readonly Plot[]): Plot | null {
  if (state.buildings.some((b) => pointInObb([b.x, b.y], plot))) return plot;
  const path = state.map.paths.find((p) => p.id === plot.pathId);
  if (!path) return plot;
  const need = path.width / 2 + balance.placement.pathClearance + SLACK;
  const short = need - obbPolylineDistance(plot, pathSamples(path));
  if (short <= 0) return plot;
  const ax = -Math.sin(plot.rot);
  const ay = Math.cos(plot.rot);
  const at = (h: number, move: number): Plot => ({ ...plot, h: round3(h), x: round3(plot.x + ax * move), y: round3(plot.y + ay * move) });
  const pushed = at(plot.h, short);
  const fits = (o: Obb) =>
    obbCorners(o).every(([x, y]) => x >= 0 && y >= 0 && x <= state.map.width && y <= state.map.height) &&
    !all.some((q) => q.id !== plot.id && q.h > 0 && obbOverlap(o, q, balance.placement.gap)) &&
    !state.buildings.some((b) => obbOverlap(o, b, balance.placement.gap));
  if (fits(pushed)) return pushed;
  const shortened = at(plot.h - short, short / 2);
  return shortened.h >= MIN_PLOT_DEPTH && fits(shortened) ? shortened : null;
}

/**
 * Brings a map from an older save up to polygons, paths, free boxes and pads, then drops the old grid.
 * Runs in this order because each step reads what the grid still says: the polygons trace the lake and clay cells,
 * the paths trace the street cells, and the boxes read the street and plot cells beside each building.
 */
export function migrateLegacyMap(state: GameState): void {
  const map = state.map;
  const cells = legacyCells(map);
  if (cells) {
    // Saves from before regions stored the lake and the clay pit as terrain: trace polygons around those cells and
    // round them off. Smoothing only shaves corners (less than half a unit), so every old cell centre stays inside.
    if (!map.regions)
      map.regions = (['pond', 'clay'] as const).flatMap((kind) =>
        maskToPolygons(cells.map((t) => t.terrain === kind), map.width, map.height).map((poly) => ({ kind, points: chaikin(poly, 2) })),
      );
    // Saves from before paths marked their streets on the grid: trace them into paths through the cell centres.
    if (!map.paths) map.paths = pathsFromStreetCells(cells, map.width, () => state.nextId++);
    // Saves from before buildings and plots were free-standing boxes: see `migrateToBoxes`.
    if (!map.pads) migrateToBoxes(state, cells);
  }
  delete (map as { tiles?: unknown }).tiles;
}

/** The buildings (and paths) that a save from before the Know-how tree could have locked: the old `balance.unlocks`. Everything else was open. */
export const LEGACY_GATED = ['woodcutterHut', 'quarry', 'gatherersHut', 'street', 'storehouse'] as const;

/**
 * Saves from before the Know-how tree kept a list of unlocked buildings. Every node whose building the save could build
 * (it was unlocked, it was never locked, or it stands) is taken without cost, and the village's tier is the one it already meets.
 * `unlocked` is the old list; the caller drops it afterwards.
 */
export function migrateUnlocksToNodes(state: GameState, unlocked: readonly string[]): void {
  const taken = new Set(state.progression.taken);
  for (const n of NODES) {
    if (n.later) continue;
    for (const g of n.grants) {
      if (g.kind === 'building' && (unlocked.includes(g.building) || !(LEGACY_GATED as readonly string[]).includes(g.building))) taken.add(n.id);
    }
  }
  state.progression.taken = NODES.filter((n) => taken.has(n.id)).map((n) => n.id);
  takePresent(state);
  settleTier(state);
}
