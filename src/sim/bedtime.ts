import { hoursOn, leaveWorkOn } from './dayHours';
import { bedOf, nightStartOf } from './orders';
import { villagerPosition } from './positions';
import type { GameState, Villager } from './state';

export { bedOf };

/** Whether someone standing at `at` has gone in for the night: it is evening and they have reached their door, so they are not to be seen. */
export function atBed(s: GameState, at: [number, number], dayFraction: number, bed: [number, number] | undefined): boolean {
  const leaveWork = leaveWorkOn(s.day);
  return dayFraction >= leaveWork && !!bed && Math.hypot(at[0] - bed[0], at[1] - bed[1]) < 1e-6;
}

export function isIndoors(s: GameState, v: Villager, dayFraction: number): boolean {
  return dayFraction >= leaveWorkOn(s.day) && atBed(s, villagerPosition(s, v, dayFraction, true), dayFraction, bedOf(s, v));
}

/** Those who sleep indoors tonight: not someone camping at a far spot. */
const sleepers = (s: GameState) => s.villagers.filter((v) => isIndoors(s, v, 1));

/** Whether everyone who sleeps indoors tonight is in. */
export function allIndoors(s: GameState, dayFraction: number): boolean {
  return sleepers(s).every((v) => isIndoors(s, v, dayFraction));
}

/**
 * The day fraction at which the last villager goes in, from which the rest of the day is fast-forwarded, but no sooner
 * than the season's `restAt`. Asked once the working day is over: nobody can be given a new order after that. A village
 * with nowhere to sleep keeps the usual night.
 */
export function bedtimeOf(s: GameState): number {
  return Math.max(hoursOn(s.day).restAt, lastInAt(s));
}

function lastInAt(s: GameState): number {
  const going = sleepers(s);
  if (going.length === 0) return nightStartOf(s);
  const allIn = (f: number) => going.every((v) => isIndoors(s, v, f));
  let out: number = leaveWorkOn(s.day);
  if (allIn(out)) return out;
  let inside = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (out + inside) / 2;
    if (allIn(mid)) inside = mid;
    else out = mid;
  }
  return inside;
}
