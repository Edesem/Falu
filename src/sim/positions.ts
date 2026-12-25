import { sexOf } from './names';
import { isGone } from './away';
import { findSite, siteDone } from './sites';
import balance from './balance.json';
import type { Building, BuildingKind, Region, Stream } from './map';
import { calendarOf } from './calendar';
import { attendsFono, fonoOpen, isYoung } from './fonoAttendance';
import { festivalById, festivalIdToday, singsToday, preparedToday, paradeToday } from './festival';
import { obstacleSignature } from './pathfinding';
import { JOB_SPECS } from './jobs';
import { bankPoint, distanceToWater, riverBankPoint } from './world';
import { hoursOn, leaveWorkOn } from './dayHours';
import { doorPoint, gatherSpot, homePoint, standingSpot, builderSpot, yardOf, yardPoint, houseSpot, villageCentre, familyHouse, tooFarForHome, wakesAt, walkerSpot, walkUnitsPerDay, roundSpot, setOutToday, WORK_DAY, bedOf, wayTo, staysPut } from './orders';
import type { Spot } from './doors';
import { buildSpot, edgeSpot, slotPoint } from './slots';
import { companySpot, STAGE_HOLDS, stageSpot } from './greenLayout';
import { hasWayOut } from './pathfinding';
import { builderSite } from './houseUpgrades';
import { pavingSpot } from './roadwork';
import { aside, inSolid, WORKED_INSIDE } from './solid';
import { sharedBuilding, sharedPlace } from './workShare';
import { travelAlong, travelLength } from './roads';
import { paradeRoute, paradeSpot } from './parade';
import { strollPosition, strolls, wayBackEnd } from './stroll';
import type { GameState, Lead, Villager } from './state';

const O = balance.orders;

export type Point = [number, number];

const WORK_BUILDING: Partial<Record<string, BuildingKind>> = {
  farmer: 'field',
  woodcutter: 'woodcutterHut',
  miner: 'quarry',
  gatherer: 'gatherersHut',
  reedCutter: 'reedBed',
  clayDigger: 'clayPit',
  musician: 'green',
  spinner: 'spinningHouse',
  miller: 'mill',
  baker: 'bakery',
  woolSpinner: 'spinningHouse',
  shepherd: 'sheepfold',
  embroiderer: 'embroideryWorkshop',
  milker: 'cowshed',
  cheesemaker: 'dairy',
  vintner: 'vineyard',
  fruitGrower: 'orchard',
  distiller: 'still',
  saltBoiler: 'saltWorks',
  pondKeeper: 'fishPond',
  carver: 'carverWorkshop',
};

export const homeOf = (s: GameState, v: Villager): Point => homePoint(s, v);

/**
 * Fishers stand on the bank of the lake (beside its polygon's vertices, spread around it) or of a river (a creek only when it is the map's only water),
 * whichever is nearest the village, sharing out between waters of about the same distance.
 */
function pondEdge(s: GameState, i: number): Point {
  const pond = s.map.regions.find((r) => r.kind === 'pond');
  const here = villageCentre(s);
  // The spot depends only on the water and where the village stands, which seldom change, but it is asked for every villager at
  // every moment of the day the fog is lifted along: kept per lake and stream list, by village centre, water count and fisher.
  // Like the other water caches (region boxes, edge grids), this relies on regions and streams being replaced, never edited in place.
  let byStreams = bankSpots.get(pond ?? NO_POND);
  if (!byStreams) bankSpots.set(pond ?? NO_POND, (byStreams = new WeakMap()));
  const streamList = s.map.streams ?? NO_STREAMS;
  let spots = byStreams.get(streamList);
  if (!spots) byStreams.set(streamList, (spots = new Map()));
  const key = `${here[0]},${here[1]},${s.map.regions.length},${i}`;
  let spot = spots.get(key);
  if (!spot) spots.set(key, (spot = findPondEdge(s, pond, here, i)));
  return [spot[0], spot[1]];
}

const NO_POND = {};
const NO_STREAMS: Stream[] = [];
const bankSpots = new WeakMap<object, WeakMap<readonly Stream[], Map<string, Point>>>();

