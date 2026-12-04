import balance from './balance.json';
import start from './start.json';
import { addOutcrops, generateNodes } from './nodes';
import { chaikin, maskToPolygons } from './regions';
import { pathsFromStreetTiles, refreshStreetTiles } from './paths';
import { RULES, unlockPresent } from './unlocks';
import { activeFamilies, marryFoundingCouple, villageLocation, type GameState } from './state';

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
    state.nodes = generateNodes(state.map, state.rngSeed);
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
  // Version 4 added direct orders (`Villager.task`), which is optional: older saves need no change.
  // Version 5 added rock outcrops, hand-gathered totals and unlocked buildings. An older village keeps
  // everything it already had; only the new quarry and gatherer's hut are earned.
  if (data.version < 5) {
    if (!state.nodes.some((n) => n.kind === 'outcrop')) addOutcrops(state.map, state.rngSeed, state.nodes);
    state.gathered ??= {};
    state.built ??= {};
    state.unlocked ??= RULES.map((r) => r.building).filter((b) => b !== 'quarry' && b !== 'gatherersHut');
    unlockPresent(state);
  }
  return state;
}
