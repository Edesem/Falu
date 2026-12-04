import { calendarOf } from '../sim/calendar';
import type { GameState } from '../sim/state';
import type { Daylight } from './daylight';

/** Whether a warm spinning house is open on a winter day, so its windows can be lit and people gather there. */
export function fonoOpen(s: GameState): boolean {
  return calendarOf(s.day).season === 'winter' && s.fono.warm && s.buildings.some((b) => b.kind === 'spinningHouse' && b.done);
}

/** How brightly the fonó's windows glow: only while it is open, and only as the light fails. */
export function fonoGlow(s: GameState, d: Daylight): number {
  return fonoOpen(s) ? d.night * 2.4 + d.warmth * 0.4 : 0;
}