function findPondEdge(s: GameState, pond: Region | undefined, here: [number, number], i: number): Point {
  type Source = { dist: number; at: (n: number) => Point };
  const sources: Source[] = [];
  if (pond) {
    const dist = pond.points.reduce((best, p) => Math.min(best, Math.hypot(p[0] - here[0], p[1] - here[1])), Infinity);
    sources.push({
      dist,
      at: (n) => {
        // A stream running into the lake can cover the bank spot: take the next one round the shore.
        let p = bankPoint(pond, n * 7, O.bankGap);
        for (let k = 1; k < pond.points.length && distanceToWater(s.map, p[0], p[1], O.bankGap) < O.bankGap * balance.map.streams.bankClearance; k++) p = bankPoint(pond, n * 7 + k, O.bankGap);
        return p;
      },
    });
  }
  // Rivers are fished; creeks only when the map has no lake and no river.
  const streams = s.map.streams ?? [];
  const fishable = sources.length || streams.some((st) => st.kind === 'river') ? streams.filter((st) => st.kind === 'river') : streams;
  for (const river of fishable) {
    const dist = river.points.reduce((best, p) => Math.min(best, Math.hypot(p[0] - here[0], p[1] - here[1])), Infinity);
    sources.push({
      dist,
      at: (n) => {
        // Where the river bends back on itself or meets the lake the bank can be water: take the next spot along instead.
        let p = riverBankPoint(river, here, n, O.bankGap, balance.map.streams.fisherSpacing, s.map);
        for (let k = 1; k < balance.map.streams.bankRetries && distanceToWater(s.map, p[0], p[1], O.bankGap) < O.bankGap * balance.map.streams.bankClearance; k++) p = riverBankPoint(river, here, n + 2 * k, O.bankGap, balance.map.streams.fisherSpacing, s.map);
        return p;
      },
    });
  }
  if (!sources.length) return villageCentre(s);
  sources.sort((a, b) => a.dist - b.dist);
  const near = sources.filter((src) => src.dist <= sources[0].dist + balance.map.streams.fisherSpread);
  return near[i % near.length].at(Math.floor(i / near.length));
}

export { slotPoint };

export { yardPoint, yardOf, staysPut };

/** The building this villager's job is done at (`workplaceOf` says where they stand), if the village has one. */
export function workBuildingOf(s: GameState, v: Villager): Building | undefined {
  return sharedBuilding(s, v, v.job, WORK_BUILDING[v.job] ?? null);
}

export function workplaceOf(s: GameState, v: Villager): Point {
  if (staysPut(s, v)) return [v.stay!.x, v.stay!.y];
  // Work that yields nothing this season (fields in winter) is done indoors.
  if (v.job !== 'idle' && v.job !== 'builder' && JOB_SPECS[v.job]?.perDay[calendarOf(s.day).season] === 0) return homeOf(s, v);
  const coworkers = s.villagers.filter((o) => o.job === v.job);
  const i = coworkers.indexOf(v);
  if (v.job === 'fisher') return pondEdge(s, i);
  if (v.job === 'builder') {
    const site = builderSite(s);
    if (site) return builderSpot(s, site, v);
    return homeOf(s, v);
  }
  const place = sharedPlace(s, v, v.job, WORK_BUILDING[v.job] ?? null);
  if (!place) return homeOf(s, v);
  const { building: b, slot } = place;
  // Musicians practise on the green's stage; more of them than it holds, on the grass.
  if (b.kind === 'green') return stageSpot(b, slot) ?? companySpot(b, slot, true);
  // Walls are worked from outside; only open ground is stood in.
  return WORKED_INSIDE.includes(b.kind) ? slotPoint(b, slot) : edgeSpot(s, b, slot);
}

/** The point a fraction of the way along the way between two points, which goes round buildings, plots, trees and water. */
function lerp(s: GameState, a: Spot, b: Spot, t: number): Point {
  return travelAlong(s.map, wayTo(s, a, b), t);
}

/** How far it is to walk between two points, by the same way. */
const walkLength = (s: GameState, a: Spot, b: Spot): number => travelLength(s.map, wayTo(s, a, b));

/**
 * The working day as fractions of a game day (see `daylight.ts` for the clock): set out at 08:00 (the walk lasts as long as the distance needs, so someone who works far off starts later),
 * work from arrival until `WORK_ENDS`, then walk home and be there for the night. `AT_WORK` is when idle villagers start their stroll.
 */
const { atWork: AT_WORK } = WORK_DAY;
// The evening company (fonó, carol singers, festival) meets at `gatherAt` and parts at `partAt` (`dayHours.ts`): those
// with further to walk come later, and everyone walks home at a walking pace.
/** The fraction of today at which the evening's company breaks up: later when there is a festival. */
export function partsAt(s: GameState): number {
  const h = hoursOn(s.day);
  return festivalIdToday(s) ? h.festivalPartAt : h.partAt;
}

