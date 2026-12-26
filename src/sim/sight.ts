import { isGone } from './away';
import balance from './balance.json';
import { lookRound } from './fog';
import { leaveWorkOn } from './dayHours';
import { goesOut, villagerPosition, walkingBackUntil, type Point } from './positions';
import type { GameState, Villager } from './state';
import { strolls } from './stroll';

/** The day is looked at this many times, and a stretch where a villager moved further than the sight radius is looked at more finely. */
const SAMPLES_PER_DAY = 12;
const MAX_DEPTH = 6;

/**
 * Opens the ground every villager passes near between two moments of the current day (fractions 0..1, the whole day by default),
 * by following their day as `villagerPosition` has it for the state as it is now. The store calls it as the day runs, each
 * time from where it last stopped, and `advanceDay` follows the rest of the day; a day that passes unwatched is followed
 * whole. An order given mid-day only moves them from its own moment (before it, `villagerPosition` keeps them where it
 * found them), so following a day after an order never walks a path they did not take.
 * Returns whether any fog lifted.
 */
export function revealWalkedDay(state: GameState, from = 0, to = 1): boolean {
  if (to <= from) return false;
  if (state.explored.every((c) => c === 1)) return false;
  const R = balance.fog.sightRadius;
  let lifted = false;
  const look = (p: Point) => {
    if (lookRound(state, p[0], p[1])) lifted = true;
  };
  const between = (v: Villager, f0: number, p0: Point, f1: number, p1: Point, depth: number) => {
    if (depth >= MAX_DEPTH || Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) <= R) return;
    const f = (f0 + f1) / 2;
    const p = villagerPosition(state, v, f, true);
    look(p);
    between(v, f0, p0, f, p, depth + 1);
    between(v, f, p, f1, p1, depth + 1);
  };
  for (const v of state.villagers) {
    if (isGone(state, v.id)) continue;
    // Gatherers are played live by `stepWork` through the working day, which opens the ground where they stand as it
    // moves them; their walk home after it is followed here like anyone's.
    const start = v.task?.type === 'gather' ? Math.max(from, leaveWorkOn(state.day)) : from;
    // With nowhere to be, a stroller's way home is over ground beside their door, long seen, and working that route out for each of them every day is slow.
    // Unless that way is still the walk back from where an order left them.
    const end = strolls(v) && !goesOut(state, v) ? Math.min(to, Math.max(leaveWorkOn(state.day), walkingBackUntil(state, v) ?? 0)) : to;
    if (end <= start) continue;
    walk(v, start, end);
  }
  return lifted;

  function walk(v: Villager, from: number, to: number) {
    let f0 = from;
    let p0 = villagerPosition(state, v, from, true);
    look(p0);
    // The fixed samples inside the stretch, then its end.
    const marks: number[] = [];
    for (let i = Math.floor(from * SAMPLES_PER_DAY) + 1; i / SAMPLES_PER_DAY < to; i++) marks.push(i / SAMPLES_PER_DAY);
    marks.push(to);
    for (const f1 of marks) {
      const p1 = villagerPosition(state, v, f1, true);
      look(p1);
      between(v, f0, p0, f1, p1, 0);
      f0 = f1;
      p0 = p1;
    }
  }
}
