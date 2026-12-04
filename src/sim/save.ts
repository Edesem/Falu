import balance from './balance.json';
import start from './start.json';
import { addOutcrops, generateNodes } from './nodes';
import { chaikin, maskToPolygons } from './regions';
import { pathSamples, pathsFromStreetTiles, refreshStreetTiles } from './paths';
import { NEIGHBOURS, type Building, type GameMap, type Plot } from './map';
import { nearestOnPolyline } from './spline';
import { vertexHeight } from './terrain';
import { RULES, unlockPresent } from './unlocks';
import { activeFamilies, marryFoundingCouple, villageLocation, type GameState } from './state';

/** The plot of a save from before plots were boxes: a line of tiles reaching away from the street, front tile first. */
interface TilePlot {
  id: number;
  front: [number, number];
  tiles: [number, number][];
}

const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

/**
 * Which way a building faced in saves from before buildings had a rotation (the view's old rule): local -z towards the
 * street, so on a plot away from its front, otherwise towards a street tile beside the footprint, else 0.
 */
function oldFacing(map: GameMap, plots: TilePlot[], b: Building): number {
  const t = map.tiles[b.y * map.width + b.x];
  const plot = t?.plotId !== undefined ? plots.find((p) => p.id === t.plotId) : undefined;
  if (plot && plot.tiles.length > 1) return Math.atan2(plot.tiles[1][0] - plot.tiles[0][0], plot.tiles[1][1] - plot.tiles[0][1]);
  const street = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && !!map.tiles[y * map.width + x].street;
  for (const [dx, dy] of NEIGHBOURS)
    for (let i = 0; i < b.w; i++) if (street(b.x + dx + i, b.y + dy) || street(b.x + dx, b.y + dy + i)) return Math.atan2(-dx, -dy);
  return 0;
}

/**
 * Buildings and plots of saves from before they were free-standing boxes: a building stood on whole tiles (its top-left
 * tile), a plot was a line of tiles. The building moves to its centre and takes the rotation of the old facing rule, and
 * its ground is levelled by a pad at the height it already had; the plot becomes a box over the same tiles, facing the nearest path.
 */
function migrateToBoxes(state: GameState): void {
  const map = state.map;
  const oldPlots = state.plots as unknown as TilePlot[];
  const facings = new Map(state.buildings.map((b) => [b.id, oldFacing(map, oldPlots, b)]));
  map.pads = [];
  for (const b of state.buildings) {
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
    const level = corners.reduce((t, [cx, cy]) => t + vertexHeight(map, cx, cy), 0) / 4;
    b.x += b.w / 2;
    b.y += b.h / 2;
    b.rot = round3(-facings.get(b.id)!);
    map.pads.push({ x: b.x, y: b.y, rot: b.rot, w: b.w, h: b.h, level: round3(level), blend: balance.placement.pad.blend, ownerId: b.id });
  }
  state.plots = oldPlots.map((p): Plot => {
    const n = p.tiles.length;
    let dx = 0;
    let dy = 1;
    if (n > 1) {
      dx = Math.sign(p.tiles[1][0] - p.tiles[0][0]);
      dy = Math.sign(p.tiles[1][1] - p.tiles[0][1]);
    } else {
      // A lone tile reaches away from the street tile beside it.
      const [fx, fy] = p.front;
      const away = NEIGHBOURS.find(([ax, ay]) => map.tiles[(fy - ay) * map.width + fx - ax]?.street);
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
}

const FORMAT = 'falu-save';
const VERSION = 6;

export function serialize(state: GameState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state });
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.state) throw new Error('This is not a Falu save');
  if (data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== 4 && data.version !== 5 && data.version !== VERSION) throw new Error(`Unsupported save version ${data.version}`);
  const state = data.state as GameState;
  // Saves from before villages had names.
  state.villageName ??= start.defaultVillageName;
  state.location ??= villageLocation(1);
  // Version 1 saves come from before marriages: each family's first two members are its couple.
  if (data.version === 1) {
    // Departures before this version were already told in their season.
    const seasonStart = state.day - (state.day % balance.daysPerSeason);
    for (const f of state.families) if (f.leftOnDay !== undefined && f.leftOnDay < seasonStart) f.departureTold = true;
    for (const f of activeFamilies(state)) marryFoundingCouple(state, f.id);
  }
  // Version 2 saves come from before stone and gatherable nodes: lay them out from the seed.
  if (data.version < 3) {
    state.resources.stone ??= 0;
    if (state.summary) state.summary.stone ??= state.resources.stone;
  }
  // Version 6 stores node centres in world units: a node that stood on tile (x, y) is now at (x + 0.5, y + 0.5).
  // Done before anything below adds nodes, which are generated with float centres already.
  if (data.version >= 3 && data.version < 6) for (const n of state.nodes) {
    n.x += 0.5;
    n.y += 0.5;
  }
  // Saves from before regions stored the lake and the clay pit as tile terrain: trace polygons around those tiles and
  // round them off. Smoothing only shaves corners (less than half a tile), so every old tile centre stays inside.
  if (!state.map.regions) {
    const { width, height, tiles } = state.map;
    state.map.regions = (['pond', 'clay'] as const).flatMap((kind) =>
      maskToPolygons(tiles.map((t) => t.terrain === kind), width, height).map((poly) => ({ kind, points: chaikin(poly, 2) })),
    );
  }
  // Saves from before paths marked their streets on tiles: trace them into paths through the tile centres.
  if (!state.map.paths) {
    state.map.paths = pathsFromStreetTiles(state.map.tiles, state.map.width, () => state.nextId++);
    refreshStreetTiles(state);
  }
  // Saves from before buildings and plots were free-standing boxes: see `migrateToBoxes`.
  if (!state.map.pads) {
    migrateToBoxes(state);
    refreshStreetTiles(state);
  }
  // Version 2 saves have no nodes yet: lay them out from the seed, around the buildings as a new game does.
  if (data.version < 3) {
    const home = state.buildings.find((b) => b.kind === 'house');
    state.nodes = generateNodes(state.map, state.rngSeed, home && [home.x, home.y], [...state.plots, ...state.buildings]);
  }
  // Version 4 added direct orders (`Villager.task`), which is optional: older saves need no change.
  // Version 5 added rock outcrops, hand-gathered totals and unlocked buildings. An older village keeps
  // everything it already had; only the new quarry and gatherer's hut are earned.
  if (data.version < 5) {
    if (!state.nodes.some((n) => n.kind === 'outcrop')) addOutcrops(state.map, state.rngSeed, state.nodes, [...state.plots, ...state.buildings]);
    state.gathered ??= {};
    state.built ??= {};
    state.unlocked ??= RULES.map((r) => r.building).filter((b) => b !== 'quarry' && b !== 'gatherersHut');
    unlockPresent(state);
  }
  return state;
}
