import balance from './balance.json';
import { calendarOf } from './calendar';
import { courtship } from './life';
import { JOB_SPECS } from './jobs';
import { nextRandom } from './rng';
import type { GameState, Villager } from './state';

const F = balance.fono;

/** Whether a villager has no winter work of their own and so goes to the spinning house of an evening. */
function freeInWinter(v: Villager): boolean {
  if (v.job === 'idle' || v.job === 'spinner') return true;
  const spec = JOB_SPECS[v.job];
  return spec.resource !== null && spec.perDay.winter === 0;
}

/** Who gathers at the fonó on a winter evening: grown-ups with no winter work, the spinners, and every young single (evenings are after work). */
export function fonoAttendees(state: GameState): Villager[] {
  return state.villagers.filter((v) => v.age >= F.minAge && (freeInWinter(v) || isYoung(v)));
}

/** An unmarried young person of courting age. */
function isYoung(v: Villager): boolean {
  return v.spouseId === undefined && v.betrothedId === undefined && v.age >= balance.life.marriageAge[0] && v.age <= balance.life.marriageAge[1];
}

/** The chance that a young woman is courted over a whole winter, from the fonó and how many young people come. */
export function winterCourtshipChance(state: GameState, young: number): number {
  if (!state.fono.warm) return F.courtshipWithout;
  return Math.min(1, F.courtshipWithFono * (1 + Math.min(F.youngBonusMax, F.youngBonusEach * young)));
}

/** Whether this winter's evenings at the fonó have drawn enough people on average (once there have been a few). */
export function fonoWellAttended(state: GameState): boolean {
  const { evenings, attendance } = state.fono;
  return (
    calendarOf(state.day).season === 'winter' && evenings >= F.minEvenings && attendance / evenings >= F.wellAttendedFrom
  );
}

/** Whether someone of this family goes to the fonó on winter evenings. */
export function familyAtFono(state: GameState, familyId: number): boolean {
  return fonoAttendees(state).some((v) => v.familyId === familyId);
}

/**
 * One winter evening. With a warm fonó the grown-ups gather and the day's attendance is noted; courtship is
 * rolled every winter day, much rarer without a warm fonó. Called after the day's heating has set `fono.warm`.
 */
export function winterEvening(state: GameState): void {
  if (calendarOf(state.day).season !== 'winter') return;
  const fono = state.fono;
  let young = 0;
  let going: Villager[] | undefined;
  if (fono.warm) {
    going = fonoAttendees(state);
    young = going.filter(isYoung).length;
    fono.evenings += 1;
    fono.attendance += going.length;
    fono.youngAttendance += young;
  }
  // The season's chance is spread over its days, so the whole winter adds up to it.
  const daily = 1 - Math.pow(1 - winterCourtshipChance(state, young), 1 / balance.daysPerSeason);
  const pairs = courtship(state, () => nextRandom(state), daily, going && new Set(going));
  if (going) for (const [woman, man] of pairs) fono.metThere.push(woman.id, man.id);
}
