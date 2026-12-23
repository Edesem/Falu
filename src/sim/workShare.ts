// Only type imports: both `orders.ts` and `rounds.ts` use this, and they must not import each other in a circle.
import type { Building, BuildingKind } from './map';
import type { GameState, Job, Villager } from './state';

/**
 * The finished building of `kind` that this villager works from, and their turn among those sharing it: the workers of
 * `job` are shared out among the buildings in turn.
 */
export function sharedPlace(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): { building: Building; slot: number } | undefined {
  const places = s.buildings.filter((b) => b.kind === kind && b.done);
  const i = s.villagers.filter((o) => o.job === job).indexOf(v);
  const building = places[i % places.length];
  return building && { building, slot: Math.floor(i / places.length) };
}

export function sharedBuilding(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): Building | undefined {
  return sharedPlace(s, v, job, kind)?.building;
}
