import { fonoOpen } from '../sim/fonoAttendance';
import type { GameState } from '../sim/state';
import type { Daylight } from './daylight';

export { fonoOpen };

/** How brightly the fonó's windows glow: only while it is open, and only as the light fails. */
export function fonoGlow(s: GameState, d: Daylight): number {
  return fonoOpen(s) ? d.night * 2.4 + d.warmth * 0.4 : 0;
}
