import balance from './balance.json';
// Otherwise only type imports: both `orders.ts` and `rounds.ts` use this, and they must not import each other in a circle.
import type { Building, BuildingKind } from './map';
import type { GameState, Job, Villager } from './state';

/** The vineyards are filled oldest first, one after the other, so new vines are worked only when the old are full. */
const oldestFirst = (a: Building, b: Building) => (a.built?.day ?? -Infinity) - (b.built?.day ?? -Infinity) || a.id - b.id;

/**
 * The finished building of `kind` that this villager works from, and their turn among those sharing it: the workers of
 * `job` are shared out among the buildings in turn (vintners fill the oldest vineyards first).
 */
export function sharedPlace(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): { building: Building; slot: number } | undefined {
  const places = s.buildings.filter((b) => b.kind === kind && b.done);
  const i = s.villagers.filter((o) => o.job === job).indexOf(v);
  if (kind === 'vineyard' && places.length > 0) {
    const per = balance.buildings.vineyard.jobs.vintner;
    return { building: places.sort(oldestFirst)[Math.floor(i / per) % places.length], slot: i % per };
  }
  const building = places[i % places.length];
  return building && { building, slot: Math.floor(i / places.length) };
}

export function sharedBuilding(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): Building | undefined {
  return sharedPlace(s, v, job, kind)?.building;
}
