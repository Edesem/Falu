import balance from './balance.json';
import { calendarOf } from './calendar';
import { courtship } from './life';
import { fonoAttendees, isYoung } from './fonoAttendance';
import { firstEveningStory, metAtFonoStory } from './fonoStories';
import { nextRandom } from './rng';
import { addLog, type GameState, type Villager } from './state';

export { familyAtFono, fonoAttendees, fonoWellAttended } from './fonoAttendance';

const F = balance.fono;

/** The chance that a young woman is courted over a whole winter, from the fonó and how many young people come. */
export function winterCourtshipChance(state: GameState, young: number): number {
  if (!state.fono.warm) return F.courtshipWithout;
  return Math.min(1, F.courtshipWithFono * (1 + Math.min(F.youngBonusMax, F.youngBonusEach * young)));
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
  // Every winter evening of a standing fonó is on the books; a cold one draws nobody, which pulls the average down.
  if (state.buildings.some((b) => b.kind === 'spinningHouse' && b.done)) fono.evenings += 1;
  if (fono.warm) {
    going = fonoAttendees(state);
    young = going.filter(isYoung).length;
    if (fono.attendance === 0 && going.length) {
      const told = firstEveningStory(state, going);
      if (told) addLog(state, 'people', told, { chronicle: true });
    }
    fono.attendance += going.length;
    fono.youngAttendance += young;
  }
  // The season's chance is spread over its days, so the whole winter adds up to it.
  const daily = 1 - Math.pow(1 - winterCourtshipChance(state, young), 1 / balance.daysPerSeason);
  const pool = going && new Set(going);
  const story = going && ((woman: Villager, man: Villager) => metAtFonoStory(state, woman, man));
  const pairs = courtship(state, () => nextRandom(state), daily, pool, story);
  if (going) for (const [woman, man] of pairs) fono.metThere.push(woman.id, man.id);
}
