/**
 * A scripted player for the milestone timing test (`pacing.test.ts`): a sensible opening from the bare start, with no view.
 * It gives orders by hand, builds what unlocks (a field, a woodcutter's hut, a quarry, a storehouse, more houses), staffs jobs, welcomes settlers and sets
 * a feast aside, and records the day of every reward on the way.
 */
import { openSites, plotUnbuilt } from '../sites';
import balance from '../balance.json';
import { pathSamples } from '../paths';
import { buildingCost, startPlot, canAfford, plotBuilt, plotHousePose, storageCap } from '../building';
import { calendarOf } from '../calendar';
import { applyCommand } from '../commands';
import { foundNeighbours } from '../neighbourSites';
import { villageCentre } from '../orders';
import { BUILDING_SPECS, type BuildingKind } from '../map';
import { activeFamilies, createInitialState, type GameState, type WorkJob } from '../state';
import { eventById } from '../events';
import { festivalWarnings } from '../festival';
import { advanceDay } from '../tick';
import { UNLOCK_NAMES, isUnlocked, unlockedList } from '../unlocks';
import { NODES, nodeState } from '../progression';
import { winterWoodNeed } from '../winter';
import { findPose } from './testPose';

export type RewardKind = 'unlock' | 'built' | 'family' | 'festival' | 'market' | 'season' | 'life' | 'goal' | 'event';

export interface TimelineEvent {
  day: number;
  kind: RewardKind;
  event: string;
}

export interface Gap {
  after: string;
  minutes: number;
}

/** Real minutes at 1x speed from the start of the game to the start of `day`. */
export const minuteOf = (day: number): number => (day * balance.secondsPerDay) / 60;

/** The real minutes between one reward and the next, starting from the beginning of the game. */
export function gapsInMinutes(timeline: readonly Pick<TimelineEvent, 'day' | 'event'>[]): Gap[] {
  const gaps: Gap[] = [];
  let [prevDay, prev] = [0, 'start'];
  for (const e of timeline) {
    gaps.push({ after: prev, minutes: minuteOf(e.day - prevDay) });
    [prevDay, prev] = [e.day, e.event];
  }
  return gaps;
}

/** One line per reward: the day, the real minute at 1x and what happened, with the gap since the last one. */
export function timelineText(timeline: readonly Pick<TimelineEvent, 'day' | 'event'>[]): string {
  let prev = 0;
  return timeline
    .map((e) => {
      const line = `day ${String(e.day).padStart(4)}  min ${minuteOf(e.day).toFixed(0).padStart(5)}  (+${minuteOf(e.day - prev).toFixed(0)})  ${e.event}`;
      prev = e.day;
      return line;
    })
    .join('\n');
}

export interface Opening {
  timeline: TimelineEvent[];
  state: GameState;
  /** Nobody left and no family was ever warned of leaving from cold or hunger. */
  survived: boolean;
  /** Days some family was cold. */
  coldDays: number;
}

/** Jobs to staff once their building stands, in order: firewood first, as the fields would take every hand. */
const STAFF: { building: BuildingKind; job: WorkJob }[] = [
  { building: 'woodcutterHut', job: 'woodcutter' },
  { building: 'field', job: 'farmer' },
  { building: 'quarry', job: 'miner' },
  { building: 'gatherersHut', job: 'gatherer' },
  { building: 'reedBed', job: 'reedCutter' },
  { building: 'clayPit', job: 'clayDigger' },
  { building: 'green', job: 'musician' },
];

/** What the player puts up once it is unlocked and affordable, how many at most, and the stock to keep back for it. */
const BUILD_PLAN: { kind: BuildingKind; max: number }[] = [
  { kind: 'field', max: 1 },
  { kind: 'woodcutterHut', max: 1 },
  { kind: 'quarry', max: 1 },
  { kind: 'gatherersHut', max: 1 },
  { kind: 'house', max: 4 },
  { kind: 'storehouse', max: 1 },
  { kind: 'reedBed', max: 1 },
  { kind: 'clayPit', max: 1 },
  { kind: 'green', max: 1 },
];

/** Wood the village keeps back for the winter, so building never leaves it cold. Huts that bring wood in are exempt, and so is
 * the opening pair the starting store is meant for (the first field and the second house), with winter still half a year off. */
const reserve = (s: GameState, kind: BuildingKind) =>
  kind === 'woodcutterHut' || ((kind === 'field' || kind === 'house') && s.buildings.filter((b) => b.kind === kind).length < (kind === 'house' ? 2 : 1)) ? 0 : winterWoodNeed(s) + 20;

const affordable = (s: GameState, kind: BuildingKind) => canAfford(s, buildingCost(kind)) && s.resources.wood - (buildingCost(kind).wood ?? 0) >= reserve(s, kind);

