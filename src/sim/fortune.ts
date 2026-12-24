/**
 * Good and bad years (design doc, Neighbouring villages): each autumn every neighbour's harvest is good, bad or plain,
 * and stays so until the next. It is worked out from the seed, the village's name and the year, so nothing is saved.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { foundNeighbours } from './neighbourSites';
import { textHash } from './regionalStyles';
import { createRng } from './rng';
import type { GameState } from './state';

const F = balance.regional.fortune;

export type Fortune = 'good' | 'bad' | 'plain';

/** How many autumns' harvests there have been: 0 before the first. */
export const harvestOf = (day: number): number => Math.floor((day + 2 * balance.daysPerSeason) / YEAR_DAYS);

export function fortuneOf(state: GameState, i: number, day = state.day): Fortune {
  const harvest = harvestOf(day);
  if (!harvest) return 'plain';
  const r = createRng((textHash(`${state.neighbours[i].name}:${harvest}`) ^ (state.map.seed ?? 0)) >>> 0)();
  return r < F.good ? 'good' : r < F.good + F.bad ? 'bad' : 'plain';
}

/** Which of the neighbours the village knows had a good or bad harvest, in one line; nothing when all were plain. */
export function harvestNews(state: GameState): string | undefined {
  if (!harvestOf(state.day)) return undefined;
  const list = (fortune: Fortune) => {
    const names = foundNeighbours(state).filter((i) => fortuneOf(state, i) === fortune).map((i) => state.neighbours[i].name.replace(/^The /, 'the '));
    return names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  };
  const good = list('good');
  const bad = list('bad');
  const parts = [good && `a good harvest at ${good}`, bad && `a bad ${good ? 'one' : 'harvest'} at ${bad}`].filter(Boolean);
  return parts.length ? `Word from the neighbours: ${parts.join(', and ')}.` : undefined;
}
