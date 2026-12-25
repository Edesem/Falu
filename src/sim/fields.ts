/**
 * What a field's size is worth: how many farmers it takes, how much land each of them has to work, and what it costs.
 * A standard field is `buildings.field` (225 m2, two farmers); everything here follows from it.
 */
import balance from './balance.json';
import { effectiveBuildingCost } from './cultures';
import { AREA_PER_FARMER, fieldArea, fieldPlaces, STANDARD_AREA } from './fieldShape';
import type { Building } from './map';
import { RESOURCES, type GameState, type Resources, type Villager } from './state';
import { shareOutFarmers } from './workShare';

const SPEC = balance.buildings.field;
export { AREA_PER_FARMER, fieldArea, fieldPlaces, STANDARD_AREA };

export const finishedFields = (s: Pick<GameState, 'buildings'>): Building[] => s.buildings.filter((b) => b.kind === 'field' && b.done);

export const farmerPlaces = (s: Pick<GameState, 'buildings'>): number => finishedFields(s).reduce((t, b) => t + fieldPlaces(b), 0);

/**
 * The part of a full day's output a farmer gets from their field: all of it while the field has 112.5 m2 for each of its
 * farmers, less when they are crowded. Anyone who is no farmer, or has no field, is not held back. Someone only asking
 * what farming would bring them is counted as one more.
 */
export function landShare(s: GameState, v: Villager): number {
  if (v.job !== 'farmer') return 1;
  const fields = finishedFields(s);
  if (!fields.length) return 1;
  const farmers = s.villagers.filter((o) => o.job === 'farmer');
  let i = farmers.indexOf(v);
  if (i < 0) {
    i = farmers.findIndex((o) => o.id === v.id);
    if (i < 0) i = farmers.push(v) - 1;
  }
  const places = shareOutFarmers(fields, farmers.length);
  const mine = places[i].building;
  const crew = places.filter((p) => p.building === mine).length;
  return Math.min(1, fieldArea(mine) / AREA_PER_FARMER / crew);
}

/** What a piece of field of this size costs today, the village's discounts counted. */
export function fieldPrice(s: GameState, area: number): Partial<Resources> {
  const whole = effectiveBuildingCost(s, 'field');
  const price: Partial<Resources> = {};
  for (const r of RESOURCES) if (whole[r]) price[r] = Math.ceil((whole[r]! * area) / STANDARD_AREA - 1e-6);
  return price;
}

/** What was paid for a field, or its plain price if it came with the village. */
export const fieldPaid = (s: GameState, b: Building): Partial<Resources> => b.paid ?? fieldPrice(s, fieldArea(b));

export const fieldBuildPoints = (area: number): number => (SPEC.buildPoints * area) / STANDARD_AREA;