function place(s: GameState, kind: BuildingKind): void {
  const have = s.buildings.filter((b) => b.kind === kind).length;
  const plan = BUILD_PLAN.find((p) => p.kind === kind)!;
  const max = kind === 'field' ? 1 + Math.floor(activeFamilies(s).length / 2) : plan.max;
  if (have >= max || s.buildings.some((b) => !b.done && b.kind === kind)) return;
  if (BUILDING_SPECS[kind].rule === 'plot' && s.buildings.some((b) => b.kind === 'house' && !b.done)) return;
  if (!affordable(s, kind) || s.day % 3 !== 0) return;
  const house = s.buildings.find((b) => b.kind === 'house')!;
  // A pose that looks free can still be refused once snapped to the street: skip it and take the next nearest.
  const tried: [number, number][] = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    // A quarry and a woodcutter's hut fit anywhere open, but are only worth building by what they work.
    const by = { quarry: 'outcrop', woodcutterHut: 'tree' }[kind as string];
    const worked = by ? s.nodes.filter((n) => n.kind === by).sort((a, b) => Math.hypot(a.x - house.x, a.y - house.y) - Math.hypot(b.x - house.x, b.y - house.y))[0] : undefined;
    const pose = findPose(s, kind, { near: worked ? [worked.x, worked.y] : [house.x, house.y], step: 1, not: (p) => tried.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 1.5) });
    if (!pose) break;
    if (!applyCommand(s, { type: 'placeBuilding', kind, x: pose.x, y: pose.y, rot: pose.rot })) return;
    tried.push([pose.x, pose.y]);
  }
  if (kind === 'clayPit') scout(s);
  else if (kind === 'green' || kind === 'storehouse') extendStreet(s);
}

/** Draws a new stretch of street from the end of the last one, trying a few headings until one is accepted. */
function extendStreet(s: GameState): void {
  if (!isUnlocked(s, 'street')) return;
  const path = s.map.paths[s.map.paths.length - 1];
  const pts = pathSamples(path);
  for (const ends of [pts.slice().reverse(), pts]) {
    const [ex, ey] = ends[0];
    const [px, py] = ends[Math.min(3, ends.length - 1)];
    const base = Math.atan2(ey - py, ex - px);
    for (let k = 0; k < 24; k++)
      for (const len of [8, 5, 3]) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
        const mid: [number, number] = [ex + Math.cos(a) * len * 0.5, ey + Math.sin(a) * len * 0.5];
        if (!applyCommand(s, { type: 'drawPath', points: [[ex, ey], mid, [ex + Math.cos(a) * len, ey + Math.sin(a) * len]] })) return;
      }
  }
}

/** Sends an idle adult to the clay in the fog to look at it, so a pit can be put there. */
function scout(s: GameState): void {
  const clay = s.map.regions.find((r) => r.kind === 'clay');
  const walker = s.villagers.find((v) => v.age >= 15 && !v.task && v.job === 'idle');
  if (!clay || !walker) return;
  const [x, y] = clay.points[0];
  applyCommand(s, { type: 'orderVillager', villagerId: walker.id, target: { type: 'point', x, y } });
}

/** With no neighbour known, sends someone idle to the nearest one once the first market day has passed by, as a player following the trader's hint would. */
function findNeighbour(s: GameState): void {
  if (s.day < balance.market.daysOfSeason[0] - 1 || foundNeighbours(s).length || s.villagers.some((v) => v.task?.type === 'go')) return;
  const [cx, cy] = villageCentre(s);
  const away = (n: { x: number; y: number }) => Math.hypot(n.x - cx, n.y - cy);
  const [nearest] = [...s.neighbours].sort((a, b) => away(a) - away(b));
  const walker = s.villagers.find((v) => v.age >= 15 && !v.task && v.job === 'idle');
  if (walker) applyCommand(s, { type: 'orderVillager', villagerId: walker.id, target: { type: 'point', x: nearest.x, y: nearest.y } });
}

/** A big feast for the harvest; a modest one for the other festivals, and only while it leaves enough for the winter. */
function setFeast(s: GameState): void {
  const next = s.festival.next?.id;
  applyCommand(s, { type: 'setFeast', amount: Math.floor(s.resources.food / (next === 'harvest' ? 3 : 10)) });
  if (next !== 'harvest' && festivalWarnings(s, next).length) applyCommand(s, { type: 'setFeast', amount: 0 });
}

