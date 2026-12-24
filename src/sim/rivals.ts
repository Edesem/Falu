/**
 * Ambitious neighbours (design doc "Neighbouring villages"): the strongest one known also invites families who ask to
 * settle, and hires craftspeople first. Nobody who lives in the village is ever drawn away. The numbers are
 * `regional.rivals` in balance.json.
 */
import balance from './balance.json';
import { calendarOf } from './calendar';
import { ambitious } from './competition';
import { friendshipOf } from './friendship';
import { rivalStrength } from './marketRights';
import { foundNeighbours } from './neighbourSites';
import { hireableTrades } from './purchases';
import { regionalOf } from './regional';
import { textHash } from './regionalStyles';
import { createRng } from './rng';
import { addLog, type GameState } from './state';

const R = balance.regional.rivals;

/** The neighbour competing with the village, if any: the strongest known, unless it is a sworn friend. */
export function rival(state: GameState): number | undefined {
  const { year } = calendarOf(state.day);
  if (!ambitious(state) || year < R.firstYear) return undefined;
  const found = foundNeighbours(state);
  if (!found.length) return undefined;
  const best = found.reduce((a, b) => (rivalStrength(state, b, year) > rivalStrength(state, a, year) ? b : a));
  return friendshipOf(state.neighbours[best]) >= R.friendFrom ? undefined : best;
}

/** A draw of its own, the same however often it is asked and shifting none of the village's. */
const draw = (state: GameState, what: string) => createRng(textHash(`${state.map.seed}:${what}`));

/** Whether the family asking to settle is invited elsewhere too, and what happens when the village is too slow. */
export function courtNewcomers(state: GameState): void {
  const family = state.settlers;
  const courted = state.regional?.courted;
  if (courted && courted.surname !== family?.surname) delete state.regional!.courted; // answered
  if (!family) return;
  if (state.regional?.courted) {
    const { neighbour, until } = state.regional.courted;
    // A neighbour who has meanwhile become a sworn friend takes the invitation back.
    if (friendshipOf(state.neighbours[neighbour]) >= R.friendFrom) {
      delete state.regional.courted;
      return;
    }
    if (state.day < until) return;
    delete state.regional.courted;
    state.settlers = undefined;
    state.regional.quietUntil = state.day + R.quietDays;
    const text = `The ${family.surname} family went to ${state.neighbours[neighbour].name.replace(/^The /, 'the ')}.`;
    state.news.push(text);
    addLog(state, 'people', text);
    return;
  }
  const neighbour = rival(state);
  if (neighbour === undefined || draw(state, `court:${family.surname}`)() >= R.courtChance) return;
  regionalOf(state).courted = { surname: family.surname, neighbour, until: state.day + R.days };
}

/** On a market day, whether the rival has got to one of the crafts first. Settled once, so learning another moves nothing. */
export function hireFirst(state: GameState): void {
  const { market } = state;
  const neighbour = rival(state);
  if (neighbour === undefined || market?.day !== state.day || market.taken) return;
  const rng = draw(state, `hire:${state.day}`);
  if (rng() >= R.hireChance) return;
  const trades = hireableTrades(state);
  if (trades.length) market.taken = { trade: trades[Math.floor(rng() * trades.length)], neighbour };
}

/** The neighbour that has already hired this trade from today's market, if one has. */
export function hiredAway(state: GameState, trade: string): number | undefined {
  const { market } = state;
  if (!ambitious(state) || market?.day !== state.day || market.taken?.trade !== trade) return undefined;
  return market.taken.neighbour;
}
