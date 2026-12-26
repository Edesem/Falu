/**
 * The live working day of the jobs that carry their work in. Woodcutters, miners and gatherers walk out to a tree, rock or
 * bush near their building and take from it; farmers, reed cutters and clay diggers work their ground and fishers the bank.
 * A woodcutter's loads go to the hut, everyone else's to the barn, or a nearer storehouse or hut that takes the good. A day still brings in what
 * `dailyProduction` says: what is taken here comes off the day's share, and whatever is not carried in is paid at dusk.
 */
import { leaveWorkOn } from './dayHours';
import balance from './balance.json';
import { calendarOf } from './calendar';
import { storageCap } from './building';
import { reveal } from './fog';
import { JOB_SPECS, noteNothingLeft, noteTaken, shareLeft, takenToday } from './jobs';
import { NODE_JOBS, nodesInReach } from './nodeWork';
import { takeFromNode, gatherable, type GameNode } from './nodes';
import { treeTraits } from './treeSpecies';
import { wakesAt, yardOf, deposit, dropOffPoint, endRound, roundSpot, clearStandingSpot, walkUnitsPerSecond, walkUnitsPerDay, wayTo, woodcutterDoor } from './orders';
import { travelLength } from './roads';
import { workplaceOf, type Point } from './positions';
import type { Building } from './map';
import { sharedBuilding } from './workShare';
import type { GameState, Round, RoundJob, Villager } from './state';

const R = balance.orders.rounds;
/** The building each job's round is worked at; fishers need only the water. */
const BUILDING: Record<RoundJob, Building['kind'] | null> = {
  woodcutter: 'woodcutterHut',
  farmer: 'field',
  fisher: null,
  reedCutter: 'reedBed',
  clayDigger: 'clayPit',
  miner: 'quarry',
  gatherer: 'gatherersHut',
};

const isRoundJob = (job: Villager['job']): job is RoundJob => job in BUILDING;

const walk = (s: GameState, a: Point, b: Point): number => travelLength(s.map, wayTo(s, a, b));

/** Whether the village has somewhere for this job's round: its building, if it needs one. */
const hasWorkplace = (s: GameState, v: Villager, job: RoundJob): boolean => !BUILDING[job] || !!sharedBuilding(s, v, job, BUILDING[job]);

/** Where the load goes: for the woodcutter `woodcutterDoor`, for everyone else wherever `dropOffPoint` takes that good. */
function roundDoor(s: GameState, v: Villager, job: RoundJob, from: Point): Point {
  return job === 'woodcutter' ? woodcutterDoor(s, v, from) : dropOffPoint(s, v, from, JOB_SPECS[job].resource!);
}

/** What is still to be brought in from today's share, and no more than the stores can take. */
function left(s: GameState, v: Villager, job: RoundJob): number {
  const spec = JOB_SPECS[job];
  const room = storageCap(s) - s.resources[spec.resource!] - (v.carrying?.resource === spec.resource ? v.carrying.amount : 0);
  return Math.max(0, Math.min(shareLeft(s, v), room));
}

/** The tree, rock or bush this worker goes for: the nearest to the huts, the next one along for each fellow worker. */
function pickNode(s: GameState, v: Villager, job: RoundJob): GameNode | undefined {
  const nodes = nodesInReach(s, job);
  const i = s.villagers.filter((o) => o.job === job).indexOf(v);
  return nodes[i % nodes.length];
}

/** Sends a worker to their next node, or back to their place at the work, from where they stand. */
function setOut(s: GameState, v: Villager, r: Round, from: Point): void {
  if (NODE_JOBS[r.job]) {
    const node = pickNode(s, v, r.job);
    if (!node) {
      noteNothingLeft(s, r.job);
      return head(s, v, r, from);
    }
    r.nodeId = node.id;
    r.at = clearStandingSpot(s, node, from, v.id);
  } else r.at = workplaceOf(s, v);
  r.from = from;
  r.leg = 'out';
  r.t = 0;
}

/** With a load in hand, to the door with it; with none, they are finished where they stand. */
function head(s: GameState, v: Villager, r: Round, from: Point): void {
  r.at = from;
  r.t = 0;
  if (v.carrying?.resource === JOB_SPECS[r.job].resource) {
    r.door = roundDoor(s, v, r.job, from);
    r.leg = 'back';
  } else r.leg = 'done';
}

