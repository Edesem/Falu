/**
 * How the village green is laid out: where its tree, stage and dance ring are, and so where the company stands on a
 * festival evening. Places are given on a green `GREEN.size` across, from its middle; `onGreen` puts them on a real one,
 * turned with it and shrunk to an older, smaller one.
 */
import balance from './balance.json';
import { calendarOf } from './calendar';
import { localToWorld, type Obb } from './geom';
import type { Building } from './map';

type Point = [number, number];

/** Where things stand; +z (the map's +y) is the side people come from. */
export const GREEN = {
  size: 3,
  tree: [-0.82, -0.78],
  ring: { x: 0.12, z: 0.32, r: 0.92 },
  stage: { x: 0.78, z: -1.08, w: 1.05, d: 0.56, top: 0.095, beam: 0.72 },
  /** The log benches: how far round the ring (in half turns) and how far out. */
  benches: { at: [0.72, 0.28], r: 1.12 },
} as const;

/** How big a green is beside one built today: a village from before they grew keeps its smaller one. */
export const greenScale = (b: Pick<Obb, 'w' | 'h'>): number => Math.min(b.w, b.h) / GREEN.size;

/** A place on the green as a world point. */
export function onGreen(b: Obb, x: number, z: number): Point {
  const k = greenScale(b);
  return localToWorld(b, x * k, z * k);
}

/** A world point as a place on the green. */
export function fromGreen(b: Obb, x: number, y: number): Point {
  const k = greenScale(b);
  const [c, s] = [Math.cos(b.rot), Math.sin(b.rot)];
  const [dx, dy] = [x - b.x, y - b.y];
  return [(dx * c + dy * s) / k, (dy * c - dx * s) / k];
}

/** How far above the ground a point is: the height of the stage for whoever stands on it, 0 anywhere else. */
export function stageLift(buildings: readonly Building[], x: number, y: number): number {
  const { stage } = GREEN;
  for (const b of buildings) {
    if (b.kind !== 'green' || !b.done) continue;
    const [px, pz] = fromGreen(b, x, y);
    if (Math.abs(px - stage.x) <= stage.w / 2 && Math.abs(pz - stage.z) <= stage.d / 2) return stage.top * greenScale(b);
  }
  return 0;
}

/** The players' places on the stage, from its middle, clear of the stools and the rail. */
const PLAYERS: readonly Point[] = [[-0.1, 0.12], [0.1, 0.12], [-0.3, 0.12], [0.29, 0.12], [0.03, -0.09]];

/** How many musicians the stage holds. */
export const STAGE_HOLDS = PLAYERS.length;

/** The `slot`th musician's place on the stage, or none when it is full. */
export function stageSpot(b: Obb, slot: number): Point | undefined {
  const at = PLAYERS[slot];
  return at && onGreen(b, GREEN.stage.x + at[0], GREEN.stage.z + at[1]);
}

/** Something on the green that nobody stands in: a round of radius `r`, or a box reaching `r` and `d` either way. */
type Thing = [x: number, z: number, r: number, d?: number];

const { ring } = GREEN;
/** A thing `k` half turns round the dance ring. */
const round = (k: number, out: number, r: number): Thing => [ring.x + Math.cos(k * Math.PI) * out, ring.z + Math.sin(k * Math.PI) * out, r];
const middle = (r: number, d?: number): Thing => [ring.x, ring.z, r, d];
const GARLAND_POLES = [0.98, 0.61, 0.39, 0.02].map((k) => round(k, 1.08, 0.05));
const SIDE_TABLE: Thing = [-1.24, 0.42, 0.26, 0.66];

const ALWAYS: readonly Thing[] = [
  [GREEN.tree[0], GREEN.tree[1], 0.4],
  [GREEN.stage.x, GREEN.stage.z + 0.06, GREEN.stage.w / 2 + 0.05, GREEN.stage.d / 2 + 0.08],
  ...GREEN.benches.at.map((k) => round(k, GREEN.benches.r, 0.29)),
];
const EASTER: readonly Thing[] = [middle(0.3), SIDE_TABLE, [-1.16, 1.2, 0.1], [1.24, 0.66, 0.1], ...GARLAND_POLES];

/** What each festival can put on the green (`view/greenDress.ts` draws it), whether or not it was paid for. */
const THINGS: Record<string, readonly Thing[]> = {
  harvest: [[1.4, 0.28, 0.2], [1.36, 1.36, 0.2], [-1.3, 1.42, 0.2], [-0.03, -1, 0.26, 0.24], SIDE_TABLE, ...GARLAND_POLES],
  easter: EASTER,
  orthodoxEaster: EASTER,
  greenGeorge: [middle(0.42), [0.26, -0.73, 0.14], [1.3, -0.73, 0.14], ...GARLAND_POLES],
  midsummer: [middle(0.42), [-1.24, 0.62, 0.3], [1.26, 0.72, 0.13]],
  szuret: [[-0.24, 1.42, 0.1], [0.48, 1.42, 0.1], [-1.1, 0.5, 0.42], [1.32, 0.42, 0.2], [1.32, 0.71, 0.2]],
  stMartin: [middle(1, 0.28), [-1.08, 0.5, 0.08], [1.26, 0.74, 0.08], [-1, 1.36, 0.08], [1.22, 1.36, 0.08], [1.32, 0.15, 0.26]],
  may: [middle(0.12)],
  farsang: [middle(0.27), [-1.3, 0.5, 0.26, 0.4], ...[0.98, 0.62, 0.38, 0.03, 0.88, 0.12, -0.28, -0.86].map((k) => round(k, 1.09, 0.11))],
};
/** A festival with no look of its own has bunting on the garland poles. */
const thingsOn = (festival: string | undefined): readonly Thing[] => (festival ? (Object.hasOwn(THINGS, festival) ? THINGS[festival] : GARLAND_POLES) : []);

