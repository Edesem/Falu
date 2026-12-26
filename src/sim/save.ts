import balance from './balance.json';
import start from './start.json';
import { bridgeOldPaths } from './bridges';
import { effectiveBuildingCost } from './cultures';
import { leaveWorkOn } from './dayHours';
import { addOutcrops, generateNodes, isSapling, isUsedUp, type GameNode } from './nodes';
import { legacyForest, migrateLegacyMap, migrateUnlocksToNodes } from './legacy';
import { emptyExplored, revealVillage } from './fog';
import { placeHall } from './hall';
import { oldLogKind } from './oldNews';
import { porchSetback } from './doors';
import { endOrdersInside, homeDoor } from './orders';
import { calendarOf } from './calendar';
import { dropUnknown as dropUnknownGoals, fillGoals, newAmbitions, newGoals } from './goals';
import { newEvents } from './events';
import { LEGACY_NEIGHBOURS, unplaced } from './neighbours';
import { clearVillageGround, placeNeighbours, settleGround } from './neighbourSites';
import { newProgression, takePresent, TIERS } from './progression';
import { placeDef, placeHiddenPlaces } from './places';
import { placeEntranceSign } from './sign';
import { exportStrolls, importStrolls } from './stroll';
import { judgePreparedWine } from './festival';
import { vineQuality } from './vintage';
import { activeFamilies, addLog, emptyFono, marryFoundingCouple, villageLocation, type GameState } from './state';
import { treeTraits } from './treeSpecies';

const FORMAT = 'falu-save';
const VERSION = 17;
/** What a version 4 save is given: everything that was ever locked except the quarry and the gatherer's hut, which are earned. */
const V4_UNLOCKED = ['woodcutterHut', 'street', 'storehouse'];
/** What a full tree held before version 8. */
const OLD_TREE_AMOUNT = 30;

/** The store's clock at the moment of saving (see `GameStore`). */
export interface SavedClock {
  /** Real milliseconds into today. */
  ms: number;
  nightStart: number;
  /** Unset in saves from before winter evenings were hurried. */
  eveningPace?: number;
  bedtime?: number;
  sightTo: number;
  speed: 'paused' | 'normal';
}

/** What a save holds beside the village itself, so the game comes back at the very same moment. */
export interface Moment {
  clock?: SavedClock;
  /** What was on screen (camera, selection, open panel…), by name. The sim does not read it. */
  view?: Record<string, unknown>;
}

export function serialize(state: GameState, moment: Moment = {}): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state, ...moment, strolls: exportStrolls(state) });
}

/** Real milliseconds of daylight up to `nightStart` in a day before version 12, which was 240 s long. */
const OLD_DAYTIME_MS = 235_000;

/** The same time of day on today's shorter day. The fast-forwarded night is as long as it was. */
function quickenClock(clock: SavedClock): SavedClock {
  const daytime = (balance.secondsPerDay - balance.nightSeconds) * 1000;
  const inAt = (clock.bedtime ?? clock.nightStart) / clock.nightStart;
  const atBed = inAt * OLD_DAYTIME_MS;
  const ms = clock.ms < atBed ? (clock.ms / OLD_DAYTIME_MS) * daytime : inAt * daytime + (clock.ms - atBed);
  return { ...clock, ms };
}

export function readMoment(json: string): Moment {
  const { version, clock, view } = JSON.parse(json);
  return { clock: clock && version < 12 ? quickenClock(clock) : clock, view };
}

/**
 * A winter day saved before work stopped earlier in winter can be past quitting time with the working day not yet ended.
 * The clock is put back just short of it, so the next step ends the day and sends everyone home.
 */
function reopenUnendedDay(state: GameState): void {
  const leaveWork = leaveWorkOn(state.day);
  const unended = state.villagers.some((v) => (v.task?.type === 'gather' && !v.task.dusk) || (v.round && !v.round.dusk));
  if (unended && state.dayClock >= leaveWork) state.dayClock = leaveWork - 1e-9;
}