/** `dt` real seconds (normal speed) of one worker's round. */
function step(s: GameState, v: Villager, r: Round, dt: number, window: number): void {
  const resource = JOB_SPECS[r.job].resource!;
  const load = R[r.job].load;
  if (r.leg === 'out' || r.leg === 'back') {
    const [a, b] = r.leg === 'out' ? [r.from ?? r.at, r.at] : [r.at, r.door!];
    const seconds = walk(s, a, b) / walkUnitsPerSecond(s);
    r.t = seconds > 0 ? Math.min(1, r.t + dt / seconds) : 1;
    if (r.t < 1) return;
    if (r.leg === 'out') r.leg = 'work';
    else {
      deposit(s, v);
      // A full store leaves the load in their hands: they wait with it by the door.
      if (!v.carrying && (r.job === 'farmer' || left(s, v, r.job) > 1e-9)) return setOut(s, v, r, r.door!);
      r.at = r.door!;
      r.leg = 'done';
    }
    return;
  }
  // Resting because there was nothing to bring in: back to it once there is, say when the full stores get room.
  if (r.leg === 'done') {
    // A load the full stores could not take goes in first.
    if (v.carrying?.resource === resource) deposit(s, v);
    if (!v.carrying && left(s, v, r.job) >= 1) setOut(s, v, r, r.at);
    return;
  }
  if (r.leg !== 'work') return;
  const share = left(s, v, r.job);
  const held = v.carrying?.amount ?? 0;
  if (share <= 1e-9) return head(s, v, r, r.at);
  const node = NODE_JOBS[r.job] ? s.nodes.find((n) => n.id === r.nodeId) : undefined;
  if (NODE_JOBS[r.job] && (!node || !gatherable(s, node))) return setOut(s, v, r, r.at);
  // The share is work, counted in oak: a faster-cut tree gives more wood for the same work.
  const speed = node?.kind === 'tree' ? treeTraits(s.map, node).chopSpeed : 1;
  // The day's work is spread over the working day: what the walking leaves over is spent working, at one steady rate,
  // so a small last load does not end the day early.
  const total = share + takenToday(s, v);
  const trips = Math.max(1, Math.ceil((total * speed) / load));
  const door = roundDoor(s, v, r.job, r.at);
  const walking = (trips * 2 * walk(s, door, r.at)) / walkUnitsPerSecond(s);
  const seconds = Math.max(trips * R.minWorkSeconds, window * R.dayShare - walking);
  const room = storageCap(s) - s.resources[resource] - held;
  let got = Math.max(0, Math.min((total / seconds) * dt * speed, shareLeft(s, v) * speed, room, load - held));
  if (node) got = takeFromNode(s, node.id, got);
  if (got > 0) {
    v.carrying = { resource, amount: held + got, hut: (v.carrying?.hut ?? 0) + got };
    noteTaken(s, v, r.job, got / speed);
  }
  if ((v.carrying?.amount ?? 0) >= load - 1e-9 || left(s, v, r.job) <= 1e-9) head(s, v, r, r.at);
}

/** Starts a round at the workplace, once they have got there. */
function begin(s: GameState, v: Villager, job: RoundJob): void {
  // Out of season there is no work to go to (`workplaceOf` keeps them at home).
  if (!hasWorkplace(s, v, job) || JOB_SPECS[job].perDay[calendarOf(s.day).season] === 0) return;
  const start = workplaceOf(s, v);
  const l = v.lead;
  if (l && s.day - l.day + s.dayClock - l.at < walk(s, [l.x, l.y], start) / walkUnitsPerDay(s, l.day)) return;
  // On the way out from home in the morning (whatever walk yesterday left them): the round waits until they are there.
  if ((!l || l.day < s.day) && s.dayClock < walk(s, wakesAt(s, v) ?? yardOf(s, v), start) / walkUnitsPerDay(s)) return;
  // Anything else in their hands goes in the stores before they take up the work.
  if (v.carrying) deposit(s, v);
  v.lead = undefined;
  // With nothing to bring in, or their hands still full of something else the stores can't take, they rest.
  const idle = left(s, v, job) <= 1e-9 || (!!v.carrying && v.carrying.resource !== JOB_SPECS[job].resource);
  const r: Round = { job, leg: idle ? 'done' : 'work', at: start, t: 0 };
  v.round = r;
  if (!idle && NODE_JOBS[job]) setOut(s, v, r, start);
}

/**
 * Plays the rounds of the watched day from `from` to `to` (fractions of today), beside `stepWork`. A day nobody watches
 * has none: it is all paid at dusk. Returns whether anything may have changed.
 */
export function stepRounds(s: GameState, from: number, to: number, nightStart = balance.nightStartsAt): boolean {
  const perDay = (balance.secondsPerDay - balance.nightSeconds) / nightStart;
  const a = from;
  const leaveWork = leaveWorkOn(s.day);
  const b = Math.min(to, leaveWork);
  const dusk = from < leaveWork && to >= leaveWork;
  const clock = s.dayClock;
  let active = false;
  for (const v of s.villagers) {
    const r = v.round;
    if (r && (v.task || v.job !== r.job || !hasWorkplace(s, v, r.job))) endRound(s, v, Math.min(from, leaveWork));
  }
  if (b > a) {
    const window = leaveWork * perDay;
    let at = a;
    for (let rest = (b - a) * perDay; rest > 1e-9; ) {
      const dt = Math.min(balance.orders.stepSeconds, rest);
      rest -= dt;
      at += dt / perDay;
      s.dayClock = at;
      for (const v of s.villagers) {
        if (v.task || !isRoundJob(v.job)) continue;
        if (!v.round) begin(s, v, v.job);
        if (!v.round) continue;
        step(s, v, v.round, dt, window);
        active = true;
      }
    }
    for (const v of s.villagers) if (v.round) reveal(s, ...roundSpot(s, v.round), balance.fog.sightRadius);
  }
  if (dusk) {
    for (const v of s.villagers) {
      if (!v.round) continue;
      const [x, y] = roundSpot(s, v.round);
      v.round.dusk = { x, y };
      v.round.leg = 'done';
      v.round.at = [x, y];
      deposit(s, v);
    }
    active = true;
  }
  s.dayClock = clock;
  return active;
}
