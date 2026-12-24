import { isGone } from './away';
import balance from './balance.json';
import { calendarOf } from './calendar';
import type { GameState, Job, Villager, WorkJob } from './state';

const F = balance.fono;
const JOB_SPECS = balance.jobs as Record<WorkJob, { resource: string | null; perDay: { winter: number } }>;

/** Whether a villager has no winter work of their own and so goes to the spinning house of an evening. */
function freeInWinter(job: Job): boolean {
  if (job === 'idle' || job === 'spinner') return true;
  const spec = JOB_SPECS[job];
  // A job with no work in winter: gathering jobs, and workshops (which have no resource of their own).
  return spec.perDay.winter === 0 && (spec.resource !== null || Object.hasOwn(balance.workshops, job));
}

/** An unmarried young person of courting age. */
export function isYoung(v: Villager): boolean {
  return v.spouseId === undefined && v.betrothedId === undefined && v.age >= balance.life.marriageAge[0] && v.age <= balance.life.marriageAge[1];
}

/** Whether this villager gathers at the fonó on a winter evening. Someone the player sent to a spot goes straight home instead. */
export function attendsFono(v: Villager): boolean {
  if (v.task?.type === 'go') return false;
  return v.age >= F.minAge && (freeInWinter(v.job) || isYoung(v));
}

/** Who gathers at the fonó on a winter evening: grown-ups with no winter work, the spinners, and every young single (evenings are after work). */
export function fonoAttendees(state: GameState): Villager[] {
  return state.villagers.filter((v) => attendsFono(v) && !isGone(state, v.id));
}

/** Whether this winter's evenings at the fonó have drawn enough people on average (once there have been a few). */
export function fonoWellAttended(state: GameState): boolean {
  const { evenings, attendance } = state.fono;
  return calendarOf(state.day).season === 'winter' && evenings >= F.minEvenings && attendance / evenings >= F.wellAttendedFrom;
}

/** Whether someone of this family goes to the fonó on winter evenings. */
export function familyAtFono(state: GameState, familyId: number): boolean {
  return state.villagers.some((v) => v.familyId === familyId && attendsFono(v) && !isGone(state, v.id));
}

/** Whether a warm spinning house is open on a winter day, so its windows can be lit and people gather there. */
export function fonoOpen(s: GameState): boolean {
  return calendarOf(s.day).season === 'winter' && s.fono.warm && s.buildings.some((b) => b.kind === 'spinningHouse' && b.done);
}
