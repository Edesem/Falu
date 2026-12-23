import { BUILDING_SPECS, type BuildingKind } from '../sim/map';
import { plotBuilt } from '../sim/building';
import { GOAL_TEMPLATES } from '../sim/goals';
import type { GameState, Goal } from '../sim/state';
import { BUILD_CATEGORIES } from './buildCategories';

/** What clicking a goal does: show a place on the map, or open the Build menu at a tab. */
export type GoalFocus = { type: 'map'; x: number; y: number } | { type: 'build'; category: string };

const onMap = ({ x, y }: { x: number; y: number }): GoalFocus => ({ type: 'map', x, y });

const categoryOf = (kind: BuildingKind) =>
  BUILD_CATEGORIES.find((c) => c.entries.some((e) => e.type === 'building' && e.kind === kind))!.id;

/**
 * Where a goal's work lies, if anywhere: a free plot for a house, the building itself, or the green.
 * With no free plot, or no such building yet, it is the Build menu.
 */
export function goalFocus(s: GameState, g: Goal): GoalFocus | null {
  const t = GOAL_TEMPLATES.find((x) => x.id === g.id);
  if (!t) return null;
  if (g.kind === 'festival') {
    const green = s.buildings.find((b) => b.kind === 'green');
    return green ? onMap(green) : null;
  }
  if (g.kind === 'build' && t.building) {
    const plot = BUILDING_SPECS[t.building].rule === 'plot';
    // A house goes on a plot, so another house is no hint: a full village needs a new plot.
    const at = plot ? s.plots.find((p) => !plotBuilt(s, p)) : s.buildings.filter((b) => b.kind === t.building).at(-1);
    return at ? onMap(at) : { type: 'build', category: categoryOf(t.building) };
  }
  return null;
}