/** Where one of the evening's company stands round the fonó, spread out so nobody shares a spot. */
function fonoSpot(s: GameState, v: Villager): Point | null {
  if (!fonoOpen(s) || !attendsFono(v)) return null;
  const fono = s.buildings.find((b) => b.kind === 'spinningHouse' && b.done);
  if (!fono) return null;
  // From the villager's id, not their place in a list, so nobody jumps when someone else joins or leaves the evening.
  const angle = v.id * 2.4; // the golden angle, so they fan out
  const r = 0.95 + 0.15 * (v.id % 3);
  const [x, y]: Point = [fono.x + Math.cos(angle) * r, fono.y + Math.sin(angle) * r];
  const open = !inSolid(s.buildings, x, y, balance.orders.collision.bodyRadius) && hasWayOut(s, [x, y]);
  return open ? [x, y] : edgeSpot(s, fono, v.id);
}

/** Whether this villager goes to the green today: a festival was held and the village has its green. Children come too; someone sent to a spot does not. */
export function festivalGathering(s: GameState, v: Villager): boolean {
  const id = festivalIdToday(s);
  if (v.task?.type === 'go' || !id || festivalById(id).walk === 'houses') return false;
  return s.buildings.some((b) => b.kind === 'green' && b.done);
}

/** Whether it is the festival evening for this villager: they have left work and are at the green or on the way there or back. */
export function festivalEvening(s: GameState, v: Villager, dayFraction: number): boolean {
  return dayFraction >= leaveWorkOn(s.day) && festivalGathering(s, v);
}

/** The carol singers' round as last worked out, with the length of each leg between its stops. */
const rounds = new WeakMap<GameState, { key: string; stops: Point[]; lengths?: number[] }>();

/** Where the singers meet: at the fonó's door, unless a neighbour's wall is right against it; then before another side of it. */
function meetingSpot(s: GameState, fono: Building): Point {
  const doors = [0, 2, 1, -1].map((quarter) => doorPoint({ ...fono, rot: fono.rot + (quarter * Math.PI) / 2, h: quarter % 2 ? fono.w : fono.h }));
  return doors.find(([x, y]) => !inSolid(s.buildings, x, y, balance.orders.collision.bodyRadius)) ?? doors[0];
}

/** The round, kept until something it is made of changes: it is asked for every singer on every frame. */
function carolRound(s: GameState) {
  const key = `${obstacleSignature(s)}|${s.buildings.map((b) => `${b.x},${b.y},${b.done},${b.familyId}`).join(';')}`;
  let round = rounds.get(s);
  if (round?.key === key) return round;
  const stops: Point[] = [];
  const fono = s.buildings.find((b) => b.kind === 'spinningHouse' && b.done);
  if (fono) stops.push(meetingSpot(s, fono));
  for (const b of s.buildings) if (b.kind === 'house' && b.done && b.familyId !== undefined) stops.push(houseSpot(s, b));
  rounds.set(s, (round = { key, stops }));
  return round;
}

/** The stops of the carol singers' round: the fonó they meet at, then the door of every occupied house. */
export function carolRoute(s: GameState): Point[] {
  return carolRound(s).stops;
}

/** Whether this villager is out carolling at this fraction of the day: a singer, on a day a festival that walks house to house was held, between the fonó hour and the walk home. */
export function carolling(s: GameState, v: Villager, dayFraction: number): boolean {
  if (v.task?.type === 'go' || dayFraction < hoursOn(s.day).gatherAt || dayFraction >= partsAt(s)) return false;
  return singsToday(s, v.id) && carolRoute(s).length > 0;
}

/** How far a singer keeps to one side, by villager id, so they walk as a group and not as one figure. */
const SPREAD = 0.4;
function spread(s: GameState, p: Point, v: Villager): Point {
  const angle = v.id * 2.4;
  // Right up to the walls: the round stops at doors, where a body's room would leave them all on one spot.
  return aside(s.buildings, p, [Math.cos(angle) * SPREAD, Math.sin(angle) * SPREAD], 0);
}

/**
 * Where a singer is on the round: walking the stops at an even pace between the fonó hour and the end of the evening, never faster
 * than anyone walks. It begins at `begins`, which is later for a singer with far to come. In a big village the evening ends before the last houses, and they go home from where they got to.
 */
