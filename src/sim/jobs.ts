import { recoveryBonus, craftBonus } from './cultures';
import { purchaseBonus } from './upgrades';
import { staysPut } from './orders';
import balance from './balance.json';
import { folkRegionYield } from './folkRegions';
import { jobCapacity, storageCap } from './building';
import { NODE_JOBS, drawFromNodes, nodesInReach } from './nodeWork';
import { calendarOf, type Season } from './calendar';
import { fonoCanHeat } from './needs';
import { isWorkshopJob } from './workshops';
import { addLog, ageGroupOf, familyOf, JOBS, type Family, type GameState, type Job, type Resource, type Resources, type RoundJob, type Villager, type WorkJob } from './state';

const W = balance.work;

interface JobSpec {
  resource: Resource | null;
  perDay: Record<Season, number>;
}
export const JOB_SPECS = balance.jobs as Record<WorkJob, JobSpec>;

export function isWorking(v: Villager): v is Villager & { job: WorkJob } {
  return v.job !== 'idle';
}

function smithSpeedBonus(state: GameState, worker: Villager): number {
  const smiths = state.villagers.filter((v) => v.job === 'smith' && v !== worker && canWork(v)).length;
  return Math.min(W.smithSpeedMax, smiths * W.smithSpeedEach);
}

export function canWork(v: Villager): boolean {
  return v.age >= W.minWorkingAge;
}

/** The jobs that are a family's trade: a spinner family's covers wool spinning too, which is work all year. */
export function tradeJobs(family: Family): WorkJob[] {
  return family.trade.includes('spinner') ? [...family.trade, 'woolSpinner'] : family.trade;
}

export function isInFamilyTrade(state: GameState, v: Villager): boolean {
  return isWorking(v) && tradeJobs(familyOf(state, v)).includes(v.job as WorkJob);
}

export interface SkillBonus {
  job: WorkJob;
  /** Practised skill, as far as it counts. */
  skill: number;
  /** The family trade adds its bonus on top. */
  family: boolean;
  /** What the two add together to this villager's output in the job. */
  total: number;
}

/** A villager's bonus in every job that has one, the biggest first; among equals the job they hold leads. */
export function skillBonuses(state: GameState, v: Villager): SkillBonus[] {
  const trade = canWork(v) ? tradeJobs(familyOf(state, v)) : [];
  return JOBS.filter((j): j is WorkJob => j !== 'idle')
    .map((job) => {
      const skill = Math.min(W.maxSkill, v.skills[job] ?? 0);
      const family = trade.includes(job);
      return { job, skill, family, total: (1 + skill) * (1 + (family ? W.familyTradeBonus : 0)) - 1 };
    })
    .filter((b) => b.total > 0)
    .sort((a, b) => b.total - a.total || Number(b.job === v.job) - Number(a.job === v.job));
}

/** What a plain adult makes in a day at a job: its pace for the season, more or less by the region and the village's craft. */
export function dayYield(state: GameState, job: WorkJob, season: Season = calendarOf(state.day).season): number {
  return JOB_SPECS[job].perDay[season] * folkRegionYield(state, job, season) * craftBonus(state, job);
}

/** How much one villager produces compared with a plain adult worker. */
export function workerOutputMultiplier(state: GameState, v: Villager): number {
  if (!canWork(v) || !isWorking(v)) return 0;
  const group = ageGroupOf(v);
  let m = group === 'child' ? W.childSpeed : group === 'elder' ? W.elderSpeed : 1;
  m *= 1 + Math.min(W.maxSkill, v.skills[v.job] ?? 0);
  if (isInFamilyTrade(state, v)) m *= 1 + W.familyTradeBonus;
  m *= 1 + smithSpeedBonus(state, v);
  m *= 1 + purchaseBonus(state, 'tools') + (v.job === 'farmer' ? purchaseBonus(state, 'seed') : 0);
  const fam = familyOf(state, v);
  if (fam.cold || fam.hungry) m *= balance.hardship.speed;
  return m * (1 + recoveryBonus(state));
}

/**
 * Whether the fonó can be kept warm for today's work, the wood the day brings in counted: the one answer the
 * spinners and the wool spinners both go by.
 */
export function fonoWarmToday(state: GameState): boolean {
  return fonoCanHeat(state, dailyProduction(state).wood ?? 0);
}

/** The working-age people in a job, and those of them with a place in a finished building: the most productive ones, as many as there are places. */
export function placedWorkers(state: GameState, job: WorkJob): { workers: Villager[]; placed: Villager[] } {
  const workers = state.villagers.filter((v) => v.job === job && canWork(v));
  workers.sort((a, b) => workerOutputMultiplier(state, b) - workerOutputMultiplier(state, a) || a.id - b.id);
  return { workers, placed: workers.slice(0, jobCapacity(state, job)) };
}

