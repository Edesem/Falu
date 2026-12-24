/**
 * How each neighbouring village feels about yours (design doc, Neighbouring villages: they "remember how you treated
 * them"): trade and help raise a score from 0 to 100, which fades a little when there are no dealings. It is never below
 * nothing, so no neighbour is ever hostile. The numbers are `regional.friendship` in balance.json.
 */
import balance from './balance.json';
import type { GameState, Neighbour, Personality } from './state';

const F = balance.regional.friendship;
/** The dealings a personality can weigh differently; `all` weighs every one. */
export type Dealing = 'trade' | 'help' | 'project' | 'deal' | 'fair' | 'broken';
const PERSONALITY = F.personality as Partial<Record<Personality, Partial<Record<Dealing | 'all', number>>>>;

export const FRIENDSHIP_LEVELS = ['strangers', 'on good terms', 'friends', 'sworn friends'] as const;

export const friendshipOf = (n: Neighbour): number => n.friendship ?? 0;

export const friendshipLevel = (n: Neighbour): (typeof FRIENDSHIP_LEVELS)[number] =>
  FRIENDSHIP_LEVELS[F.levels.filter((from) => friendshipOf(n) >= from).length];

/** Raises (or lowers) what neighbour `i` thinks of the village, and has them remember `text`. */
export function befriend(state: GameState, i: number, points: number, reason: Dealing, text?: string): void {
  const n = state.neighbours[i];
  const weights = PERSONALITY[n.personality];
  // A broken word is felt the same by all.
  const factor = reason === 'broken' ? 1 : (weights?.[reason] ?? 1) * (weights?.all ?? 1);
  n.friendship = Math.min(100, Math.max(0, friendshipOf(n) + points * factor));
  n.lastDealOn = state.day;
  if (text) n.memory = [...(n.memory ?? []), { day: state.day, text }].slice(-F.memory);
}

/** A season with no dealings for a while cools a friendship a little, never past the floor. Quiet villages do not mind. */
export function fadeFriendships(state: GameState): void {
  for (const n of state.neighbours) {
    const now = friendshipOf(n);
    if (n.personality === 'quiet' || now <= F.fadeFloor || state.day - (n.lastDealOn ?? 0) < F.fadeAfterDays) continue;
    n.friendship = Math.max(F.fadeFloor, now - F.fadePerSeason);
  }
}
