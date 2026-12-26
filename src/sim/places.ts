import balance from './balance.json';
import { isExplored, reveal } from './fog';
import { anyTreeWithin } from './nodeIndex';
import { addNearHome } from './nodes';
import { endTask, homeDoor, villageCentre, walkProgress } from './orders';
import { blockedAt, findPath } from './pathfinding';
import { PLACES, passingFor, placeDef } from './placeCards';
import { createRng } from './rng';
import { addLog, ageGroupOf, type GameState, type Place, type Villager } from './state';

export { PASSING_PLACES, PLACES, passingFor, placeDef } from './placeCards';

/**
 * Hidden places: an old orchard, a ruined chapel, a lookout rock and the like, scattered under the fog from the game's
 * seed. The village hears a rumour of one at a time, and any villager may also stumble on one. Someone sent there opens
 * its card (an event card, answered with `answerEvent`), and the next morning brings the next rumour. Each season one
 * passing place (travellers, stray sheep) turns up too and is gone when the season ends.
 */
const P = balance.places;

/** Whether the village knows of a place: someone has seen it, or has heard of it. */
export const isKnown = (p: Place): boolean => p.seenOn !== undefined || p.rumouredOn !== undefined;

export type Mark = '?' | '!';

/** What floats over a place: "?" while it is only a rumour, "!" once seen, nothing when it has been visited or nobody knows of it. */
export function placeMark(p: Place): Mark | null {
  if (!isKnown(p) || p.visitedOn !== undefined) return null;
  return p.seenOn === undefined ? '?' : '!';
}

/** The places the village knows of and has not been to yet. */
export const openPlaces = (s: GameState): Place[] => s.places.filter((p) => isKnown(p) && p.visitedOn === undefined);

const distance = (a: readonly [number, number], p: { x: number; y: number }) => Math.hypot(p.x - a[0], p.y - a[1]);

/** A free spot for a place, `reach` units from the village and apart from the others, or nothing when `tries` runs out. */
function freeSpot(s: GameState, rng: () => number, reach: readonly [number, number], hidden: boolean): [number, number] | undefined {
  const { width, height } = s.map;
  const centre = villageCentre(s);
  for (let i = 0; i < P.tries; i++) {
    const x = P.edge + rng() * (width - 2 * P.edge);
    const y = P.edge + rng() * (height - 2 * P.edge);
    const d = distance(centre, { x, y });
    if (d < reach[0] || d > reach[1] || (hidden && isExplored(s, x, y))) continue;
    if (s.places.some((q) => distance([x, y], q) < P.spacing)) continue;
    if (s.neighbours.some((n) => distance([x, y], n) < Math.max(P.spacing, n.radius + P.room))) continue;
    // Room to stand and to be seen: no trunk, rock, wall or water against it.
    if (anyTreeWithin(s.nodes, x, y, P.room, (n) => distance([x, y], n) < P.room)) continue;
    if (s.nodes.some((n) => n.kind !== 'tree' && distance([x, y], n) < P.room)) continue;
    const r = P.radius;
    if ([[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => blockedAt(s, x + dx, y + dy))) continue;
    return [x, y];
  }
  return undefined;
}

const nextPlaceId = (s: GameState) => s.places.reduce((m, p) => Math.max(m, p.id), 0) + 1;

/** Scatters the hidden places under the fog and gives the first rumour. For a new game, and for a save from before there were any. */
export function placeHiddenPlaces(s: GameState): void {
  const rng = createRng((s.rngSeed ^ 0x3c6ef372) >>> 0);
  s.places = [];
  const kinds = PLACES.map((d) => d.id);
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  for (const kind of kinds) {
    const at = freeSpot(s, rng, [P.minFromHome, Infinity], true);
    if (!at) break;
    s.places.push({ id: nextPlaceId(s), kind, x: at[0], y: at[1] });
  }
  giveRumours(s, P.rumoursAtOnce, false);
}

const WINDS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** The way from one spot to another, as one of eight winds (north is up the map). */
export function bearing(from: readonly [number, number], to: readonly [number, number]): string {
  const turn = Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 4);
  return WINDS[(Math.round(turn) + 8) % 8];
}

