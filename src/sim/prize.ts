/**
 * The yearly prize for the prettiest village (design doc "Showing it off"): each autumn the village's beauty is set
 * against that of the neighbours it has found.
 */
import balance from './balance.json';
import { beautyOf } from './beauty';
import { calendarOf } from './calendar';
import { foundNeighbours } from './neighbourSites';
import { grantRenown } from './renown';
import { createRng } from './rng';
import { addLog, type GameState } from './state';

const P = balance.prize;

/** A year's judging: every village that stood, the loveliest first. */
export interface PrizeResult {
  year: number;
  standings: { name: string; score: number; you?: boolean }[];
}

/**
 * A neighbour's beauty in a year: by its size and nature, growing a little each year, with some luck. Drawn from its own
 * stream, so it is the same however often it is asked and shifts none of the village's draws.
 */
export function neighbourBeauty(state: Pick<GameState, 'rngSeed' | 'neighbours'>, index: number, year: number): number {
  const n = state.neighbours[index];
  // Not the game's seed, which moves as the village plays: the neighbour's spot is fixed.
  const rng = createRng(Math.floor(n.x * 1009 + n.y * 9176) + year * 7919);
  const luck = Math.round((rng() * 2 - 1) * P.spread);
  return P.sizeBeauty[n.size] + P.personality[n.personality] + Math.min(P.growthCap, (year - 1) * P.perYear) + luck;
}

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;

/** Holds the year's judging and returns the line that tells it, or nothing when no other village is known. */
export function judgePrize(state: GameState): string | undefined {
  const found = foundNeighbours(state);
  if (!found.length) return undefined;
  const { year } = calendarOf(state.day);
  const you = { name: state.villageName, score: beautyOf(state), you: true };
  // A level score goes to the neighbour: the judges keep the prize for one that is clearly lovelier.
  const standings: PrizeResult['standings'] = [...found.map((i) => ({ name: state.neighbours[i].name, score: neighbourBeauty(state, i, year) })), you].sort(
    (a, b) => b.score - a.score || Number('you' in a) - Number('you' in b),
  );
  state.prize = { year, standings };
  const [best] = standings;
  const place = standings.indexOf(you) + 1;
  const line = best.you
    ? `The prize for the prettiest village goes to your village, ${state.villageName} (beauty ${you.score}).`
    : `The prize for the prettiest village goes to ${best.name.replace(/^The /, 'the ')} (beauty ${best.score}). Your village came ${ordinal(place)} of ${standings.length} with ${you.score}.`;
  addLog(state, 'festival', line, { chronicle: true });
  if (best.you) grantRenown(state, P.renown, 'the prettiest village of the year');
  return line;
}