/** The spinners (or wool spinners) who have a place at the spinning house: the most productive working-age ones, as many as it has places. */
export function placedSpinners(state: GameState, job: 'spinner' | 'woolSpinner' = 'spinner'): Set<Villager> {
  return new Set(placedWorkers(state, job).placed);
}

/** The log line for a hut job whose last node in reach has just been used up. */
const NOTHING_LEFT: Partial<Record<WorkJob, string>> = {
  miner: 'The miners have nothing left in reach. Build a quarry by other rocks, or give them other work.',
  woodcutter: 'The woodcutters have nothing left in reach to cut. Plant saplings, build a hut by another wood, or give them other work.',
  gatherer: 'The gatherers have nothing left in reach to pick. Build a hut by other bushes, or give them other work.',
};

/** What a villager's rounds have already brought in of today's share for the job they hold. */
export function takenToday(state: GameState, v: Villager): number {
  const h = v.harvest;
  if (!h || h.day !== state.day) return 0;
  return h.job === v.job ? h.amount : (h.earlier?.[v.job as RoundJob] ?? 0);
}

/** The part of today (0..1) that loads brought in under jobs held earlier have used up. */
function dayUsedElsewhere(state: GameState, v: Villager): number {
  const h = v.harvest;
  if (!h || h.day !== state.day) return 0;
  const { season } = calendarOf(state.day);
  let used = 0;
  for (const [job, amount] of Object.entries({ ...h.earlier, [h.job]: h.amount }) as [RoundJob, number][]) {
    if (job === v.job) continue;
    const full = dayYield(state, job, season) * workerOutputMultiplier(state, { ...v, job });
    if (full > 0) used += amount / full;
  }
  return Math.min(1, used);
}

/** What a villager still has to bring in today in the job they hold: one day's work, however many jobs it is split over. */
export function shareLeft(state: GameState, v: Villager): number {
  if (!isWorking(v)) return 0;
  const full = dayYield(state, v.job) * workerOutputMultiplier(state, v);
  return Math.max(0, full * (1 - dayUsedElsewhere(state, v)) - takenToday(state, v));
}

/** Notes what a round has just taken towards today's share, keeping count of jobs held earlier in the day. */
export function noteTaken(state: GameState, v: Villager, job: RoundJob, got: number): void {
  const amount = takenToday(state, v) + got;
  const h = v.harvest?.day === state.day ? v.harvest : undefined;
  const earlier = { ...h?.earlier, ...(h && { [h.job]: h.amount }) };
  delete earlier[job];
  v.harvest = { day: state.day, job, amount, ...(Object.keys(earlier).length > 0 && { earlier }) };
}

/** Logs that a job's nodes are all used up, at most once a season: in a worn-out wood the odd sapling comes of age and is cut at once. */
export function noteNothingLeft(state: GameState, job: WorkJob): void {
  const text = NOTHING_LEFT[job] ?? 'A hut has nothing left in reach to work.';
  if (!state.log.some((l) => l.text === text && state.day - l.day < balance.daysPerSeason)) addLog(state, 'warning', text);
}

/**
 * What the jobs bring in on a day. Woodcutters, miners and gatherers work the nodes around their
 * building, so they bring in no more than is left there; with `apply` those nodes are used up, and what
 * the day's rounds already carried in (`rounds.ts`) is left out.
 */
export function dailyProduction(state: GameState, apply = false): Partial<Resources> {
  const { season } = calendarOf(state.day);
  const out: Partial<Resources> = {};
  const wanted: Partial<Record<WorkJob, number>> = {};
  // Spinners work in the spinning house: only those with a place, and only if it can be heated (decided below, once the day's wood is known).
  const placed = placedSpinners(state);
  let cloth = 0;
  for (const v of state.villagers) {
    if (!isWorking(v)) continue;
    if (v.job === 'spinner' && !placed.has(v)) continue;
    if (isWorkshopJob(v.job)) continue; // workshops run in `workshops.ts`
    const spec = JOB_SPECS[v.job];
    const base = dayYield(state, v.job, season);
    if (!spec.resource || base === 0) continue;
    // With `apply` the day is being paid out: only what the rounds have not already brought in.
    const amount = apply ? shareLeft(state, v) : base * workerOutputMultiplier(state, v) * (1 - dayUsedElsewhere(state, v));
    if (amount === 0) continue;
    if (NODE_JOBS[v.job]) {
      wanted[v.job] = (wanted[v.job] ?? 0) + amount;
      continue;
    }
    if (v.job === 'spinner') {
      cloth += amount;
      continue;
    }
    out[spec.resource] = (out[spec.resource] ?? 0) + amount;
  }
  for (const [job, want] of Object.entries(wanted) as [WorkJob, number][]) {
    const r = JOB_SPECS[job].resource!;
    // No more is taken than the stores have room for, so nothing is felled only to be thrown away.
    const room = Math.max(0, storageCap(state) - state.resources[r] - (out[r] ?? 0));
    const had = apply && nodesInReach(state, job).length > 0;
    const got = room > 0 ? drawFromNodes(state, job, Math.min(want, room), apply) : 0;
    if (got > 0) out[r] = (out[r] ?? 0) + got;
    // Said on the day the work itself uses up the last node in reach (not when a season hides them).
    if (had && nodesInReach(state, job).length === 0) noteNothingLeft(state, job);
  }
  // Heating comes after the day's work, so wood brought in today counts towards keeping the fonó warm.
  // Crafts go better by the warm fire of the fonó.
  if (cloth > 0 && fonoCanHeat(state, out.wood ?? 0)) out.cloth = (out.cloth ?? 0) + cloth * (1 + balance.fono.craftBoost);
  return out;
}