function carolSpot(s: GameState, v: Villager, dayFraction: number, begins = hoursOn(s.day).gatherAt): Point | null {
  if (v.task?.type === 'go' || !singsToday(s, v.id)) return null;
  const round = carolRound(s);
  const route = round.stops;
  if (route.length === 0) return null;
  const lengths = (round.lengths ??= route.slice(1).map((p, i) => walkLength(s, route[i], p)));
  const total = lengths.reduce((a, b) => a + b, 0);
  const { gatherAt } = hoursOn(s.day);
  const partAt = partsAt(s);
  const evening = partAt - gatherAt;
  const out = Math.min(evening, Math.max(0, Math.min(dayFraction, partAt) - begins));
  let walked = out * Math.min(walkUnitsPerDay(s), total / evening);
  for (let i = 0; i < lengths.length; i++) {
    if (walked <= lengths[i] || i === lengths.length - 1) {
      const p = lerp(s, route[i], route[i + 1], lengths[i] === 0 ? 1 : Math.min(1, walked / lengths[i]));
      return spread(s, p, v);
    }
    walked -= lengths[i];
  }
  return spread(s, route[0], v);
}

/** Whether this villager is one of those who dance: the young singles. */
const dances = (v: Villager): boolean => v.age >= balance.fono.minAge && isYoung(v);

/** Where one of the festival's company stands: the musicians on the green's stage, the dancers in the ring, the others round it. */
function greenSpot(s: GameState, v: Villager): Point | null {
  if (!festivalGathering(s, v)) return null;
  const green = s.buildings.find((b) => b.kind === 'green' && b.done);
  if (!green) return null;
  // Their place among those who do the same: everyone counts, there or not, so sending one away moves nobody else.
  const part = (o: Villager) => (o.job === 'musician' ? 'play' : dances(o) ? 'dance' : 'watch');
  const mine = part(v);
  let slot = 0;
  for (const o of s.villagers) {
    if (o === v) break;
    if (part(o) === mine) slot++;
  }
  // Musicians the stage has no room for join the dancers, after the last of them.
  const among = mine === 'play' ? slot - STAGE_HOLDS + s.villagers.filter((o) => part(o) === 'dance').length : slot;
  const at = (mine === 'play' ? stageSpot(green, slot) : undefined) ?? companySpot(green, among, mine !== 'watch', festivalIdToday(s));
  // The company reaches past the edge of the green, where a house or a plot may stand.
  const plots = s.plots as unknown as Building[];
  const room = balance.orders.collision.bodyRadius;
  const open = !inSolid(s.buildings, ...at, room) && !inSolid(plots, ...at, room) && hasWayOut(s, at);
  return open ? at : edgeSpot(s, green, v.id, plots);
}

/** Whether this villager is dancing at the green at this fraction of the day: the young singles and the musicians, while the gathering lasts. */
export function festivalDancing(s: GameState, v: Villager, dayFraction: number): boolean {
  if (!festivalGathering(s, v) || dayFraction < hoursOn(s.day).gatherAt || dayFraction >= partsAt(s)) return false;
  // Nobody dances while the parade is out.
  if (paradeToday(s) && dayFraction < balance.festival.parade.until && paradeRoute(s).length > 0) return false;
  return v.job === 'musician' || dances(v);
}

/** Whether this musician is out with the parade, playing as they walk. */
export function marchingMusician(s: GameState, v: Villager, dayFraction: number): boolean {
  if (v.job !== 'musician' || !festivalGathering(s, v)) return false;
  return dayFraction >= hoursOn(s.day).gatherAt && dayFraction < balance.festival.parade.until && paradeRoute(s).length > 0;
}

/** Whether this villager wears a carnival mask at this fraction of the day: from leaving work to the end of the evening. */
export function festivalMasked(s: GameState, v: Villager, dayFraction: number): boolean {
  const id = festivalIdToday(s);
  if (!id || !festivalById(id).masks || !festivalEvening(s, v, dayFraction) || dayFraction >= partsAt(s)) return false;
  return preparedToday(s, 'masks') || preparedToday(s, 'workshopMasks') || festivalDancing(s, v, Math.max(dayFraction, hoursOn(s.day).gatherAt));
}