/** Puts a village saved in the middle of a day back to that day's dawn. */
function startAtDawn(state: GameState): void {
  state.dayClock = 0;
  for (const v of state.villagers) {
    // A round starts over at dawn; what it already brought in is remembered (`harvest`).
    v.round = undefined;
    // Leads are timed within the day, which restarts at dawn: one kept would hold the villager frozen until the clock caught up.
    v.lead = undefined;
    if (v.task?.type === 'build') v.task.lead = undefined;
    // A walk ordered in the middle of the day counts from below 0 for the hours before it: at dawn they simply set out.
    if (v.task?.type === 'go') v.task.walked = Math.max(0, v.task.walked);
  }
  for (const v of state.villagers) {
    const t = v.task;
    if (t?.type !== 'gather') continue;
    t.leg = 'out';
    t.legT = 0;
    t.from = undefined;
    t.dusk = undefined;
    t.ending = undefined;
    delete (t as { trip?: number }).trip;
    delete (t as { lead?: unknown }).lead;
  }
}

/** Takes away the stumps of an old save; what had grown back on a felled tree is an ordinary tree now. */
function clearStumps(state: GameState): void {
  const standing = (n: GameNode) => n.kind !== 'tree' || !isUsedUp(n);
  state.nodes = state.nodes.filter(standing);
  for (const n of state.nodes) delete (n as { felled?: true }).felled;
  // A site not yet finished would put its cleared stumps back if it were called off.
  for (const b of state.buildings) if (b.cleared) b.cleared = b.cleared.filter(standing);
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.state) throw new Error('This is not a Falu save');
  if (!(Number.isInteger(data.version) && data.version >= 1 && data.version <= VERSION)) throw new Error(`Unsupported save version ${data.version}`);
  const state = data.state as GameState;
  /** The pre-tree fields of the save, read only here. */
  const legacy = state as GameState & { unlocked?: string[] };
  // Judging was always on before there was a setting for it.
  state.settings.competition ??= 'friendly';
  // Saves from before villages had names.
  state.products ??= {};
  // Fame arrived without a save-version bump: an older village has none yet.
  state.fame ??= {};
  state.villageName ??= start.defaultVillageName;
  state.location ??= villageLocation(1);
  // Before version 13 every village had the same three neighbours: it keeps the ones it knows.
  if (data.version < 13) state.neighbours = LEGACY_NEIGHBOURS.map(unplaced);
  // Before version 14 neighbours had no place on the map and were all known: they get their spots at the end, once the map is whole.
  else if (data.version < 14) state.neighbours = state.neighbours.map(unplaced);
  // The Saxon town of an old village was once known for cloth, which undid its extra pay for it.
  const legacyTown = LEGACY_NEIGHBOURS[2];
  for (const n of state.neighbours) if (n.name === legacyTown.name) n.specialty = legacyTown.specialty;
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
  // Version 6 stores node centres in world units: a node that stood on cell (x, y) is now at (x + 0.5, y + 0.5).
  // Done before anything below adds nodes, which are generated with float centres already.
  if (data.version >= 3 && data.version < 6) for (const n of state.nodes) {
    n.x += 0.5;
    n.y += 0.5;
  }
  // Hand-given gather orders remember where their node stood, in the same units.
  if (data.version < 6) for (const v of state.villagers) if (v.task?.type === 'gather') {
    v.task.x += 0.5;
    v.task.y += 0.5;
  }
  // Saves from before the map was gridless: polygons, paths and free boxes are made from the old grid, which is then dropped.
  const forest = legacyForest(state.map);
  migrateLegacyMap(state);
  // Version 2 saves have no nodes yet: lay them out from the seed, around the buildings as a new game does.
  if (data.version < 3) {
    const home = state.buildings.find((b) => b.kind === 'house');
    state.nodes = generateNodes(state.map, state.rngSeed, home && [home.x, home.y], [...state.plots, ...state.buildings], forest);
  }
  // Roads were drawn wider before the world got one scale; the ground beside them stays free, so narrowing needs nothing else.
  // From version 16 the player chooses the width with the path brush, so it is kept.
  if (data.version < 16) for (const p of state.map.paths) p.width = Math.min(p.width, balance.paths.width);
  // Version 4 added direct orders (`Villager.task`), which is optional: older saves need no change.
  // Version 5 added rock outcrops, hand-gathered totals and unlocked buildings. An older village keeps
  // everything it already had; only the new quarry and gatherer's hut are earned.
  if (data.version < 5) {
    if (!state.nodes.some((n) => n.kind === 'outcrop')) addOutcrops(state.map, state.rngSeed, state.nodes, [...state.plots, ...state.buildings]);
    state.gathered ??= {};
    state.built ??= {};
  }
  // Sheep arrived without a save-version bump: a village saved before them simply has no flock.
  // Before version 11 a save did not keep the time of day: such a game starts again at dawn, gatherers setting out from their door with what they hold.
  if (data.version < 11) startAtDawn(state);
  // Version 8 raised a tree's wood from 30 to 50 (an amount above 30 is already new): an old tree holds the same share of its capacity as before, so none regrows for free.
  // Saves before version 3 have had theirs laid out just now, at today's amounts: nothing to scale.
  if (data.version >= 3 && data.version < 8) for (const n of state.nodes) if (n.kind === 'tree' && n.amount <= OLD_TREE_AMOUNT && !isSapling(state, n)) n.amount = Math.round((n.amount * treeTraits(state.map, n).amount) / OLD_TREE_AMOUNT);
  // Before version 13 forests grew back and a cut tree stayed as a stump. They go before anything below is placed, which they would block.
  if (data.version < 13) clearStumps(state);
  // Renown arrived without a save-version bump: an older save starts with the legacy grant.
  state.renown ??= balance.renown.legacyGrant;
  // Festivals held were not counted before: a village that has held one has at least one. Read by the tier check of the migration below.
  state.festival.held ??= state.festival.last ? 1 : 0;
  // The calendar arrived without a save-version bump: the one festival an old village has held becomes its history. The next festival is filled in by the next day's tick.
  state.festival.history ??= state.festival.last ? [{ id: 'harvest', day: state.festival.last.day, held: true, score: state.festival.last.score }] : [];
  // The Know-how tree arrived without a save-version bump. A save from before it has an `unlocked` list of buildings: it becomes nodes, and the list is dropped.
  const hadTree = !!state.progression;
  state.progression ??= newProgression();
  // A save from before the tier-up moment: tiers still waiting for their card are also still untold in the summary.
  // One tier waiting for its celebration used to be a single number; now a queue.
  if (typeof state.progression.promoted === 'number') state.progression.promoted = [state.progression.promoted];
  // A damaged save may queue tiers that do not exist: the card cannot be drawn for them.
  const promoted = Array.isArray(state.progression.promoted) ? state.progression.promoted.filter((t) => Number.isInteger(t) && t > 0 && t < TIERS.length) : [];
  state.progression.promoted = promoted.length ? promoted : undefined;
  state.progression.toldTier ??= state.progression.tier - promoted.length;
  if (legacy.unlocked || !hadTree) {
    migrateUnlocksToNodes(state, legacy.unlocked ?? (data.version < 5 ? V4_UNLOCKED : []));
    delete legacy.unlocked;
  }
  // A village keeps what stands, also in a save that has a tree and no list (hand-edited or from an unfinished build).
  takePresent(state);
  // Version 7 added the winter spinning house record.
  state.fono ??= emptyFono();
  // Spinners now work in a spinning house. A village without one sends them back to idle, and says so.
  if (data.version < 7 && !state.buildings.some((b) => b.kind === 'spinningHouse')) {
    const spinners = state.villagers.filter((v) => v.job === 'spinner');
    for (const v of spinners) v.job = 'idle';
    if (spinners.length) addLog(state, 'work', 'Spinners now work in a spinning house (fonó). Build one beside the street to put them back to work.', { chronicle: true });
  }
  // Saves from before the fog of war: the ground around the village is known, the rest of the map is not.
  if (!state.explored) {
    state.explored = emptyExplored(state.map);
    revealVillage(state);
  }
  // An unfinished site records what it cost, so a refund does not follow later changes to culture or house options.
  for (const b of state.buildings) if (!b.done && !b.paid) b.paid = effectiveBuildingCost(state, b.kind, b.house);
  // Goals arrived without a save-version bump: an older village gets its first goals now (last, as they read the fog and the buildings).
  if (!state.goals) {
    state.goals = newGoals();
    fillGoals(state);
  }
  // Goals came back once a year: what an older save had done counts as done this year.
  if (!state.goals.doneYear) {
    const { year } = calendarOf(state.day);
    state.goals.doneYear = Object.fromEntries(state.goals.completed.map((id) => [id, year]));
  }
  if (!state.goals.ambitions) {
    state.goals.ambitions = newAmbitions();
    // Old saves did not remember past trades, and a reopened market forgets them. A village that has held a market is assumed to have traded.
    state.goals.ambitions.traded = !!state.market;
  }
  // The day the market first opened was not kept before: a village that has seen one keeps the days it had counted.
  if (state.market && !state.goals.ambitions.traded) state.goals.ambitions.marketSince ??= 0;
  // Villagers no longer wear paths by walking: an older village loses its marks.
  delete (state as { wear?: unknown }).wear;
  // Hidden places arrived without a save-version bump: an older village gets its own, wherever nobody has looked yet.
  state.news ??= [];
  const oldLand = !state.places;
  state.places ??= [];
  // Events arrived without a save-version bump: an older village has none yet.
  state.events ??= newEvents();
  // A season used to have one card at most, on `nextDay`: draw what is left of this one anew.
  if (!state.events.days) {
    delete (state.events as { nextDay?: number }).nextDay;
    state.events.scheduledSeason = undefined;
    state.events.days = [];
  }
  // Before version 9 the name sign was scenery drawn by the view: now it is a building the player owns.
  if (data.version < 9) placeEntranceSign(state);
  // Before version 10 loads were carried to each family's own door: the village gets its barn, where there is room for one.
  if (data.version < 10) placeHall(state);
  // Everyone starts such a day at home, wherever their loads go.
  if (data.version < 11) for (const v of state.villagers) if (v.task?.type === 'gather') {
    const [x, y] = homeDoor(state, v);
    v.task.from = { x, y };
    v.task.door = undefined;
  }
  // After the barn and the sign are in place, so none lands on them.
  if (oldLand) placeHiddenPlaces(state);
  state.places = state.places.filter((p) => placeDef(p.kind));
  if (data.version < 14) {
    placeNeighbours(state);
    for (const n of state.neighbours) n.foundOn = state.day;
  }
  // The size of a village's ground arrived without a save-version bump.
  settleGround(state);
  // Villages found before they were drawn still have trees on their ground.
  clearVillageGround(state);
  // Before version 15 houses did not age: every one is taken as sound on the day the save is loaded.
  if (data.version < 15) for (const b of state.buildings) if (b.kind === 'house' && b.done) b.repairedOn = state.day;
  // Before version 17 a path made its own bridge over a river.
  if (data.version < 17) bridgeOldPaths(state);
  dropUnknownGoals(state);
  // Before version 13 the planting goal counted every planted tree; now only those planted since it began.
  if (data.version < 13) for (const g of state.goals.active) if (g.id === 'plantTrees') g.baseline = 0;
  // Lines of news arrived without a kind, and without a save-version bump.
  for (const e of state.log) e.kind ??= oldLogKind(e);
  // Widows were not recorded before: a mother with no husband is one. Births need a husband, so nobody else is caught; a widow with no children left no trace and loads as unmarried.
  const mothers = new Set(state.villagers.map((v) => v.motherId));
  for (const v of state.villagers) if (v.spouseId === undefined && mothers.has(v.id)) v.widowed = true;
  // The cellar's quality arrived without a save-version bump: wine already in store is judged once, by the vines worked now.
  if ((state.products.wine ?? 0) > 0) state.wineQuality ??= vineQuality(state);
  judgePreparedWine(state);
  importStrolls(state, data.strolls ?? []);
  reopenUnendedDay(state);
  // A thatched house with a porch now stands further back: nobody is left waiting, or sent, where it stands.
  for (const b of state.buildings) if (b.kind === 'house' && porchSetback(b.house)) endOrdersInside(state, b, 'the house');
  return state;
}
