/**
 * The region's market rights, the vásárjog (design doc "Neighbouring villages"): in an Ambitious game the strongest
 * village holds them and hosts the next fair. Not the Market town tier, which says how big a village is. The numbers are
 * `regional.rights` in balance.json.
 */
import balance from './balance.json';
import { beautyOf } from './beauty';
import { YEAR_DAYS } from './calendar';
import { ambitious } from './competition';
import { bestFameLevel } from './fame';
import { fortuneOf } from './fortune';
import { foundNeighbours } from './neighbourSites';
import { TIERS } from './progression';
import { regionalOf } from './regional';
import type { FairRecord } from './regionalFair';
import type { GameState } from './state';

const R = balance.regional.rights;

/** Who holds or hosts: the village itself, or a neighbour by its index. */
export type Holder = 'you' | number;

/** The village's standing, `wins` being the contests it has just won. */
export function strengthOf(state: GameState, wins: number): number {
  const Y = R.you;
  const festivals = (state.festival.history ?? []).filter((h) => h.held && h.day > state.day - YEAR_DAYS).length;
  return Math.round(
    Y.person * state.villagers.length +
      Y.tier * state.progression.tier +
      Y.beautyShare * beautyOf(state) +
      Y.fame * bestFameLevel(state) +
      Y.win * wins +
      Y.festival * festivals,
  );
}

/** A neighbour's standing, by its size, nature, year and harvest, and never its people. */
export function rivalStrength(state: GameState, i: number, year: number): number {
  const n = state.neighbours[i];
  const V = R.rival;
  const fortune = fortuneOf(state, i);
  return (
    V[n.size] +
    Math.min(V.growthCap, (year - 1) * V.perYear) +
    (n.personality === 'proud' || n.personality === 'busy' ? V.spirited : 0) +
    (fortune === 'good' ? V.good : fortune === 'bad' ? V.bad : 0)
  );
}

/** After a fair: sets who holds the rights for the next one, and records how the villages stood. */
export function judgeRights(state: GameState, fair: FairRecord): void {
  if (!ambitious(state)) return;
  const wins = fair.results.filter((r) => r.place === 1).length;
  const standings: { who: Holder; score: number }[] = [
    ...foundNeighbours(state).map((i) => ({ who: i as Holder, score: rivalStrength(state, i, fair.year) })),
    { who: 'you' as const, score: strengthOf(state, wins) },
  ].sort((a, b) => b.score - a.score); // a level score keeps the neighbour ahead, listed first
  fair.standings = standings;
  const tier = TIERS.findIndex((t) => t.id === R.tier);
  const best = standings.find((s) => s.score >= R.min && (s.who !== 'you' || state.progression.tier >= tier));
  const holder = state.regional?.rights;
  const held = standings.find((s) => s.who === holder)?.score;
  if (best && (held === undefined || best.score >= held + R.margin)) regionalOf(state).rights = best.who;
}
