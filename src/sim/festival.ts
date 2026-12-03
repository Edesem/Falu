import balance from './balance.json';
import { addLog, type GameState } from './state';

const F = balance.festival;

export function festivalProblems(state: GameState): string[] {
  const problems: string[] = [];
  if (!state.buildings.some((b) => b.kind === 'green' && b.done)) problems.push('Build a village green');
  if (!state.villagers.some((v) => v.job === 'musician')) problems.push('Assign at least one musician');
  if (state.festival.feast <= 0) problems.push('Set food aside for the feast');
  return problems;
}

export function festivalScore(state: GameState): { total: number; feast: number; music: number; houses: number } {
  const feast = Math.min(state.festival.feast, state.resources.food);
  const music = state.villagers
    .filter((v) => v.job === 'musician')
    .reduce((sum, v) => {
      const culture = state.families.find((f) => f.id === v.familyId)?.culture;
      return sum + (culture === 'roma' ? F.romaMusicianPoints : F.musicianPoints);
    }, 0);
  const houses =
    state.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId !== undefined).length * F.pointsPerHouse;
  return { total: Math.round(feast + music + houses), feast, music, houses };
}

/** Runs when autumn begins: the harvest festival. */
export function holdFestival(state: GameState): void {
  const problems = festivalProblems(state);
  if (problems.length) {
    state.festival.result = { held: false, score: 0, problems, parts: { feast: 0, music: 0, houses: 0 } };
    addLog(state, 'There was no harvest festival this year.');
    return;
  }
  const score = festivalScore(state);
  state.resources.food -= score.feast;
  state.festival.feast = 0;
  state.festival.result = { held: true, score: score.total, problems: [], parts: score };
  state.festival.last = { day: state.day, score: score.total };
  addLog(state, `The harvest festival scored ${score.total}.`, true);
}