/** What people say about a place, and which way it lies. */
export function rumourText(s: GameState, p: Place): string {
  const centre = villageCentre(s);
  const d = distance(centre, p);
  const far = d < P.nearWalk ? 'a short walk' : d < P.farWalk ? 'a good walk' : 'a long walk';
  return `${placeDef(p.kind)?.rumour ?? ''} Look ${bearing(centre, [p.x, p.y])}, ${far} from home.`;
}

/** The newest path drawn and the bridge last finished: when they change, somewhere that was cut off is worth another look. So it is each new season, in case the forest was cleared. */
const lastPath = (s: GameState) => (s.map.paths.at(-1)?.id ?? 0) + 1e6 * (s.map.bridges?.at(-1)?.ownerId ?? 0);

/** Whether there is a way there from the village. Slow when there is not, so ask as seldom as possible. */
function canWalkTo(s: GameState, at: [number, number]): boolean {
  const v = s.villagers[0];
  return findPath(s, v ? homeDoor(s, v) : villageCentre(s), at, undefined, P.maxChecks) !== null;
}

/** The nearest place nobody has heard of that can be walked to. */
function nextUnheard(s: GameState): Place | undefined {
  const centre = villageCentre(s);
  return s.places
    .filter((q) => !isKnown(q))
    .sort((a, b) => distance(centre, a) - distance(centre, b))
    .find((p) => {
      // Across water with no bridge yet: no use hearing of it. Looking for a way that is not there is slow, so once per path drawn, bridge built and season.
      if (p.cutOff === lastPath(s)) return false;
      if (canWalkTo(s, [p.x, p.y])) return true;
      p.cutOff = lastPath(s);
      return false;
    });
}

/** Whether there is a place left that nobody has heard of and that can be walked to. */
export const unheardPlace = (s: GameState): boolean => nextUnheard(s) !== undefined;

/** Lets the village hear of up to `count` more places, the nearest that can be walked to first. Returns how many. */
export function giveRumours(s: GameState, count: number, tell = true): number {
  let given = 0;
  for (; given < count; given++) {
    const p = nextUnheard(s);
    if (!p) break;
    p.cutOff = undefined;
    p.rumouredOn = s.day;
    if (tell) s.news.push(`A rumour: ${rumourText(s, p)}`);
  }
  return given;
}

/** Marks and tells of any place whose ground has been seen. Returns whether there was one. */
export function noticePlaces(s: GameState): boolean {
  let found = false;
  for (const p of s.places) {
    if (p.seenOn !== undefined || !isExplored(s, p.x, p.y)) continue;
    p.seenOn = s.day;
    found = true;
    const text = `Found: ${(placeDef(p.kind)?.name ?? '').toLowerCase()}, ${bearing(villageCentre(s), [p.x, p.y])} of the village.`;
    s.news.push(text);
    addLog(s, 'place', text, { chronicle: true });
  }
  return found;
}

/** Who to offer for a trip: up to `offered` grown-ups, those with nothing to do first, and nobody away on an errand. */
export function explorers(s: GameState): Villager[] {
  const busy = (v: Villager) => (v.task ? 2 : v.job === 'idle' ? 0 : 1);
  return s.villagers
    .filter((v) => ageGroupOf(v) !== 'child' && !s.events.away.some((a) => a.villagerId === v.id))
    .sort((a, b) => busy(a) - busy(b) || a.age - b.age)
    .slice(0, P.offered);
}

/** Why nobody can be sent to this place, or null. */
export function visitProblem(s: GameState, id: number): string | null {
  const p = s.places.find((q) => q.id === id);
  if (!p || !isKnown(p)) return 'Nobody has heard of such a place';
  return p.visitedOn === undefined ? null : 'Someone has been there already';
}

