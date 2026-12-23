/** Test helper: the finished buildings that give workshop workers their places. Not used by the game. */
import { addBuilding, jobCapacity } from '../building';
import { BUILDING_SPECS, type BuildingKind } from '../map';
import type { GameState, WorkJob } from '../state';

/** Builds one finished workplace for each of `jobs` that has a building and no place yet. */
export function buildWorkplaces(state: GameState, jobs: string[]): void {
  for (const job of jobs) {
    const kind = (Object.keys(BUILDING_SPECS) as BuildingKind[]).find((k) => BUILDING_SPECS[k].jobs?.[job as WorkJob]);
    if (!kind || jobCapacity(state, job) > 0) continue;
    addBuilding(state, kind, { x: 10 + 4 * state.buildings.length, y: 8, rot: 0 }, { done: true });
  }
}