/**
 * Whether this villager wears a flower crown at this fraction of the day, from leaving work to the end of the Midsummer
 * evening: a Romanian family's unmarried young women always, and every girl from six and every unmarried young woman
 * once the wreaths were made.
 */
export function festivalCrowned(s: GameState, v: Villager, dayFraction: number): boolean {
  const id = festivalIdToday(s);
  if (!id || !festivalById(id).crowns || sexOf(v) !== 'f' || !festivalEvening(s, v, dayFraction) || dayFraction >= partsAt(s)) return false;
  // Unmarried, betrothed or not; a widow is no maiden.
  const young = v.spouseId === undefined && !v.widowed && v.age >= balance.life.marriageAge[0] && v.age <= balance.life.marriageAge[1];
  if (young && s.families.find((f) => f.id === v.familyId)?.culture === 'romanian') return true;
  return preparedToday(s, 'wreaths') && (young || (v.age >= balance.festival.crownFromAge && v.age < balance.life.marriageAge[0]));
}

export { standingSpot };

/** Whether this villager has somewhere to be after the working day: the green, the fonó or the carol round. */
export const goesOut = (s: GameState, v: Villager): boolean => !!(greenSpot(s, v) ?? fonoSpot(s, v) ?? carolSpot(s, v, hoursOn(s.day).gatherAt));

/**
 * Where someone on a build order is during the working day, `w` from 0 (starting work) to 1 (stopping): at the site.
 * (A gatherer is not on a schedule: the sim plays their walking and working live and `gatherSpot` says where they are.)
 */
function workPosition(s: GameState, v: Villager): ((w: number) => Point) | null {
  const t = v.task;
  if (!t || t.type !== 'build') return null;
  const site = findSite(s, t.buildingId);
  if (!site || siteDone(site)) return null;
  const at = buildSpot(s, site, v.id);
  return () => at;
}

/**
 * Someone sent to work from a spot the player moved them to walks from that spot into their work route,
 * blending towards where the route has them, so neither end of the walk jumps.
 */
function fromLead(s: GameState, v: Villager, dayFraction: number, route: Point): Point {
  const lead = v.task ? (v.task.type === 'build' ? v.task.lead : undefined) : v.lead;
  if (!lead) return route;
  const elapsed = s.day - lead.day + dayFraction - lead.at;
  if (elapsed < 0) return [lead.x, lead.y];
  const days = walkLength(s, [lead.x, lead.y], route) / walkUnitsPerDay(s, lead.day); // the pace when they set out, so a season change mid-walk doesn't rewind them
  if (elapsed >= days) return route;
  return lerp(s, [lead.x, lead.y], route, elapsed / days);
}

/**
 * Where this villager pitches their tent tonight, if they do: where they stand when dark falls (`WORK_DAY.leaveWork`), when
 * that is too far from home. Someone with an evening out (a festival, the fonó, carolling) goes there and sleeps at home.
 */
export function campTonight(s: GameState, v: Villager): Point | undefined {
  if (isGone(s, v.id)) return undefined;
  if (s.campsOn === s.day) return v.tent && [v.tent.x, v.tent.y];
  const at = routePosition(s, v, leaveWorkOn(s.day), true);
  if (!tooFarForHome(s, bedOf(s, v) ?? yardOf(s, v), at)) return undefined;
  return v.task?.type !== 'go' && goesOut(s, v) ? undefined : at;
}

/** When dark falls, settles who camps tonight and where. Does nothing if tonight is settled. */
export function settleCamps(s: GameState): void {
  if (s.campsOn === s.day) return;
  for (const v of s.villagers) {
    const at = campTonight(s, v);
    if (at) v.tent = { x: at[0], y: at[1] };
    else delete v.tent;
  }
  s.campsOn = s.day;
}

/** At the end of the day, tonight's camps become where the next day starts from. */
export function wakeInCamps(s: GameState): void {
  settleCamps(s);
  for (const v of s.villagers) {
    const tent = v.tent;
    delete v.tent;
    if (!tent) {
      delete v.camp;
      continue;
    }
    v.camp = tent;
    // Whatever walk they were on ends at the tent.
    v.lead = undefined;
    if (v.task?.type === 'build') v.task.lead = undefined;
    if (v.task?.type === 'gather') v.task.from = { ...tent };
  }
  s.campsOn = undefined;
}

/** The fraction of today at which a walk home from an earlier day's `lead` gets in (negative when it is long over). */
function arrivalToday(s: GameState, lead: Lead, home: Spot): number {
  return lead.at + walkLength(s, [lead.x, lead.y], home) / walkUnitsPerDay(s, lead.day) - (s.day - lead.day);
}

