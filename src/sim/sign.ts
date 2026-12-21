import { addBuilding } from './building';
import type { Path } from './map';
import type { GameState } from './state';

/** Beside the street's first end, a little outside it, turned (a building's `rot`) to face people walking in. */
export function entranceSignPose(path: Path): { x: number; y: number; rot: number } {
  const [a, b] = path.points;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dx = (b[0] - a[0]) / len;
  const dy = (b[1] - a[1]) / len;
  const side = path.width / 2 + 0.4;
  return { x: a[0] - dx * 0.4 - dy * side, y: a[1] - dy * 0.4 + dx * side, rot: -Math.atan2(-dx, -dy) };
}

/** The sign a village starts with: already built, and free, so taking it down gives nothing back. */
export function placeEntranceSign(state: GameState): void {
  const street = state.map.paths[0];
  if (street && !state.buildings.some((b) => b.kind === 'villageSign')) addBuilding(state, 'villageSign', entranceSignPose(street), { done: true, paid: {} });
}
