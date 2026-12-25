import balance from './balance.json';
// Otherwise only type imports and pure geometry: both `orders.ts` and `rounds.ts` use this, and they must not import each other in a circle.
import { fieldArea, fieldPlaces } from './fieldShape';
import type { Building, BuildingKind } from './map';
import type { GameState, Job, Villager } from './state';

/** Vineyards and orchards are filled oldest first, one after the other, so new plantings are worked only when the old are full. */
const oldestFirst = (a: Building, b: Building) => (a.built?.day ?? -Infinity) - (b.built?.day ?? -Infinity) || a.id - b.id;

/**
 * The field each of `count` farmers works, in turn, and their turn on it: the field with a free place and the most land
 * for each farmer on it, and once every place is taken, simply the most land for each.
 */
export function shareOutFarmers(fields: Building[], count: number): { building: Building; slot: number }[] {
  const state = fields.map((building) => ({ building, area: fieldArea(building), places: fieldPlaces(building), crew: 0 }));
  return Array.from({ length: count }, () => {
    const free = state.filter((f) => f.crew < f.places);
    const open = free.length ? free : state;
    const best = open.reduce((a, b) => (b.area / (b.crew + 1) > a.area / (a.crew + 1) + 1e-6 ? b : a));
    return { building: best.building, slot: best.crew++ };
  });
}

/**
 * The finished building of `kind` that this villager works from, and their turn among those sharing it: the workers of
 * `job` are shared out among the buildings in turn (vintners and fruit growers fill the oldest plantings first).
 */
export function sharedPlace(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): { building: Building; slot: number } | undefined {
  const places = s.buildings.filter((b) => b.kind === kind && b.done);
  const i = s.villagers.filter((o) => o.job === job).indexOf(v);
  if (kind === 'field') return places.length && i >= 0 ? shareOutFarmers(places, i + 1)[i] : undefined;
  if ((kind === 'vineyard' || kind === 'orchard') && places.length > 0) {
    const per = kind === 'orchard' ? balance.buildings.orchard.jobs.fruitGrower : balance.buildings.vineyard.jobs.vintner;
    return { building: places.sort(oldestFirst)[Math.floor(i / per) % places.length], slot: i % per };
  }
  const building = places[i % places.length];
  return building && { building, slot: Math.floor(i / places.length) };
}

export function sharedBuilding(s: GameState, v: Villager, job: Job, kind: BuildingKind | null): Building | undefined {
  return sharedPlace(s, v, job, kind)?.building;
}