/**
 * The fraction of today until which a stroller is still on the way back from where an order or a finished build left them
 * (`lead`), or undefined when they are not. That walk opens the fog; the strolling after it does not.
 * One that is still under way when the working day ends runs on into the evening, to the end of the day.
 */
export function walkingBackUntil(s: GameState, v: Villager): number | undefined {
  const lead = v.lead;
  if (!lead || !strolls(v)) return undefined;
  if (lead.day < s.day) {
    const arrives = arrivalToday(s, lead, staysPut(s, v) ? [v.stay!.x, v.stay!.y] : yardOf(s, v));
    return arrives > 0 ? Math.min(1, arrives) : undefined;
  }
  if (lead.at >= leaveWorkOn(s.day)) return 1;
  villagerPosition(s, v, lead.at, true); // lays the walk out
  const end = wayBackEnd(s, v.id);
  if (end === undefined) return undefined; // left close enough to home that there is nothing to walk back
  return end < leaveWorkOn(s.day) ? end : 1;
}

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home (by way of the fonó on winter evenings) and sleep, or camp when home is too far. */
export function villagerPosition(s: GameState, v: Villager, dayFraction: number, atYard = false): Point {
  const camp = dayFraction >= leaveWorkOn(s.day) ? campTonight(s, v) : undefined;
  return camp ?? routePosition(s, v, dayFraction, atYard);
}

/** `villagerPosition` for a day that ends at home. */
function routePosition(s: GameState, v: Villager, dayFraction: number, atYard: boolean): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = atYard ? yardOf(s, v) : house;
  // In the view a day starts on the doorstep and ends indoors. Whoever has no house sleeps in the barn, but a new game finds them out in the open.
  const door = atYard && (s.day > 0 || dayFraction >= leaveWorkOn(s.day) || familyHouse(s, v)) ? bedOf(s, v) : undefined;
  // Whoever camped last night starts from there.
  const bed: Spot | undefined = dayFraction >= leaveWorkOn(s.day) ? door : v.camp ? wakesAt(s, v) : door?.step;
  // A move order keeps its own day, stretched for far spots.
  if (v.task && v.task.type === 'go') return walkerSpot(s, v.task, bed ?? home, dayFraction, bedOf(s, v) ?? yardOf(s, v));
  const route = routinePosition(s, v, dayFraction, house, home, bed);
  if (strolls(v) && v.lead) {
    // A stroll sets out from today's lead itself, so there is nothing to walk back from.
    if (v.lead.day === s.day && v.lead.at < leaveWorkOn(s.day)) return route;
    // Yesterday's walk home may still be under way. It ends at the door, not at a stroll that moves every moment (and would need a new route each time).
    if (v.lead.day < s.day) {
      const walk = fromLead(s, v, dayFraction, home);
      return walk === home ? route : walk;
    }
  }
  return v.task?.type === 'gather' ? route : fromLead(s, v, dayFraction, route);
}

