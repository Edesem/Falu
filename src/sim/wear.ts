import { isGone } from './away';
import balance from './balance.json';
import { leaveWorkOn } from './dayHours';
import { goesOut, villagerPosition, walkingBackUntil } from './positions';
import type { GameState, Villager } from './state';
import { strolls } from './stroll';
import { round, wearGrid, wearShade, wearStep } from './wearStep';

export { wearGrid, wearShade, wearStep };

/**
 * Foot-path wear: "time leaves marks". Ground that villagers walk over wears towards bare earth and slowly grows back.
 * The map stays gridless: the cells are a bookkeeping lattice for sampling only (like the fog's), and the view smooths
 * them into the ground's dirt weight. `GameState.wear` is sparse (`cx,cy` cell -> 0..1), so a save holds only the marks.
 */

const W = balance.wear;
const WALK_UNITS_PER_DAY = balance.orders.walkUnitsPerDay;

/** The worn cells with their centres in world units, for painting and tests. */
export function wearCells(state: Pick<GameState, 'map' | 'wear'>): { key: string; cx: number; cy: number; x: number; y: number; level: number }[] {
  const { cols, rows, cell } = wearGrid(state.map);
  return Object.entries(state.wear)
    .map(([key, level]) => {
      const [cx, cy] = key.split(',').map(Number);
      return { key, cx, cy, x: (cx + 0.5) * cell, y: (cy + 0.5) * cell, level };
    })
    .filter((c) => c.cx >= 0 && c.cy >= 0 && c.cx < cols && c.cy < rows);
}

/** The wear of the cell under a world point (0 when untouched). */
export function wearAt(state: Pick<GameState, 'map' | 'wear'>, x: number, y: number): number {
  const { cols, rows, cell } = wearGrid(state.map);
  const cx = Math.floor(x / cell);
  const cy = Math.floor(y / cell);
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return 0;
  return state.wear[`${cx},${cy}`] ?? 0;
}

/**
 * Wears the ground along every villager's walk between two moments of the current day (fractions 0..1), following their
 * day as `villagerPosition` has it. Called beside `revealWalkedDay`, each time from where it last stopped; standing still wears nothing.
 * Returns whether any mark changed enough to show, so the store can tell the view. Gatherers are played live by `stepWork` through the working day, which wears the ground as it moves them, so only their walk home is followed here.
 */
export function wearWalkedDay(state: GameState, from = 0, to = 1): boolean {
  let shown = false;
  if (to <= from) return false;
  const follow = (v: Villager, start: number, end: number) => {
    if (end <= start) return;
    let prev = villagerPosition(state, v, start, true);
    const n = Math.max(1, Math.ceil((end - start) * W.samplesPerDay));
    // The farthest anyone can walk between two samples, with some room; more than that is a switch of place.
    const reach = (((end - start) / n) * WALK_UNITS_PER_DAY) * 1.5;
    for (let i = 1; i <= n; i++) {
      const p = villagerPosition(state, v, start + ((end - start) * i) / n, true);
      if (wearStep(state, prev, p, reach)) shown = true;
      prev = p;
    }
  };
  for (const v of state.villagers) {
    if (isGone(state, v.id)) continue;
    if (!strolls(v)) {
      follow(v, v.task?.type === 'gather' ? Math.max(from, leaveWorkOn(state.day)) : from, to);
      continue;
    }
    // A stroll leaves no tracks: it is mostly on the paths already, and its many turns would not sample evenly. The way
    // back from where an order left them does, and so does an evening out.
    const back = walkingBackUntil(state, v);
    let walked = from;
    if (back !== undefined) {
      walked = Math.min(to, back);
      follow(v, v.lead!.day === state.day ? Math.max(from, v.lead!.at) : from, walked);
    }
    if (goesOut(state, v)) follow(v, Math.max(walked, from, leaveWorkOn(state.day)), to);
  }
  return shown;
}

/** One night of grass growing back: every mark fades a little, and the faintest are gone. */
export function recoverWear(state: Pick<GameState, 'wear'>): boolean {
  let shown = false;
  for (const k of Object.keys(state.wear)) {
    const was = state.wear[k];
    const left = round(was - W.recoverPerDay);
    if (left <= 0) delete state.wear[k];
    else state.wear[k] = left;
    if (wearShade(Math.max(0, left)) !== wearShade(was)) shown = true;
  }
  return shown;
}
