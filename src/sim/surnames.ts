/** Which family names a newcomer can still draw, from `families.json`. A name is borne by one family only. */
import families from './families.json';
import type { Culture, FamilyCandidate, GameState, WorkJob } from './state';

/** The families waiting for an answer, at the empty house or in a festival's offer. */
export function waitingFamilies(state: GameState): FamilyCandidate[] {
  return [...(state.settlers ? [state.settlers] : []), ...(state.festival.offer?.candidates ?? [])];
}

/** The surnames already borne, or spoken for by a family waiting for an answer; `others` as in `generateCandidate`. */
export function takenSurnames(state: GameState, others: FamilyCandidate[] = []): Set<string> {
  return new Set([...state.families, ...waitingFamilies(state), ...others].map((f) => f.surname));
}

type SurnameOption = { surname: string; trade: string[]; fame?: boolean };

/** The names of `culture` a newcomer may draw: a wanted trade's, or else any that no fame brings. */
export function surnameOptions(culture: Culture, taken: Set<string>, wantedTrade?: WorkJob): SurnameOption[] {
  return (families.surnames[culture] as SurnameOption[]).filter((x) => !taken.has(x.surname) && (wantedTrade ? x.trade.includes(wantedTrade) : !x.fame));
}
