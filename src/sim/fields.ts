/**
 * What the size of drawn ground (a field, vineyard, orchard or reed bed) is worth: how many workers it takes, how much
 * land each of them needs, and what it costs. A standard one is `buildings.<kind>` (a field: 225 m2, two farmers).
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { effectiveBuildingCost } from './cultures';
import { AREA_PER_FARMER, areaPerWorker, boxRound, DRAWN_JOBS, edgeGap, fieldArea, fieldPlaces, joinShapes, ringsOf, standardArea, STANDARD_AREA } from './fieldShape';
import type { Building, DrawnKind } from './map';
import { RESOURCES, type GameState, type Resources, type Villager } from './state';
import { shareOutPlots } from './workShare';

export { AREA_PER_FARMER, fieldArea, fieldPlaces, STANDARD_AREA };

export const finishedPlots = (s: Pick<GameState, 'buildings'>, kind: DrawnKind): Building[] => s.buildings.filter((b) => b.kind === kind && b.done);

export const plotPlaces = (s: Pick<GameState, 'buildings'>, kind: DrawnKind): number => finishedPlots(s, kind).reduce((t, b) => t + fieldPlaces(b), 0);

export const farmerPlaces = (s: Pick<GameState, 'buildings'>): number => plotPlaces(s, 'field');

/** The drawn kind a job is worked on, if it is worked on one. */
export const plotOfJob = (job: string): DrawnKind | undefined => (Object.keys(DRAWN_JOBS) as DrawnKind[]).find((k) => DRAWN_JOBS[k] === job);

/**
 * The part of a full day's output a worker gets from their ground: all of it while it has a full share of land for each of
 * its workers (a field: 112.5 m2), less when they are crowded. Anyone who works no drawn ground, or has none, is not held
 * back. Someone only asking what such work would bring them is counted as one more.
 */
export function landShare(s: GameState, v: Villager): number {
  const kind = plotOfJob(v.job);
  if (!kind) return 1;
  const plots = finishedPlots(s, kind);
  if (!plots.length) return 1;
  const workers = s.villagers.filter((o) => o.job === v.job);
  let i = workers.indexOf(v);
  if (i < 0) {
    i = workers.findIndex((o) => o.id === v.id);
    if (i < 0) i = workers.push(v) - 1;
  }
  const places = shareOutPlots(kind, plots, workers.length);
  const mine = places[i].building;
  const crew = places.filter((p) => p.building === mine).length;
  return Math.min(1, fieldArea(mine) / areaPerWorker(kind) / crew);
}

/** What a piece of this size costs today, the village's discounts counted. */
export function fieldPrice(s: GameState, area: number, kind: DrawnKind = 'field'): Partial<Resources> {
  const whole = effectiveBuildingCost(s, kind);
  const price: Partial<Resources> = {};
  for (const r of RESOURCES) if (whole[r]) price[r] = Math.ceil((whole[r]! * area) / standardArea(kind) - 1e-6);
  return price;
}

/** What was paid for it, or its plain price if it came with the village. */
export const fieldPaid = (s: GameState, b: Building): Partial<Resources> => b.paid ?? fieldPrice(s, fieldArea(b), b.kind as DrawnKind);

export const fieldBuildPoints = (area: number, kind: DrawnKind = 'field'): number => (balance.buildings[kind].buildPoints * area) / standardArea(kind);

/** Whether it is being moved, as one in an older save may be: it is left as it is until it stands again. */
export const fieldMoving = (b: Building): boolean => b.takeDown !== undefined || b.moveFrom !== undefined;

/** How long after it is built a planting is grown: an orchard's trees sooner than a vineyard's vines. */
export const matureDays = (b: Building) => (b.kind === 'orchard' ? balance.orchard.matureYears : balance.vineyard.matureYears) * YEAR_DAYS;

/** A vineyard or orchard the village started with has no build day: it is old. */
export function isMature(state: GameState, b: Building): boolean {
  return b.done && (b.built === undefined || state.day - b.built.day >= matureDays(b));
}

