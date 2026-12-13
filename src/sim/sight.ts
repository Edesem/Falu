import balance from './balance.json';
import { reveal } from './fog';
import { villagerPosition, type Point } from './positions';
import type { GameState, Villager } from './state';

/** The day is looked at this many times, and a stretch where a villager moved further than the sight radius is looked at more finely. */
const SAMPLES_PER_DAY = 12;
const MAX_DEPTH = 6;

/**
 * Opens the ground every villager passes near between two moments of the current day (fractions 0..1, the whole day by default),
 * by following their day as `villagerPosition` has it. Call it with the state as the day begins, before the day's work changes it.
 * It depends on the state alone, so it is the same at any speed, with no view, and for days that pass while nobody is watching.
 * Returns whether any fog lifted.
 */
export function revealWalkedDay(state: GameState, from = 0, to = 1): boolean {
  if (to <= from) return false;
  if (state.explored.every((c) => c === 1)) return false;
  const R = balance.fog.sightRadius;
  let lifted = false;
  const look = (p: Point) => {
    if (reveal(state, p[0], p[1], R)) lifted = true;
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
    // Gatherers are played live by `stepWork`, which opens the ground where they stand as it moves them.
    if (v.task?.type === 'gather') continue;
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
  return lifted;
}