/** One day of play: orders, builds, jobs and answers. */
function playDay(s: GameState): void {
  s.summary = undefined;
  // A scout comes home once the ground is seen, and people who took up another trade as they came of age lend a hand where the player needs one.
  for (const v of s.villagers) {
    if (v.task?.type === 'go' && s.day % 3 === 0) applyCommand(s, { type: 'cancelOrder', villagerId: v.id });
    if (v.job !== 'idle' && !STAFF.some((x) => x.job === v.job)) applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'idle' });
  }
  if (s.settlers) applyCommand(s, { type: 'answerSettlers', accept: true });
  if (s.festival.offer) applyCommand(s, { type: 'chooseNewcomers', picks: s.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined) ? [0] : [] });
  s.festival.result = undefined;
  setFeast(s);
  for (const { kind } of BUILD_PLAN) tryBuild(s, kind);
  findNeighbour(s);
  // A building site needs hands: staff the jobs only while there is none, and release a worker when nobody is free to build it.
  const site = openSites(s).length > 0;
  const free = s.villagers.some((v) => v.age >= 15 && !v.task && v.job === 'idle');
  if (site && !free) for (const { job } of [...STAFF].reverse()) if (s.villagers.some((v) => v.job === job && v.age >= 15)) { applyCommand(s, { type: 'changeJobCount', job, delta: -1 }); break; }
  for (const { building, job } of STAFF) if (job === 'musician' ? s.buildings.some((b) => b.kind === 'green' && b.done) : !site && s.buildings.some((b) => b.kind === building && b.done)) staff(s, building, job);
  orderIdle(s);
}

/** How many hands each job wants today: the ones whose stock is short, none for the ones already full. */
function wanted(s: GameState, job: WorkJob): number {
  const r = s.resources;
  const season = calendarOf(s.day).season;
  switch (job) {
    case 'farmer':
      return r.food < 100 * activeFamilies(s).length || season === 'summer' || season === 'autumn' ? 99 : 0;
    case 'gatherer':
      return r.food < 150 * activeFamilies(s).length && (season === 'summer' || season === 'autumn') ? 99 : 0;
    case 'woodcutter':
      return r.wood < Math.max(200, winterWoodNeed(s) + 100) ? 2 : 0;
    case 'miner':
      return r.stone < 80 ? 1 : 0;
    case 'reedCutter':
      return r.reed < 60 ? 1 : 0;
    case 'clayDigger':
      return r.clay < 60 ? 1 : 0;
    case 'musician':
      return activeFamilies(s).length >= balance.festival.minFamilies ? 1 : 0;
    default:
      return 0;
  }
}

function staff(s: GameState, building: BuildingKind, job: WorkJob): void {
  const want = Math.min(wanted(s, job), jobCap(s, building), 2 + activeFamilies(s).length);
  const have = () => s.villagers.filter((v) => v.job === job).length;
  while (have() < want && !applyCommand(s, { type: 'changeJobCount', job, delta: 1 }));
  while (have() > want && !applyCommand(s, { type: 'changeJobCount', job, delta: -1 }));
}

/** The places a kind of building gives (jobs without a building, like the musician's, are open to all). */
const jobCap = (s: GameState, kind: BuildingKind) => {
  const jobs = BUILDING_SPECS[kind].jobs;
  return jobs ? s.buildings.filter((b) => b.kind === kind && b.done).length * Math.max(...Object.values(jobs)) : 99;
};

/** Marks a new house plot beside the street, trying points along the paths until one is accepted. */
function markMorePlots(s: GameState): void {
  for (const path of s.map.paths)
    for (const [x, y] of pathSamples(path).filter((_, i) => i % 3 === 0))
      for (const [dx, dy] of [[0, 2.5], [0, -2.5], [2.5, 0], [-2.5, 0]]) if (!startPlot(s, x + dx, y + dy)) return;
}

function tryBuild(s: GameState, kind: BuildingKind): void {
  if (kind === 'house') {
    if (!s.plots.some((p) => !plotBuilt(s, p)) && affordable(s, 'house')) markMorePlots(s);
    const plot = s.plots.find((p) => !plotBuilt(s, p) && !plotUnbuilt(p));
    if (!plot || s.buildings.some((b) => b.kind === 'house' && !b.done) || !affordable(s, 'house')) return;
    const have = s.buildings.filter((b) => b.kind === 'house').length;
    if (have >= BUILD_PLAN.find((p) => p.kind === 'house')!.max) return;
    const pose = plotHousePose(plot, 'house');
    applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot });
    return;
  }
  place(s, kind);
}