/** Whoever has reached the place they were sent to opens its card, one card at a time. `dayFraction` is the time of day. Returns whether one opened. */
export function arriveAtPlaces(s: GameState, dayFraction: number): boolean {
  if (s.events.pending) return false;
  for (const v of s.villagers) {
    const t = v.task;
    if (t?.type !== 'go' || t.placeId === undefined || walkProgress(s, t, dayFraction) < 1) continue;
    const p = s.places.find((q) => q.id === t.placeId);
    endTask(s, v, dayFraction);
    if (!p || p.visitedOn !== undefined) continue;
    reveal(s, p.x, p.y, balance.fog.sightRadius);
    p.seenOn ??= s.day; // the card is its own news
    s.events.pending = { id: p.kind, day: s.day, placeId: p.id, villagerId: v.id };
    return true;
  }
  return false;
}

/** Ends the walk of everyone on the way to a place that is done with. */
function callBack(s: GameState, placeId: number): void {
  for (const v of s.villagers) if (v.task?.type === 'go' && v.task.placeId === placeId) endTask(s, v);
}

/** Closes the book on a place once its card is answered. */
export function settlePlace(s: GameState, placeId: number): Place | undefined {
  const p = s.places.find((q) => q.id === placeId);
  if (!p) return undefined;
  p.visitedOn = s.day;
  callBack(s, placeId);
  return p;
}

/** Runs each new morning: passing places come and go with the season, and the rumours going round are made up to `rumoursAtOnce`. */
export function dailyPlaces(s: GameState): void {
  // A passing place waits for whoever is on the way there, and for its card to be answered.
  const awaited = (p: Place) => p.visitedOn === undefined && (s.events.pending?.placeId === p.id || s.villagers.some((v) => v.task?.type === 'go' && v.task.placeId === p.id));
  s.places = s.places.filter((p) => p.leavesOn === undefined || s.day < p.leavesOn || awaited(p));
  if (s.day > 0 && s.day % balance.daysPerSeason === 0) {
    for (const p of s.places) delete p.cutOff;
    addPassingPlace(s);
  }
  const going = openPlaces(s).filter((p) => p.rumouredOn !== undefined && p.leavesOn === undefined).length;
  if (going < P.rumoursAtOnce) giveRumours(s, P.rumoursAtOnce - going);
}

function addPassingPlace(s: GameState): void {
  const rng = createRng((s.rngSeed ^ Math.imul(s.day + 1, 0x9e3779b1) ^ 0x7a11) >>> 0);
  const pool = passingFor(s.day);
  const def = pool[Math.floor(rng() * pool.length)];
  if (!def) return;
  let at: [number, number] | undefined;
  for (let i = 0; i < P.passingSpots && !at; i++) {
    const spot = freeSpot(s, rng, P.passingReach as [number, number], false);
    if (spot && canWalkTo(s, spot)) at = spot;
  }
  if (!at) return;
  const p: Place = { id: nextPlaceId(s), kind: def.id, x: at[0], y: at[1], rumouredOn: s.day, leavesOn: s.day + balance.daysPerSeason };
  s.places.push(p);
  if (isExplored(s, p.x, p.y)) p.seenOn = s.day;
  s.news.push(`This season: ${rumourText(s, p)}`);
}

/** Sheep or berry bushes brought home from a place: they are set down on free ground near the village. */
export function bringHome(s: GameState, kind: 'sheep' | 'bush', count: number): void {
  const rng = createRng((s.rngSeed ^ Math.imul(s.nextId + s.day + 1, 0x85ebca6b)) >>> 0);
  const home = s.buildings.find((b) => b.kind === 'house');
  addNearHome(s, kind, count, home ? [home.x, home.y] : villageCentre(s), P.homeReach as [number, number], rng);
}

/** What the villager who went there learned. */
export function teach(v: Villager | undefined, job: keyof Villager['skills'], amount: number): void {
  if (v) v.skills[job] = Math.min(balance.work.maxSkill, (v.skills[job] ?? 0) + amount);
}