/** The grain the day's farmers leave beside their food: a small side stock for the mill (see `food.grainPerFood`). */
export function dailyGrain(state: GameState): number {
  const { season } = calendarOf(state.day);
  const food = state.villagers
    .filter((v) => v.job === 'farmer')
    .reduce((sum, v) => sum + dayYield(state, 'farmer', season) * workerOutputMultiplier(state, v), 0);
  return food * balance.food.grainPerFood;
}

/** Practice: skill grows each day a villager works. */
export function gainSkill(state: GameState, fonoWarm?: boolean): void {
  const perDay = W.skillPerSeason / balance.daysPerSeason;
  // Spinners and wool spinners practise only with a place at the fonó, and in winter only while it can be heated.
  const winter = calendarOf(state.day).season === 'winter';
  const heated = !winter || (fonoWarm ?? fonoWarmToday(state));
  const placed = heated ? new Set([...placedSpinners(state), ...placedSpinners(state, 'woolSpinner')]) : new Set<Villager>();
  for (const v of state.villagers) {
    if (!isWorking(v) || !canWork(v)) continue;
    if ((v.job === 'spinner' || v.job === 'woolSpinner') && !placed.has(v)) continue;
    let gain = perDay;
    if (isInFamilyTrade(state, v)) gain *= W.familyTradeLearning;
    const elderBeside = state.villagers.some((o) => o !== v && o.job === v.job && ageGroupOf(o) === 'elder');
    if (elderBeside) gain *= W.elderTeachingLearning;
    v.skills[v.job] = Math.min(W.maxSkill, (v.skills[v.job] ?? 0) + gain);
    if (isInFamilyTrade(state, v)) {
      const fam = familyOf(state, v);
      fam.tradeSkill = Math.max(fam.tradeSkill, v.skills[v.job]!);
    }
  }
}

/** Build points all builders with the builder's job add in one second of work (one point a second at ordinary skill); `working` leaves out those not at it. */
export function buildPointsPerSecond(state: GameState, working: (v: Villager) => boolean = () => true): number {
  return state.villagers
    .filter((v) => v.job === 'builder' && !v.paving && working(v))
    .reduce((sum, v) => sum + balance.orders.buildPointsPerSecond * workerOutputMultiplier(state, v), 0);
}

/** Whether one more villager can take this job; idle always has room. */
export function hasRoomFor(state: GameState, job: Job): boolean {
  return job === 'idle' || state.villagers.filter((v) => v.job === job).length < jobCapacity(state, job);
}

/** The jobs this villager could be given now: the one they hold, and any with a free place. */
export function jobsOpenTo(state: GameState, v: Villager): Job[] {
  return JOBS.filter((job) => v.job === job || hasRoomFor(state, job));
}

/**
 * Gives a villager a job (or none). A change of job forgets the spot by a finished building where they waited, unless they
 * are waiting there now and the new job waits there too.
 */
export function giveJob(state: GameState, v: Villager, job: Job): void {
  if (v.job !== job && !(staysPut(state, v) && (job === 'idle' || job === 'builder'))) v.stay = undefined;
  v.job = job;
}

/** Puts a villager into their family trade (if there is room), inheriting the family know-how. */
export function joinFamilyTrade(state: GameState, v: Villager): void {
  const f = familyOf(state, v);
  for (const t of tradeJobs(f)) v.skills[t] = Math.max(v.skills[t] ?? 0, f.tradeSkill);
  const job = f.trade.find((t) => hasRoomFor(state, t));
  giveJob(state, v, job ?? 'idle');
}