/** Half a villager's width, and how far apart they stand, in world units: a smaller green has less room for them, not smaller people. */
const BODY = 0.07;
const APART = 0.2;
/** The rounds the dancers and those who look on stand in: from where on the green, and to how far out in world units. */
const DANCERS = { from: 0.6, to: (k: number) => 0.84 * k, step: 0.12 };
export const WATCHERS_REACH = 1.43;
const WATCHERS = { from: 1.13, to: () => WATCHERS_REACH, step: 0.15 };

const clear = (things: readonly Thing[], x: number, z: number, body: number): boolean =>
  things.every(([tx, tz, r, d]) => (d === undefined ? Math.hypot(x - tx, z - tz) >= r + body : Math.abs(x - tx) >= r + body || Math.abs(z - tz) >= d + body));

const companies = new Map<string, readonly Point[]>();

/** Every place on the green where one of the dancers or watchers can stand, in the order they are taken: any few in a row are far apart. */
function placesFor(k: number, dancers: boolean, festival: string | undefined): readonly Point[] {
  const key = `${k}|${dancers}|${festival}`;
  const known = companies.get(key);
  if (known) return known;
  const things = [...ALWAYS, ...thingsOn(festival)];
  const free: { at: Point; a: number }[] = [];
  const { from, to, step } = dancers ? DANCERS : WATCHERS;
  const rounds = Math.floor((to(k) - from * k) / step + 1.001);
  for (let i = 0; i < rounds; i++) {
    const r = from + (i * step) / k;
    const n = Math.floor((2 * Math.PI * r * k) / APART);
    for (let j = 0; j < n; j++) {
      const a = ((j + i / 3) / n) * 2 * Math.PI;
      const at: Point = [ring.x + Math.cos(a) * r, ring.z + Math.sin(a) * r];
      if (clear(things, at[0], at[1], BODY / k)) free.push({ at, a });
    }
  }
  free.sort((p, q) => p.a - q.a);
  const out: Point[] = [];
  for (let i = 0; free.length; i++) out.push(free.splice(Math.floor(((i * 0.618034) % 1) * free.length), 1)[0].at);
  companies.set(key, out);
  return out;
}

/**
 * Where the `slot`th dancer (inside the ring) or watcher (round it) stands, clear of what the green and the festival
 * put there. When every place is taken they double up, a little aside.
 */
export function companySpot(b: Obb, slot: number, dancer: boolean, festival?: string): Point {
  const places = placesFor(greenScale(b), dancer, festival);
  const [x, z] = places[slot % places.length];
  const again = Math.floor(slot / places.length) * 0.05;
  return onGreen(b, x + again, z + again);
}

/** What stops a walker on a green: a round of radius `r`, or a turned box. */
export type Solid = { x: number; y: number; r: number } | Obb;

/** The stage as a box on the ground. */
export function stageBox(b: Obb): Obb {
  const { stage } = GREEN;
  const k = greenScale(b);
  const [x, y] = onGreen(b, stage.x, stage.z);
  return { x, y, rot: b.rot, w: stage.w * k, h: stage.d * k };
}

/**
 * Everything on a green that people walk round: the tree, the log benches, the three sides of the stage with a rail (its
 * front is open, so that is where it is stepped onto) and whatever the day has put there.
 */
export function greenSolids(b: Obb, dress: string | undefined): Solid[] {
  const { stage, tree, benches } = GREEN;
  const k = greenScale(b);
  const solid = ([x, z, r, d]: Thing): Solid => {
    const [wx, wy] = onGreen(b, x, z);
    return d === undefined ? { x: wx, y: wy, r: r * k } : { x: wx, y: wy, rot: b.rot, w: 2 * r * k, h: 2 * d * k };
  };
  const RAIL = 0.005;
  return [
    [tree[0], tree[1], 0.4] as Thing,
    ...benches.at.map((at) => round(at, benches.r, 0.29)),
    [stage.x, stage.z - stage.d / 2, stage.w / 2, RAIL] as Thing,
    ...[-1, 1].map((side): Thing => [stage.x + (side * stage.w) / 2, stage.z, RAIL, stage.d / 2]),
    ...thingsOn(dress),
  ].map(solid);
}

/** What the green is dressed for on a day: the festival held on it, or the May tree. */
export function greenDressOn(s: { day?: number; festival?: { history?: readonly { id: string; day: number; held: boolean }[] } }): string | undefined {
  const { day } = s;
  if (day === undefined) return undefined;
  const history = s.festival?.history ?? [];
  // In day order, so only today's entries are read back through.
  for (let i = history.length - 1; i >= 0 && history[i].day >= day; i--) if (history[i].held && history[i].day === day) return history[i].id;
  return mayTreeUp(day) ? 'may' : undefined;
}

/** Whether the May tree stands on the green: the last days of spring, for its looks. */
export function mayTreeUp(day: number): boolean {
  const { season, dayOfSeason } = calendarOf(day);
  return season === 'spring' && dayOfSeason > balance.daysPerSeason - balance.festival.mayTreeDays;
}