/** Young vines or trees join only others planted within a season of them, so that an addition costs the first little time. */
function sameAge(s: GameState, a: Building, b: Building): boolean {
  if (a.kind !== 'vineyard' && a.kind !== 'orchard') return true;
  if (isMature(s, a) !== isMature(s, b)) return false;
  return isMature(s, a) || Math.abs(a.built!.day - b.built!.day) <= balance.daysPerSeason;
}

/** Field land sown in all, in standard fields; a save from before this was counted starts at its fields built. */
export const sownFields = (s: Pick<GameState, 'sownFields' | 'built'>): number => s.sownFields ?? s.built.field ?? 0;

/** Makes one of a finished one and every finished one of its kind and age that it touches. */
function join(s: GameState, b: Building): void {
  const kind = b.kind as DrawnKind;
  let shape = ringsOf(b);
  const absorbed: Building[] = [];
  for (let more = true; more; ) {
    more = false;
    for (const f of finishedPlots(s, kind)) {
      if (f === b || absorbed.includes(f) || fieldMoving(f) || !sameAge(s, b, f) || edgeGap(shape, ringsOf(f)) > balance.fields.joinReach) continue;
      const joined = joinShapes(shape, ringsOf(f));
      // Parts that only meet at a corner stay two.
      if (joined?.length !== 1) continue;
      shape = joined[0];
      absorbed.push(f);
      more = true;
    }
  }
  if (!absorbed.length) return;
  const all = [b, ...absorbed];
  // The largest stays, with its furrows and its history.
  const keeper = all.reduce((a, c) => (fieldArea(c) > fieldArea(a) + 1e-6 || (fieldArea(c) > fieldArea(a) - 1e-6 && c.id < a.id) ? c : a));
  const paid: Partial<Resources> = {};
  for (const f of all) for (const r of RESOURCES) if (fieldPaid(s, f)[r]) paid[r] = (paid[r] ?? 0) + fieldPaid(s, f)[r]!;
  const gone = new Set(all.filter((f) => f !== keeper).map((f) => f.id));
  const required = all.reduce((t, f) => t + f.required, 0);
  // Young ones count from the latest planting.
  if ((kind === 'vineyard' || kind === 'orchard') && !isMature(s, b)) keeper.built = all.reduce((a, c) => (c.built!.day > a.built!.day ? c : a)).built;
  Object.assign(keeper, boxRound(shape, keeper.rot), { shape, paid, required, progress: required });
  s.buildings = s.buildings.filter((f) => !gone.has(f.id));
  for (const p of s.map.pads) if (gone.has(p.ownerId)) p.ownerId = keeper.id;
  for (const v of s.villagers) if (v.task?.type === 'build' && gone.has(v.task.buildingId)) v.task.buildingId = keeper.id;
}

/**
 * Joins a newly finished one to its neighbours. The land under it counts towards the deeds, however many pieces it makes,
 * and newly sown field land towards the goal to sow more. Any vineyard, orchard or reed bed counts as one, however small.
 */
export function mergeField(s: GameState, b: Building): void {
  const kind = b.kind as DrawnKind;
  if (kind === 'field') s.sownFields = sownFields(s) + fieldArea(b) / STANDARD_AREA;
  join(s, b);
  const land = finishedPlots(s, kind).reduce((t, f) => t + fieldArea(f), 0);
  const whole = Math.floor(land / standardArea(kind) + 1e-6);
  s.built[kind] = Math.max(s.built[kind] ?? 0, kind === 'field' ? whole : Math.max(1, whole));
}

/** Plantings that have grown up beside old ones become one with them; asked once a day. The kinds that joined. */
export function joinGrown(s: GameState): Set<DrawnKind> {
  const joined = new Set<DrawnKind>();
  for (const b of [...s.buildings]) {
    if ((b.kind !== 'vineyard' && b.kind !== 'orchard') || !b.built || !s.buildings.includes(b) || !isMature(s, b)) continue;
    const before = s.buildings.length;
    join(s, b);
    if (s.buildings.length < before) joined.add(b.kind);
  }
  return joined;
}
