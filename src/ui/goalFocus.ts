import { BUILDING_SPECS } from '../sim/map';
import { plotBuilt } from '../sim/building';
import { GOAL_TEMPLATES } from '../sim/goals';
import type { GameState, Goal } from '../sim/state';

/** Where on the map a goal's work lies, if anywhere: a free plot for a house, the building itself, or the green. */
export function goalFocus(s: GameState, g: Goal): { x: number; y: number } | null {
  const t = GOAL_TEMPLATES.find((x) => x.id === g.id);
  if (!t) return null;
  if (g.kind === 'festival') {
    const green = s.buildings.find((b) => b.kind === 'green');
    return green ? { x: green.x, y: green.y } : null;
  }
  if (g.kind === 'build' && t.building) {
    if (BUILDING_SPECS[t.building].rule === 'plot') {
      const plot = s.plots.find((p) => !plotBuilt(s, p));
      if (plot) return { x: plot.x, y: plot.y };
    }
    const built = s.buildings.filter((b) => b.kind === t.building).at(-1);
    return built ? { x: built.x, y: built.y } : null;
  }
  return null;
}
