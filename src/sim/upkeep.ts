/**
 * Houses age (design doc "Time leaves marks"): a few years after it was built or last repaired a house is worn. A leaf
 * module, so that `needs.ts` can ask what a house burns.
 */
import balance from './balance.json';
import type { Building } from './map';
import type { GameState } from './state';

const U = balance.upkeep;

/** The day this house becomes worn. The spread by house keeps a village from wearing out all on one day. */
export function wornOn(b: Building): number {
  return (b.repairedOn ?? b.built?.day ?? 0) + U.wornAfterDays + ((b.id * 37) % U.spreadDays);
}

/** Gives `next`, the same house under a new id (which the wear day is drawn from), the wear day `was` had. */
export function keepWear(next: Building, was: Building): void {
  if (next.kind === 'house') next.repairedOn = (next.repairedOn ?? next.built?.day ?? 0) + wornOn(was) - wornOn(next);
}

export function isWorn(state: Pick<GameState, 'day'>, b: Building): boolean {
  return b.kind === 'house' && b.done && state.day >= wornOn(b);
}

export function wornHouses(state: Pick<GameState, 'day' | 'buildings'>): Building[] {
  return state.buildings.filter((b) => isWorn(state, b));
}
