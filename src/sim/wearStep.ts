import balance from './balance.json';
import type { GameMap } from './map';
import type { GameState } from './state';

/** The wear lattice and the step that marks it, apart from `wear.ts` so that `orders.ts` can use them without an import cycle. */

const W = balance.wear;

/** The wear lattice for a map: how many cells across and down. */
export function wearGrid(map: Pick<GameMap, 'width' | 'height'>): { cols: number; rows: number; cell: number } {
  return { cols: Math.ceil(map.width / W.cell), rows: Math.ceil(map.height / W.cell), cell: W.cell };
}

export const round = (v: number) => Math.round(v * 10000) / 10000;
/** Wear shows in eighths, which is how finely a change is worth repainting. */
export const wearShade = (level: number) => Math.round(level * 8);

/** Wears the cells along one step of a walk (a step longer than `farthest` is a jump, not a walk). Returns whether any cell's shade changed. */
export function wearStep(state: Pick<GameState, 'map' | 'wear'>, a: readonly [number, number], b: readonly [number, number], farthest = Infinity): boolean {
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

