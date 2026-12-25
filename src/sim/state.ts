import type { VisitorRemark } from './visitors';
import type { RegionalState } from './regional';
import type { HungarianStyle } from './regionalStyles';
import balance from './balance.json';
import start from './start.json';
import { addBuilding, addPlot, markPlot, plotHousePose } from './building';
import { drawPath } from './paths';
import type { FameRecord } from './fame';
import type { PrizeResult } from './prize';
import { sexOf } from './names';
import { generateNodes, type GameNode, type NodeKind } from './nodes';
import { REGIONS, mapDimensionsFor, regionIndexFor, terrainStyleFor, type NewGameOptions } from './newGame';
import { generateNeighbours, unplaced } from './neighbours';
import { placeNeighbours } from './neighbourSites';
import { placeHiddenPlaces } from './places';
import { placeEntranceSign } from './sign';
import { generateMap, type Building, type BuildingKind, type GameMap, type Plot } from './map';
import { settleTier, takePresent } from './progression';
import { emptyExplored, revealVillage } from './fog';
import { fillGoals, newGoals } from './goals';
import { planVillage, type VillagePlan } from './villagePlan';
import { newProgression, type ProgressionState } from './progression';

export const RESOURCES = ['food', 'wood', 'reed', 'clay', 'stone', 'coins', 'cloth'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;

export type Culture = 'hungarian' | 'romanian' | 'roma' | 'saxon';
/** What a neighbouring village is known for, and usually has plenty of. */
export type Specialty = 'food' | 'wood' | 'reed' | 'clay' | 'stone' | 'cloth';
export type Personality = 'proud' | 'busy' | 'thrifty' | 'welcoming' | 'quiet';
export type NeighbourSize = 'small' | 'middling' | 'large';

/** What a neighbouring village is like (see `neighbours.ts`). */
export interface NeighbourProfile {
  name: string;
  culture: Culture;
  specialty: Specialty;
  personality: Personality;
  size: NeighbourSize;
}

/** A computer-run village on the map (see `neighbourSites.ts`). */
export interface Neighbour extends NeighbourProfile {
  x: number;
  y: number;
  /** How far its ground reaches: nothing of yours is built or planted on it (see `balance.neighbours.radius`). */
  radius: number;
  /** The day a villager found it; until then it is unknown. */
  foundOn?: number;
  /** 0 to 100 (see `friendship.ts`); unset is 0. */
  friendship?: number;
  /** The day of the last dealing with it. */
  lastDealOn?: number;
  /** The last few things you did that it remembers. */
  memory?: { day: number; text: string }[];
  /** The day it last sent food. */
  lastGiftOn?: number;
  /** The road or bridge built together (see `jointProject.ts`). */
  road?: { kind: 'road' | 'bridge'; builtOn: number };
}
export type AgeGroup = 'child' | 'adult' | 'elder';

export const JOBS = [
  'farmer', 'fisher', 'woodcutter', 'miner', 'gatherer', 'reedCutter', 'clayDigger', 'builder', 'spinner', 'shepherd', 'woolSpinner', 'embroiderer', 'musician', 'smith', 'miller', 'baker', 'milker', 'cheesemaker', 'vintner', 'saltBoiler', 'pondKeeper', 'carver', 'fruitGrower', 'distiller', 'idle',
] as const;
export type Job = (typeof JOBS)[number];
export type WorkJob = Exclude<Job, 'idle'>;

export interface Family {
  id: number;
  surname: string;
  culture: Culture;
  /** A Hungarian family's regional style, when it brought one from elsewhere; else the land's (see `regionalStyles.ts`). */
  style?: HungarianStyle;
  trade: WorkJob[];
  color: string;
  /** The family's know-how in its trade (0..maxSkill); passed on to children. */
  tradeSkill: number;
  joinedOnDay: number;
  leftOnDay?: number;
  /** The way their cart drove when they moved away (see `departures.ts`). */
  leftRoute?: [number, number][];
  cold: boolean;
  hungry: boolean;
  /** Days in a row this family has been cold or hungry. */
  hardshipDays: number;
  /** Until this day the family is sore about a refused wish. */
  grievanceUntilDay?: number;
  /** Set while a newly arrived family has no house. */
  waitingSinceDay?: number;
  /** Set when the family's last member died or married out (leftOnDay is set too). */
  lineEnded?: boolean;
  /** Set when the family left a house of its own behind (false/unset: it never had one). */
  leftHouse?: boolean;
  /** Set once a season summary has told of the family leaving or its line ending. */
  departureTold?: boolean;
}

export interface FamilyCandidate {
  surname: string;
  culture: Culture;
  /** Hungarians only: their regional style, and the neighbouring village they come from if any. */
  style?: HungarianStyle;
  from?: string;
  trade: WorkJob[];
  tradeSkill: number;
  color: string;
  members: { name: string; age: number; sex?: 'f' | 'm' }[];
}

/** The card that tells how a festival went. */
export interface FestivalResultCard {
  held: boolean;
  score: number;
  problems: string[];
  /**
   * `bread` loaves eaten, worth `breadPoints` of the `feast` points; `embroidery` pieces shown, worth `embroideryPoints`
   * of the `decor` points. Absent in results saved before they were kept.
   */
  parts: { feast: number; music: number; houses: number; decor?: number; warmth?: number; fame?: number; bread?: number; breadPoints?: number; embroidery?: number; embroideryPoints?: number; press?: number };
  tier?: number;
  /** Which festival it was; a result saved before the calendar has none (the harvest festival). */
  id?: string;
  /** What the festival was called when it was held; absent in older saves. */
  name?: string;
  /** Renown the festival paid. */
  renown?: number;
  /** Days every family feels the joy of it. */
  joyDays?: number;
  /** This festival brought the newcomer offer. */
  offered?: boolean;
  /** The lines told of it; absent in results saved before they were kept. */
  stories?: string[];
  /** What visitors from neighbouring villages said of the place; absent when none came. */
  visitors?: VisitorRemark[];
}

export interface FestivalState {
  /** Food set aside for the feast. */
  feast: number;
  /** The festival result waiting to be read. */
  result?: FestivalResultCard;
  /** Results of festivals held while `result` was unread, oldest first. */
  later?: FestivalResultCard[];
  offer?: { candidates: FamilyCandidate[]; picks: number };
  last?: { day: number; score: number };
  /** Every festival the village held, or failed to hold, in order. */
  history?: { id: string; day: number; held: boolean; score: number; choices?: string[]; singers?: number[] }[];
  /** The next festival of the calendar and the day it falls on. */
  next?: { id: string; day: number };
  /** How many festivals the village has held; counts towards the tiers of the Know-how tree. */
  held?: number;
  /** Preparation choices made for a festival, by festival id; spent already, refunded if undone or the festival is cancelled. */
  prepared?: Record<string, string[]>;
  /** What each prepared choice cost, by festival and choice id, so it is refunded as paid even if the data changes; absent in older saves. */
  paid?: Record<string, Record<string, Partial<Record<string, number>>>>;
  /** The quality of the wine each prepared choice spent, so it is refunded and judged as it was. */
  paidWine?: Record<string, Record<string, number>>;
  /** The same for the quality of the other goods it spent (see `craft.ts`), by product. */
  paidCraft?: Record<string, Record<string, Record<string, number>>>;
  /** Families feel the last festival's joy until this day. */
  joyUntilDay?: number;
  /** Extra music points for one coming festival (a hired band); lapses after its day. */
  musicBonus?: { id: string; day: number; points: number };
}

/** What a line of news is about: the News menu picks its icon and how strongly to show it from this. */
export type LogKind = 'birth' | 'death' | 'love' | 'people' | 'warning' | 'festival' | 'event' | 'place' | 'renown' | 'fame' | 'learned' | 'growth' | 'house' | 'work';

export interface LogEntry {
  day: number;
  text: string;
  /** Missing on lines from old saves that nothing recognises (see `oldNews.ts`). */
  kind?: LogKind;
  /** Marked moments that belong in the village chronicle. */
  chronicle?: boolean;
  /** What several lines of one day are all about (an event's title, a festival's name), so they are told together. */
  topic?: string;
  /** The person a line opens with, when others may have the same thing to say that day. */
  who?: string;
}

export type Decision = { id: number; type: 'comingOfAge'; villagerId: number; wish: WorkJob };

export interface SeasonSummary {
  year: number;
  season: string;
  food: number;
  wood: number;
  stone: number;
  people: number;
  peopleChange: number;
  next: string;
  story: string;
  /** Set when the woodcutters are using up the forest in reach. */
  forest?: string;
  /** How the winter evenings at the fonó went, told in spring. */
  fono?: string;
  /** Set when the village grew into a new tier since the last summary. */
  tier?: string;
  /** Who won the prettiest-village prize, told in autumn. */
  prize?: string;
  /** Which neighbours had a good or bad harvest, told in autumn. */
  neighbours?: string;
}

export interface DayReport {
  eaten: number;
  burned: number;
  spoiled: number;
}

/** Where someone stood when sent to work from a spot the player moved them to, so they walk to the work from there. */
export interface Lead {
  x: number;
  y: number;
  /** The day and fraction of it when the order was given. */
  day: number;
  at: number;
}

/** What a villager has been ordered to do by hand. It takes them off their job until it is done. */
export type Task =
  | {
      type: 'gather';
      nodeId: number;
      kind: NodeKind;
      /** Where the node stood, to look for the next one from when it runs out. */
      x: number;
      y: number;
      /** Which part of the round trip they are on: walking out to the node, working it, or carrying a load home. */
      leg: 'out' | 'work' | 'back';
      /** How far along the walk they are (0..1) while on the way out or back. */
      legT: number;
      /** Where the walk out starts when that is not their door: where they were when ordered, or the node they have just left. */
      from?: { x: number; y: number };
      /** The door this trip's load goes to: chosen when they turn back, so a new storehouse never makes anyone jump. */
      door?: [number, number];
      /** Where they were when the working day ended, from where the view walks them home for the night. Cleared at dawn. */
      dusk?: { x: number; y: number };
      /** Set when they are carrying their last load home: why they stop once it is delivered. */
      ending?: string;
      previousJob: Job;
    }
  | { type: 'build'; buildingId: number; previousJob: Job; lead?: Lead }
  | {
      type: 'go';
      /** Where they were sent, and where they set out from. */
      x: number;
      y: number;
      fromX: number;
      fromY: number;
      /** The way round whatever is in the way, from where they set out to where they were sent, when it is not a straight line. */
      path?: [number, number][];
      /** How far along the walk they are at the start of the day (0..1); they stay once they arrive. */
      walked: number;
      /** The hidden place they were sent to look at; reaching it opens its card. */
      placeId?: number;
      previousJob: Job;
    };

/** The jobs whose day is played live, load by load (see `rounds.ts`). */
export type RoundJob = 'woodcutter' | 'farmer' | 'fisher' | 'reedCutter' | 'clayDigger' | 'miner' | 'gatherer';

/** Where a worker who carries their work in is in their present trip. */
export interface Round {
  job: RoundJob;
  /** Walking out to the work, working, carrying a load in, or finished for the day. */
  leg: 'out' | 'work' | 'back' | 'done';
  /** How far along the walk they are (0..1) while on the way out or back. */
  t: number;
  /** The spot they work (or, once finished, stand) at. */
  at: [number, number];
  /** Where the walk out started. */
  from?: [number, number];
  /** Where this load is being carried to. */
  door?: [number, number];
  /** The tree a woodcutter is on. */
  nodeId?: number;
  /** Where they were when the working day ended, from where the view walks them home. */
  dusk?: { x: number; y: number };
}

/** A builder out paving: the walk from `from` to `to`, `t` of the way (0..1); once there they keep to the end of what is laid. */
export interface Paving {
  from: [number, number];
  to: [number, number];
  t: number;
}

export interface Villager {
  paving?: Paving;
  id: number;
  familyId: number;
  name: string;
  age: number;
  job: Job;
  /** A direct order from the player, if any. */
  task?: Task;
  /** What they are holding from gathering: it goes into the village's stores when they reach the house. */
  /** `hut` is how much of it came from a job's round, which does not count as gathered by hand. */
  carrying?: { resource: Resource; amount: number; hut?: number };
  /** The trip a woodcutter or farmer is on today. */
  round?: Round;
  /** What their rounds have already taken of a day's share, so it is not paid twice. */
  harvest?: { day: number; job: RoundJob; amount: number; /** The same day's takings in jobs held before this one. */ earlier?: Partial<Record<RoundJob, number>> };
  /** Where they stood when a walk order ended, so they walk back to their routine from there instead of jumping. */
  lead?: Lead;
  /** Where an idle villager, or a builder with no site to work, waits: beside the building they last finished. Cleared by any new order or chosen job, or when a new building covers it. */
  stay?: { x: number; y: number };
  /** Where they camped last night, too far off to go home: today starts there. Missing when they slept at home. */
  camp?: { x: number; y: number };
  /** Where they camp tonight, once dark has fallen (`GameState.campsOn`). */
  tent?: { x: number; y: number };
  skills: Partial<Record<WorkJob, number>>;
  /** Stored for people born in the game; older saves fall back to the given name. */
  sex?: 'f' | 'm';
  spouseId?: number;
  /** Lost a husband or wife and has not married again: they dress in dark clothes. */
  widowed?: boolean;
  /** Courting since the winter spinning evenings; they marry in spring. */
  betrothedId?: number;
  betrothedOnDay?: number;
  /** The family a married-in bride was born into, so kin never court. */
  bornInto?: number;
  /** Birth families of this villager and their mother, so close kin never court. */
  lineage?: number[];
  /** 1 for the founders; a child is one more than its parents' latest. Missing means 1. */
  generation?: number;
  /** A mother stays with her young children. */
  motherId?: number;
}

/** How much the neighbouring villages compete (see `competition.ts`). */
export type Competition = 'off' | 'friendly' | 'ambitious';

export interface GameState {
  /** Days this winter on which some family was cold or hungry. */
  hardWinterDays?: number;
  /** A Saxon village works faster until this day, after a hard winter. */
  recoveryUntilDay?: number;
  villageName: string;
  /** One of the regions the village can lie in; never a real village. */
  location: string;
  /** The region whose yields and winters apply (`folkRegions.ts`). Unset in saves from before them, which play on as they did. */
  folkRegion?: string;
  neighbours: Neighbour[];
  day: number;
  /** How far through today (0..1) the villagers' work has been played out. Live gathering runs up to here; a new day starts it at 0. */
  dayClock: number;
  /** The day whose night's camps are settled: from dark on, nothing the player changes moves anyone in or out of a tent. */
  campsOn?: number;
  resources: Resources;
  /** Stocks of the products made by workshops (see `workshops.ts`); only ids in `balance.products`. */
  products: Record<string, number>;
  /** Average quality (0..1) of the wine in store (see `vintage.ts`); unset until any is made. */
  wineQuality?: number;
  /** Average quality (0..1) of each finished product in store (see `craft.ts`); missing is ordinary. */
  craft?: Record<string, number>;
  /** Fame of each finished product (see `fame.ts`). */
  fame: Record<string, FameRecord>;
  families: Family[];
  villagers: Villager[];
  map: GameMap;
  plots: Plot[];
  buildings: Building[];
  /** The fog of war: one 0/1 flag per cell of the map's fog lattice (see `fog.ts`), 1 once a villager has seen it. */
  explored: number[];
  /** Foot-path wear (see `wear.ts`): the worn cells of a coarse sampling lattice, by `cx,cy` cell, as 0..1. Sparse, so a save holds only the marks. */
  wear: Record<string, number>;
  /** The hidden places of the land (see `places.ts`), found or not. */
  places: Place[];
  /** Rumours, finds and results the screen has not yet told the player. */
  news: string[];
  /** Finite trees, stones and bushes to gather from. */
  nodes: GameNode[];
  /** Lifetime amounts villagers have gathered by hand, which unlock buildings. */
  gathered: Partial<Record<Resource, number>>;
  /** How many of each building the villagers have finished building (the starting village does not count). */
  built: Partial<Record<BuildingKind, number>>;
  nextId: number;
  rngSeed: number;
  log: LogEntry[];
  decisions: Decision[];
  settings: { cozy: boolean; competition: Competition };
  summary?: SeasonSummary;
  /** The last judging of the prettiest village (see `prize.ts`). Absent until the first. */
  prize?: PrizeResult;
  /** People at the start of the current season, for the summary. */
  seasonStartPeople: number;
  lastDay?: DayReport;
  /** The year of the last winter in which the player was told that stored products were being eaten. */
  storesEatenYear?: number;
  festival: FestivalState;
  /** This winter's Luca's chair: pieces made, and who is making it. */
  lucaChair?: { year: number; pieces: number; workerId?: number };
  /** Where the village stands in the Know-how tree: the tier reached and the nodes learned. */
  progression: ProgressionState;
  /** Reward resource earned from goals, festivals and deeds; never lost. Spent in the Know-how tree. */
  renown: number;
  /** Short-term goals: what the village is working towards now and what it has done. */
  goals: GoalsState;
  /** The winter spinning house: whether it is warm, and how the winter evenings have gone. */
  fono: FonoState;
  identity?: Culture;
  /** Neighbours the village has lent a hand in the last year: their people hear well of it (see `welcoming.ts`). */
  helped?: { day: number; culture: Culture; name: string }[];
  /** What is under way between the village and its neighbours (see `regional.ts`). */
  regional?: RegionalState;
  /** A Hungarian identity claimed for one regional style ("a Székely village"). */
  identityStyle?: HungarianStyle;
  market?: import('./market').MarketState;
  /** Levels bought with coins at market day: better seed (farmers' yield) and tools (every worker's speed). */
  purchases?: { seed: number; tools: number };
  /** A family asking to settle in a free house, waiting for the player's answer. */
  settlers?: FamilyCandidate;
  /** Seasonal events: the open card, what has been answered, and workers lent out. */
  events: EventsState;
}

/** Something to find out in the land; what it is comes from `places.json`. */
export interface Place {
  id: number;
  kind: string;
  x: number;
  y: number;
  /** The day someone first saw it. */
  seenOn?: number;
  /** The day the village heard of it. */
  rumouredOn?: number;
  /** The day its card was answered: nothing more to find there. */
  visitedOn?: number;
  /** No way there was found when this path (its id) was the newest; a new one (with a bridge, perhaps) is worth another look. */
  cutOff?: number;
  /** A passing place is gone from this day on. */
  leavesOn?: number;
}

export interface EventsState {
  /** The event card waiting for the player's answer; `placeId` and `villagerId` when someone reached a hidden place. */
  pending?: { id: string; day: number; placeId?: number; villagerId?: number };
  history: { id: string; day: number; option: number }[];
  /** The season (days / daysPerSeason) whose event days have been drawn, and those still to come, earliest first. */
  scheduledSeason?: number;
  days: number[];
  /** Workers away on an errand, who return to `job` on day `until`, and to the order they had been given by hand. A bride who had no job takes up her husband's trade when back (`joinTrade`). */
  away: { villagerId: number; job: Job; until: number; order?: { type: 'node' | 'building'; id: number }; joinTrade?: boolean; gone?: boolean }[];
}

export interface Goal {
  /** The id of the template in goals.json it was made from. */
  id: string;
  kind: 'stockpile' | 'build' | 'people' | 'festival' | 'land' | 'product';
  /** The goal as the player reads it, target filled in. */
  text: string;
  target: number;
  /** Renown for completing it. */
  reward: number;
  startDay: number;
  /** What the counted thing stood at when the goal began, for goals about "more". */
  baseline: number;
  /** The day it lapses with no penalty, if it does. */
  endsOn?: number;
  /** For a festival goal: the festival it is about. */
  festival?: string;
}

export interface GoalNotice {
  id: string;
  text: string;
  reward: number;
  /** An ambition: celebrated bigger. */
  big?: boolean;
}

export interface GoalsState {
  active: Goal[];
  /** Ids of the goals done so far, once for each time. */
  completed: string[];
  /** The year each goal was last completed in; it is offered again from the next. */
  doneYear: Record<string, number>;
  /** Completed goals the screen has not yet celebrated. */
  notices: GoalNotice[];
  /** Long optional goals: the one pinned to the strip, the ones achieved, and whether the village has ever traded. */
  ambitions: {
    pinned?: string;
    completed: string[];
    traded: boolean;
    /** The day the market first opened: trade is only refused once it has been on offer. */
    marketSince?: number;
    /** The most generations of one family ever seen living here. */
    generations?: number;
  };
}

export interface FonoState {
  /** Whether the fonó was heated on the last winter day (set when the wood is burned). */
  warm: boolean;
  /** Winter evenings held so far this winter. */
  evenings: number;
  /** Total attendance and young attendance over those evenings. */
  attendance: number;
  youngAttendance: number;
  /** Ids of villagers who got engaged this winter after meeting at the fonó. */
  metThere: number[];
  /** Who told the tale on the first evening of the winter, for the spring summary. */
  tellerId?: number;
  /** The tale and song of the first evening, told again in the spring summary. */
  tale?: string;
  song?: string;
}

export function emptyFono(): FonoState {
  return { warm: false, evenings: 0, attendance: 0, youngAttendance: 0, metThere: [] };
}

export function ageGroupOf(v: { age: number }): AgeGroup {
  if (v.age < balance.comingOfAgeYears) return 'child';
  if (v.age >= balance.elderFromYears) return 'elder';
  return 'adult';
}

/** Where the village lies, from the game's seed: one of the regions. */
export function villageLocation(seed: number, region?: number): string {
  return REGIONS[regionIndexFor(seed, region)];
}

/** How many freshly generated games are kept, by their arguments. A new game is a pure function of them. */
const NEW_GAME_CACHE_SIZE = 8;
const newGameCache = new Map<string, GameState>();

/** Forgets the cached new games, so the next `createInitialState` generates its world afresh. */
export function clearNewGameCache(): void {
  newGameCache.clear();
}

/**
 * A new game: the bare start of one family of three in one house, whose culture comes from the seed.
 * `'village'` is the old four-family village with fields and a woodcutter's hut, kept for tests.
 *
 * Generating the world takes a few hundred milliseconds, and the same arguments always give the same game, so the last few are
 * kept and each call returns its own deep copy: callers change the state in place, and the kept original stays pristine.
 */
export function createInitialState(
  seed = 1,
  villageName = start.defaultVillageName,
  kind: 'bare' | 'village' = 'bare',
  options: NewGameOptions = {},
): GameState {
  const key = JSON.stringify([seed, villageName, kind, options]);
  let original = newGameCache.get(key);
  if (original) {
    // Most recently used last, so the oldest is the one dropped.
    newGameCache.delete(key);
  } else {
    original = generateInitialState(seed, villageName, kind, options);
    if (newGameCache.size >= NEW_GAME_CACHE_SIZE) newGameCache.delete(newGameCache.keys().next().value!);
  }
  newGameCache.set(key, original);
  return structuredClone(original);
}

function generateInitialState(seed: number, villageName: string, kind: 'bare' | 'village', options: NewGameOptions): GameState {
  const setup = kind === 'village' ? start.village : start;
  // A new game plans its village from the seed; the test village keeps its old fixed layout.
  const size = mapDimensionsFor(options);
  const plan = kind === 'bare' ? planVillage(seed, size.width, size.height) : undefined;
  const founders = [...start.families, start.saxonFamily];
  const chosen = options.culture && founders.find((f) => f.culture === options.culture);
  const families = kind === 'village' ? setup.families : [chosen || setup.families[(Math.abs(seed) + setup.families.length - 1) % setup.families.length]];
  const map0 = generateMap(seed, plan?.clearing, terrainStyleFor(seed, options), size);
  const state: GameState = {
    villageName,
    location: villageLocation(seed, options.region),
    folkRegion: villageLocation(seed, options.region),
    neighbours: generateNeighbours(seed, villageLocation(seed, options.region)).map(unplaced),
    day: 0,
    dayClock: 0,
    resources: { ...setup.resources },
    products: {},
    fame: {},
    families: [],
    villagers: [],
    map: map0,
    plots: [],
    buildings: [],
    explored: emptyExplored(map0),
    wear: {},
    places: [],
    news: [],
    nodes: [],
    gathered: {},
    built: {},
    nextId: 1,
    rngSeed: seed,
    log: [],
    decisions: [],
    settings: { cozy: options.cozy ?? false, competition: options.competition ?? 'friendly' },
    seasonStartPeople: 0,
    festival: { feast: 0, held: 0, history: [] },
    renown: 0,
    progression: newProgression(),
    goals: newGoals(),
    events: { history: [], days: [], away: [] },
    fono: emptyFono(),
  };
  for (const f of families) {
    const family: Family = {
      id: state.nextId++,
      surname: f.surname,
      culture: f.culture as Culture,
      trade: [...f.trade] as WorkJob[],
      color: f.color,
      tradeSkill: balance.work.foundingTradeSkill,
      joinedOnDay: 0,
      cold: false,
      hungry: false,
      hardshipDays: 0,
    };
    state.families.push(family);
    for (const m of f.members) {
      state.villagers.push({
        id: state.nextId++,
        familyId: family.id,
        name: m.name,
        age: m.age,
        job: m.job as Job,
        skills: Object.fromEntries(tradeJobs(family).map((t) => [t, family.tradeSkill])),
      });
    }
  }
  for (const f of state.families) marryFoundingCouple(state, f.id);
  // The village is laid out on open ground, then the fog closes over everything but its surroundings.
  state.explored.fill(1);
  if (plan) layOutPlannedVillage(state, plan);
  else layOutStartingVillage(state, start.village.layout);
  const home = state.buildings.find((b) => b.kind === 'house');
  state.nodes = generateNodes(state.map, seed, home && [home.x, home.y], [...state.plots, ...state.buildings]);
  state.explored.fill(0);
  revealVillage(state);
  takePresent(state);
  settleTier(state);
  state.seasonStartPeople = state.villagers.length;
  fillGoals(state);
  // Last, so it shifts no other ids.
  placeEntranceSign(state);
  placeHiddenPlaces(state);
  // The test village has traded with its neighbours for years and leaves them off the map; a new one has yet to find them.
  if (kind === 'bare') placeNeighbours(state);
  else for (const n of state.neighbours) n.foundOn = 0;
  return state;
}

/** A family's first two members are its married couple, if they are a grown woman and man. */
export function marryFoundingCouple(state: GameState, familyId: number): void {
  const [a, b] = state.villagers.filter((v) => v.familyId === familyId);
  if (!a || !b || ageGroupOf(a) === 'child' || ageGroupOf(b) === 'child') return;
  if (sexOf(a) === sexOf(b)) return;
  a.spouseId = b.id;
  b.spouseId = a.id;
  const mother = sexOf(a) === 'f' ? a : b;
  for (const c of state.villagers) {
    if (c.familyId === familyId && ageGroupOf(c) === 'child') c.motherId ??= mother.id;
  }
}

export interface StartLayout {
  street: { y: number; fromX: number; toX: number };
  firstPlotX: number;
  fields: number[][];
  woodcutterHut: number[] | null;
}

/**
 * Lays out a new game's planned village: its path, the family's plot and house, the barn, and the empty plots.
 * A plan the map refuses is a bug in the planner, so it throws rather than leave something out.
 */
export function layOutPlannedVillage(state: GameState, plan: VillagePlan): void {
  const must = (refusal: string | null, what: string) => {
    if (refusal) throw new Error(`Village plan: ${what}: ${refusal}`);
  };
  must(drawPath(state, plan.path), 'path');
  const pathId = state.map.paths[state.map.paths.length - 1].id;
  const at = (p: { x: number; y: number }) => `${p.x},${p.y}`;
  must(addPlot(state, plan.home, pathId), `home plot at ${at(plan.home)}`);
  const home = state.plots[state.plots.length - 1];
  addBuilding(state, 'house', plotHousePose(home, 'house'), { done: true, familyId: state.families[0].id, house: plan.house });
  addBuilding(state, 'villageHall', plan.hall, { done: true, paid: {} });
  for (const plot of plan.emptyPlots) must(addPlot(state, plot, pathId), `empty plot at ${at(plot)}`);
}

/** Lays out the old four-family village from start.json. */
export function layOutStartingVillage(state: GameState, L: StartLayout): void {
  drawPath(state, [[L.street.fromX + 0.5, L.street.y + 0.5], [L.street.toX + 0.5, L.street.y + 0.5]]);
  state.families.forEach((f, i) => {
    const x = L.firstPlotX + i * 2;
    const refusal = markPlot(state, x + 0.5, L.street.y - 0.5);
    if (refusal) throw new Error(`Starting layout: plot at ${x + 0.5},${L.street.y - 0.5}: ${refusal}`);
    const plot = state.plots[state.plots.length - 1];
    addBuilding(state, 'house', plotHousePose(plot, 'house'), { done: true, familyId: f.id });
  });
  // The layout names the unit square each building stands in, by its top-left corner.
  for (const [x, y] of L.fields) addBuilding(state, 'field', { x: x + 1.5, y: y + 1.5, rot: 0 }, { done: true });
  if (L.woodcutterHut) addBuilding(state, 'woodcutterHut', { x: L.woodcutterHut[0] + 0.5, y: L.woodcutterHut[1] + 0.5, rot: 0 }, { done: true });
}

/** The jobs that are a family's trade: a spinner family's covers wool spinning too, which is work all year. */
export function tradeJobs(family: Family): WorkJob[] {
  return family.trade.includes('spinner') ? [...family.trade, 'woolSpinner'] : family.trade;
}

export function familyOf(state: GameState, v: Villager): Family {
  const f = state.families.find((x) => x.id === v.familyId);
  if (!f) throw new Error(`Villager ${v.id} has no family ${v.familyId}`);
  return f;
}

export function activeFamilies(state: GameState): Family[] {
  return state.families.filter((f) => f.leftOnDay === undefined);
}

export function addLog(state: GameState, kind: LogKind, text: string, more: Pick<LogEntry, 'chronicle' | 'topic' | 'who'> = {}): void {
  state.log.push({ day: state.day, kind, text, ...more });
}

/**
 * Which generation of their family line someone is (founders are 1). Babies record it at birth; for anyone born
 * before that was kept it is read from who their mother is (a mother no longer here counts as one generation).
 */
export function generationOf(state: Pick<GameState, 'villagers'>, v: Villager, seen: ReadonlySet<number> = new Set()): number {
  // `seen` guards against a damaged save in which a line loops back on itself.
  if (v.motherId === undefined || seen.has(v.id)) return v.generation ?? 1;
  const line = new Set(seen).add(v.id);
  const mother = state.villagers.find((x) => x.id === v.motherId);
  let parent = mother ? generationOf(state, mother, line) : 1;
  // A recorded generation already counted the father; without one, he is read the same way.
  if (v.generation === undefined && mother) {
    const father = state.villagers.find((x) => x.id === mother.spouseId);
    // Men stay in their family, so the father is of the child's birth family; a husband she married later is not.
    if (father && father.familyId === (v.bornInto ?? v.familyId)) parent = Math.max(parent, generationOf(state, father, line));
  }
  return Math.max(v.generation ?? 1, parent + 1);
}

/** The old four-family village with fields and a woodcutter's hut: a busy start for tests of the wider game. */
export function createFullVillage(seed = 1, villageName = start.defaultVillageName, options: NewGameOptions = {}): GameState {
  return createInitialState(seed, villageName, 'village', options);
}
