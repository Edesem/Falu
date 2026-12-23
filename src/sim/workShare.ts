// Only type imports: both `orders.ts` and `rounds.ts` use this, and they must not import each other in a circle.
import type { Building, BuildingKind } from './map';
import type { GameState, Job, Villager } from './state';

/** The finished building of `kind` that this villager works from: the workers of `job` are shared out among them in turn. */
export function sharedBuilding(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): Building | undefined {
  const places = s.buildings.filter((b) => b.kind === kind && b.done);
  const i = s.villagers.filter((o) => o.job === job).indexOf(v);
  return places[i % places.length];
}
