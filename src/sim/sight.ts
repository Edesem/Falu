import balance from './balance.json';
import { reveal } from './fog';
import { villagerPosition } from './positions';
import type { GameState } from './state';

/** How many points along each villager's day are looked at. Fine enough that a walk never skips more than a fraction of the sight radius. */
const SAMPLES_PER_DAY = 60;

/**
 * Opens the ground every villager passes near during the current day, by following their working day from dawn to night.
 * It depends on the state alone, so it is the same at any speed, with no view, and for days that pass while nobody is watching.
 * Returns whether any fog lifted.
 */
export function revealWalkedDay(state: GameState): boolean {
  if (state.explored.every((c) => c === 1)) return false;
  let lifted = false;
  for (const v of state.villagers)
    for (let i = 0; i <= SAMPLES_PER_DAY; i++) {
      const [x, y] = villagerPosition(state, v, i / SAMPLES_PER_DAY, true);
      if (reveal(state, x, y, balance.fog.sightRadius)) lifted = true;
    }
  return lifted;
}
