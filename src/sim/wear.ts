import balance from './balance.json';
import { WORK_DAY } from './orders';
import { goesOut, villagerPosition, type Point } from './positions';
import type { GameMap } from './map';
import type { GameState } from './state';
import { strolls } from './stroll';

/**
 * Foot-path wear: "time leaves marks". Ground that villagers walk over wears towards bare earth and slowly grows back.
 * The map stays gridless: the cells are a bookkeeping lattice for sampling only (like the fog's), and the view smooths
 * them into the ground's dirt weight. `GameState.wear` is sparse (`cx,cy` cell -> 0..1), so a save holds only the marks.
 */

const W = balance.wear;
const WALK_UNITS_PER_DAY = balance.orders.walkUnitsPerDay;

/** The wear lattice for a map: how many cells across and down. */
export function wearGrid(map: Pick<GameMap, 'width' | 'height'>): { cols: number; rows: number; cell: number } {
  return { cols: Math.ceil(map.width / W.cell), rows: Math.ceil(map.height / W.cell), cell: W.cell };
}

const round = (v: number) => Math.round(v * 10000) / 10000;
/** Wear shows in eighths, which is how finely a change is worth repainting. */
export const wearShade = (level: number) => Math.round(level * 8);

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

/** Wears the cells along one step of a walk (a step longer than `farthest` is a jump, not a walk). Returns whether any cell's shade changed. */
export function wearStep(state: Pick<GameState, 'map' | 'wear'>, a: Point, b: Point, farthest = Infinity): boolean {
  let shown = false;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  // A jump between two samples (a switch of task or place) is not a walk.
  if (d < 1e-6 || d > farthest) return false;
  const { cols, rows, cell } = wearGrid(state.map);
  // Spread the distance walked over the cells the step crosses, at most half a cell apart.
  const n = Math.max(1, Math.ceil(d / (cell / 2)));
  const share = (d / n) * W.gainPerUnit;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const cx = Math.floor((a[0] + (b[0] - a[0]) * t) / cell);
    const cy = Math.floor((a[1] + (b[1] - a[1]) * t) / cell);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
    const k = `${cx},${cy}`;
    const was = state.wear[k] ?? 0;
    const now = round(Math.min(1, was + share));
    if (now <= was) continue;
    state.wear[k] = now;
    if (wearShade(now) !== wearShade(was)) shown = true;
  }
  return shown;
}

/**
 * Wears the ground along every villager's walk between two moments of the current day (fractions 0..1), following their
 * day as `villagerPosition` has it. Called beside `revealWalkedDay`, each time from where it last stopped; standing still wears nothing.
 * Returns whether any mark changed enough to show, so the store can tell the view. Gatherers are played live by `stepWork` through the working day, so only their walk home is followed here.
 */
export function wearWalkedDay(state: GameState, from = 0, to = 1): boolean {
  let shown = false;
  if (to <= from) return false;
  for (const v of state.villagers) {
    // A stroll leaves no tracks: it is mostly on the paths already, and its many turns would not sample evenly. An evening out does.
    if (strolls(v) && !goesOut(state, v)) continue;
    const start = v.task?.type === 'gather' || strolls(v) ? Math.max(from, WORK_DAY.leaveWork) : from;
    if (to <= start) continue;
    let prev = villagerPosition(state, v, start, true);
    const n = Math.max(1, Math.ceil((to - start) * W.samplesPerDay));
    // The farthest anyone can walk between two samples, with some room; more than that is a switch of place.
    const reach = (((to - start) / n) * WALK_UNITS_PER_DAY) * 1.5;
    for (let i = 1; i <= n; i++) {
      const p = villagerPosition(state, v, start + ((to - start) * i) / n, true);
      if (wearStep(state, prev, p, reach)) shown = true;
      prev = p;
    }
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
