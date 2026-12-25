/**
 * What a field's size is worth: how many farmers it takes, how much land each of them has to work, and what it costs.
 * A standard field is `buildings.field` (225 m2, two farmers); everything here follows from it.
 */
import balance from './balance.json';
import { effectiveBuildingCost } from './cultures';
import { AREA_PER_FARMER, boxRound, edgeGap, fieldArea, fieldPlaces, joinShapes, ringsOf, STANDARD_AREA } from './fieldShape';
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

/** Whether a field is being moved, as one in an older save may be: it is left as it is until it stands again. */
export const fieldMoving = (b: Building): boolean => b.takeDown !== undefined || b.moveFrom !== undefined;

/** Field land sown in all, in standard fields; a save from before this was counted starts at its fields built. */
export const sownFields = (s: Pick<GameState, 'sownFields' | 'built'>): number => s.sownFields ?? s.built.field ?? 0;

/**
 * Makes one field of a newly finished one and every finished field it touches. The largest stays, with its furrows and its
 * history; the others become part of it. The land under crops counts towards the deeds, however many fields it makes,
 * and the newly sown part towards the goal to sow more.
 */
export function mergeField(s: GameState, b: Building): void {
  let shape = ringsOf(b);
  s.sownFields = sownFields(s) + fieldArea(b) / STANDARD_AREA;
  const absorbed: Building[] = [];
  for (let more = true; more; ) {
    more = false;
    for (const f of finishedFields(s)) {
      if (f === b || absorbed.includes(f) || fieldMoving(f) || edgeGap(shape, ringsOf(f)) > balance.fields.joinReach) continue;
      const joined = joinShapes(shape, ringsOf(f));
      // Parts that only meet at a corner stay two fields.
      if (joined?.length !== 1) continue;
      shape = joined[0];
      absorbed.push(f);
      more = true;
    }
  }
  if (absorbed.length) {
    const all = [b, ...absorbed];
    const keeper = all.reduce((a, c) => (fieldArea(c) > fieldArea(a) + 1e-6 || (fieldArea(c) > fieldArea(a) - 1e-6 && c.id < a.id) ? c : a));
    const paid: Partial<Resources> = {};
    for (const f of all) for (const r of RESOURCES) if (fieldPaid(s, f)[r]) paid[r] = (paid[r] ?? 0) + fieldPaid(s, f)[r]!;
    const gone = new Set(all.filter((f) => f !== keeper).map((f) => f.id));
    const required = all.reduce((t, f) => t + f.required, 0);
    Object.assign(keeper, boxRound(shape, keeper.rot), { shape, paid, required, progress: required });
    s.buildings = s.buildings.filter((f) => !gone.has(f.id));
    for (const p of s.map.pads) if (gone.has(p.ownerId)) p.ownerId = keeper.id;
    for (const v of s.villagers) if (v.task?.type === 'build' && gone.has(v.task.buildingId)) v.task.buildingId = keeper.id;
  }
  const land = finishedFields(s).reduce((t, f) => t + fieldArea(f), 0);
  s.built.field = Math.max(s.built.field ?? 0, Math.floor(land / STANDARD_AREA + 1e-6));
}