function orderIdle(s: GameState): void {
  const house = s.buildings.find((b) => b.kind === 'house')!;
  const nearest = (kind: 'tree' | 'bush' | 'stone') =>
    s.nodes
      .filter((n) => n.kind === kind && n.amount > 0)
      .sort((a, b) => Math.hypot(a.x - house.x, a.y - house.y) - Math.hypot(b.x - house.x, b.y - house.y))[0];
  const site = s.buildings.find((b) => !b.done);
  const woodGoal = Math.max(160, winterWoodNeed(s) + 80);
  const room = (r: 'wood' | 'stone' | 'food') => s.resources[r] < storageRoom(s);
  for (const v of s.villagers.filter((x) => x.age >= 15 && !x.task && x.job === 'idle')) {
    const node =
      site ? undefined : s.resources.food < 200 && room('food') && berryTime(s) ? (nearest('bush') ?? nearest('tree')) : s.resources.wood < woodGoal ? nearest('tree') : s.resources.stone < 80 && room('stone') ? nearest('stone') : room('wood') ? nearest('tree') : undefined;
    const target = site ? ({ type: 'building', id: site.id } as const) : node ? ({ type: 'node', id: node.id } as const) : undefined;
    if (target) applyCommand(s, { type: 'orderVillager', villagerId: v.id, target });
  }
}

/** Berries ripen in summer and autumn only. */
const berryTime = (s: GameState) => ['summer', 'autumn'].includes(calendarOf(s.day).season);

const storageRoom = (s: GameState) => storageCap(s) - 20;

/** What the player learns first when Renown is short: paths, then the clay for houses, the green for festivals, and the rest. */
const LEARN_ORDER = ['streets', 'clayPit', 'green', 'woodcutterHut', 'storehouse', 'reedBed', 'quarry', 'gatherersHut', 'spinningHouse'];

/** Takes the nodes whose deed is done, in that order, while the Renown lasts (the Know-how panel's Learn button). */
function learnWhatIsReady(s: GameState): void {
  const rank = (id: string) => (LEARN_ORDER.includes(id) ? LEARN_ORDER.indexOf(id) : LEARN_ORDER.length);
  const ready = NODES.filter((n) => nodeState(s, n.id) === 'available').sort((a, b) => rank(a.id) - rank(b.id));
  for (const n of ready) if (s.renown >= n.renownCost) applyCommand(s, { type: 'learnNode', id: n.id });
}

/** Plays `years` years from the bare start of `seed` and returns the rewards in the order they came. */
export function playOpening(seed: number, years: number): Opening {
  const s = createInitialState(seed);
  const timeline: TimelineEvent[] = [];
  const log = (kind: RewardKind, event: string) => timeline.push({ day: s.day, kind, event });
  const seen = {
    unlocked: unlockedList(s).length,
    done: s.buildings.filter((b) => b.done).length,
    families: activeFamilies(s).length,
    festival: s.festival.last?.day,
    marketDay: -1,
    logged: s.log.length,
    season: calendarOf(s.day).season,
  };
  let coldDays = 0;
  const end = years * 4 * balance.daysPerSeason;
  // The first house is placed on day 0 by the player.
  while (s.day < end) {
    playDay(s);
    advanceDay(s);
    learnWhatIsReady(s);
    if (s.families.some((f) => f.cold)) coldDays++;
    for (const name of unlockedList(s).slice(seen.unlocked)) log('unlock', `Learned to build: ${UNLOCK_NAMES[name as keyof typeof UNLOCK_NAMES] ?? name}`);
    seen.unlocked = unlockedList(s).length;
    const done = s.buildings.filter((b) => b.done);
    if (done.length > seen.done) log('built', `Finished ${done[done.length - 1].kind}`);
    seen.done = done.length;
    const fam = activeFamilies(s).length;
    if (fam > seen.families) log('family', `A family joined (${fam} families)`);
    seen.families = fam;
    if (s.festival.last && s.festival.last.day !== seen.festival) log('festival', 'The festival was held');
    seen.festival = s.festival.last?.day;
    if (s.events.pending) {
      log('event', `Event: ${eventById(s.events.pending.id)?.title}`);
      if (applyCommand(s, { type: 'answerEvent', option: 0 })) applyCommand(s, { type: 'answerEvent', option: 1 });
    }
    if (s.market?.open && seen.marketDay !== s.day) {
      log('market', 'Market day');
      seen.marketDay = s.day;
    }
    for (const l of s.log.slice(seen.logged)) {
      if (l.chronicle && /was born|married|took in young/.test(l.text)) log('life', l.text);
      // A finished goal pays Renown with its text in its chronicle line (see `goals.ts`).
      if (l.chronicle && /^Goal reached: /.test(l.text)) log('goal', l.text.replace(/ \(\+\d+ Renown\)\.$/, ''));
    }
    seen.logged = s.log.length;
    const season = calendarOf(s.day).season;
    if (season !== seen.season) log('season', `${season} begins`);
    seen.season = season;
  }
  return { timeline, state: s, coldDays, survived: s.villagers.length > 0 && !s.log.some((l) => /thinking of leaving/.test(l.text)) };
}