function routinePosition(s: GameState, v: Villager, dayFraction: number, house: Point, home: Point, bed?: Spot): Point {
  const { leaveWork, gatherAt } = hoursOn(s.day);
  const partAt = partsAt(s);
  // Someone left standing by a finished building waits there through the day, and only goes home to sleep.
  if (staysPut(s, v)) house = home = [v.stay!.x, v.stay!.y];
  let workAt = workPosition(s, v);
  const task = v.task;
  if (task?.type === 'gather') {
    // Played live by the sim: where they are now inside the working day, and where they were when it ended after.
    const here = gatherSpot(s, v, task);
    const dusk: Point = task.dusk ? [task.dusk.x, task.dusk.y] : here;
    workAt = (w) => (w >= 1 ? dusk : here);
  }
  const paving = v.job === 'builder' && !task ? v.paving : undefined;
  if (paving) {
    // Played live, like a round.
    const here = pavingSpot(s, v);
    workAt = () => here;
  }
  const round = v.round;
  if (!workAt && round && round.job === v.job) {
    const here = roundSpot(s, round);
    const dusk: Point = round.dusk ? [round.dusk.x, round.dusk.y] : here;
    workAt = (w) => (w >= 1 ? dusk : here);
  }
  if (!workAt && strolls(v)) {
    const anchor = staysPut(s, v) ? home : yardOf(s, v);
    let setOut = v.lead?.day === s.day && v.lead.at < leaveWork ? v.lead : undefined;
    // Yesterday's walk home that runs on into this morning: the stroll begins when they get in.
    if (v.lead && v.lead.day < s.day) {
      const arrives = arrivalToday(s, v.lead, home);
      if (arrives > AT_WORK) setOut = { x: anchor[0], y: anchor[1], day: s.day, at: arrives };
    }
    // From a camp the day starts with the walk back, however long it is.
    if (!setOut && v.camp) setOut = { ...v.camp, day: s.day, at: 0 };
    if (setOut && dayFraction < leaveWork) return strollPosition(s, v, anchor, dayFraction, setOut);
    workAt = (w) => strollPosition(s, v, anchor, AT_WORK + w * (leaveWork - AT_WORK), setOut);
  }
  if (!workAt) {
    const job = workplaceOf(s, v);
    const work = job[0] === house[0] && job[1] === house[1] ? home : job;
    workAt = () => work;
  }
  const pace = walkUnitsPerDay(s);
  const night: Spot = bed ?? home;
  // Each leg takes as long as the distance needs at the walking pace, within its window of the day, then they stand and wait.
  const leg = (from: Spot, to: Spot, start: number, window: number): Point => {
    const days = Math.min(window, walkLength(s, from, to) / pace);
    return days <= 0 || dayFraction >= start + days ? to : lerp(s, from, to, Math.max(0, dayFraction - start) / days);
  };
  // Gatherers and rounds are followed live from their first step; a gatherer who has not taken it at first light is still at home.
  const live = !!round || (task?.type === 'gather' && (dayFraction > 0 || task.legT > 0));
  // A builder moved on during the day walks from where they were (`fromLead`), not from the door.
  const movedOn = (task?.type === 'build' && setOutToday(s, task.lead)) || (!task && v.job === 'builder' && setOutToday(s, v.lead));
  if (movedOn && dayFraction < leaveWork && !paving) return workAt((dayFraction - AT_WORK) / (leaveWork - AT_WORK));
  if (dayFraction <= AT_WORK && !live && !paving) return leg(night, workAt(0), 0, strolls(v) ? AT_WORK : leaveWork);
  // Whoever works far off is still on the way when the others start. Gatherers, rounds and strolls are followed live from their own start.
  if (dayFraction < leaveWork && task?.type !== 'gather' && !round && !paving && !strolls(v)) return leg(night, workAt((dayFraction - AT_WORK) / (leaveWork - AT_WORK)), 0, leaveWork);
  if (dayFraction < leaveWork) return workAt((dayFraction - AT_WORK) / (leaveWork - AT_WORK));
  const work = workAt(1);
  const meet = carolSpot(s, v, gatherAt);
  // When a singer can be at the fonó; one who cannot make it before the company parts goes like anyone else, below.
  const arrives = meet ? leaveWork + walkLength(s, work, meet) / pace : Infinity;
  if (meet && arrives <= partAt) {
    // A singer with far to come joins the round when they get to the fonó.
    const begins = Math.max(gatherAt, arrives);
    if (dayFraction < begins) return leg(work, meet, leaveWork, begins - leaveWork);
    const carol = carolSpot(s, v, dayFraction, begins) ?? meet;
    if (dayFraction < partAt) return carol;
    return leg(carol, night, partAt, 1 - partAt); // by now `carol` is where the round ended
  }
  const green = meet ? null : greenSpot(s, v);
  const spot = meet ?? green ?? fonoSpot(s, v);
  if (spot) {
    // Whoever has too far to come turns for home from where they got to when the company breaks up, rather than running there.
    const far = walkLength(s, work, spot);
    const got = (f: number): Point => (far === 0 ? spot : lerp(s, work, spot, Math.min(1, (Math.max(0, f - leaveWork) * pace) / far)));
    // Whoever reaches the green in time walks in the parade, when there is one; later comers wait there for it.
    const marches = !!green && paradeToday(s) && paradeRoute(s).length > 0 && leaveWork + far / pace <= gatherAt;
    if (dayFraction < partAt) return (marches && paradeSpot(s, v, dayFraction, spot)) || got(dayFraction);
    return leg(got(partAt), night, partAt, 1 - partAt);
  }
  // The walk home may run on past sunset: the night waits for the last one in (`bedtimeOf`).
  return leg(work, night, leaveWork, 1 - leaveWork);
}
