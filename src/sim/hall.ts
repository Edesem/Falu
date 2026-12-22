import { addBuilding, groundProblem, poseObb, type Pose } from './building';
import { BUILDING_SPECS, type Building } from './map';
import { endOrdersInside } from './orders';
import { pathSamples } from './paths';
import { nearestOnPolyline, type Pt } from './spline';
import type { GameState } from './state';

export { doorPoint as hallDoor } from './orders';

/** How far from the middle of the street an old village's barn may stand, and how finely the ground is searched. */
const REACH = 16;
const STEP = 0.5;
const TURNS = 24;

/** Facing the street (local -y towards it) from (x, y). */
function facing(line: Pt[], x: number, y: number): Pose {
  const [px, py] = nearestOnPolyline(line, [x, y]).point;
  return { x, y, rot: Math.atan2(px - x, y - py) };
}

/**
 * Gives a village from before the barn its own, finished and free: on the free ground nearest the middle of its first
 * street, facing it. With no such ground there is none, and loads go on being carried to the family's own door.
 */
export function placeHall(state: GameState): Building | undefined {
  const street = state.map.paths[0];
  if (!street || state.buildings.some((b) => b.kind === 'villageHall')) return undefined;
  const line = pathSamples(street);
  const [cx, cy] = line[Math.floor(line.length / 2)];
  const depth = BUILDING_SPECS.villageHall.size[1];
  for (let d = depth / 2; d <= REACH; d += STEP)
    for (let k = 0; k < TURNS; k++) {
      const a = (k / TURNS) * Math.PI * 2;
      const pose = facing(line, cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      if (groundProblem(state, poseObb('villageHall', pose))) continue;
      const hall = addBuilding(state, 'villageHall', pose, { done: true, paid: {} });
      endOrdersInside(state, hall);
      return hall;
    }
  return undefined;
}
