import { NEIGHBOURS, tileAt, type BuildingKind } from "../sim/map";
import type { GameState, Villager } from "../sim/state";

export type Point = [number, number];

const WORK_BUILDING: Partial<Record<string, BuildingKind>> = {
  farmer: "field",
  woodcutter: "woodcutterHut",
  reedCutter: "reedBed",
  clayDigger: "clayPit",
  musician: "green",
};

function villageCentre(s: GameState): Point {
  const street = s.map.tiles
    .map((t, i) => (t.street ? i : -1))
    .filter((i) => i >= 0);
  const mid = street[Math.floor(street.length / 2)] ?? 0;
  return [(mid % s.map.width) + 0.5, Math.floor(mid / s.map.width) + 0.5];
}

export function homeOf(s: GameState, v: Villager): Point {
  const house = s.buildings.find(
    (b) => b.kind === "house" && b.familyId === v.familyId,
  );
  return house ? [house.x + 0.5, house.y + 0.5] : villageCentre(s);
}

function pondEdge(s: GameState, i: number): Point {
  const spots: Point[] = [];
  s.map.tiles.forEach((t, idx) => {
    if (t.terrain === "pond") return;
    const x = idx % s.map.width;
    const y = Math.floor(idx / s.map.width);
    if (
      NEIGHBOURS.some(
        ([dx, dy]) => tileAt(s.map, x + dx, y + dy)?.terrain === "pond",
      )
    )
      spots.push([x + 0.5, y + 0.5]);
  });
  return spots[(i * 7) % spots.length] ?? villageCentre(s);
}

export function workplaceOf(s: GameState, v: Villager): Point {
  const coworkers = s.villagers.filter((o) => o.job === v.job);
  const i = coworkers.indexOf(v);
  if (v.job === "fisher") return pondEdge(s, i);
  if (v.job === "builder") {
    const site = s.buildings.find((b) => !b.done);
    if (site)
      return [
        site.x + 0.5 + (i % site.w),
        site.y + 0.5 + (Math.floor(i / site.w) % site.h),
      ];
    return homeOf(s, v);
  }
  const kind = WORK_BUILDING[v.job];
  const places = kind
    ? s.buildings.filter((b) => b.kind === kind && b.done)
    : [];
  if (places.length === 0) return homeOf(s, v);
  const b = places[i % places.length];
  const slot = Math.floor(i / places.length);
  return [b.x + 0.5 + (slot % b.w), b.y + 0.5 + (Math.floor(slot / b.w) % b.h)];
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * The working day as fractions of a game day, which starts at dawn (see `DAY_START_HOUR`):
 * walk out until about 8:30, work until 18:00, home by about 20:30 and there for the night.
 */
const AT_WORK = 0.1;
const LEAVE_WORK = 0.5;
const HOME = 0.6;

/** Where a villager stands at a fraction (0..1) of the day: walk out, work, walk home, sleep. */
export function villagerPosition(
  s: GameState,
  v: Villager,
  dayFraction: number,
  yard?: (home: Point) => Point,
): Point {
  const house = homeOf(s, v);
  // The view can move "home" from the middle of the house to its yard.
  const home = yard ? yard(house) : house;
  const job = workplaceOf(s, v);
  const work = job[0] === house[0] && job[1] === house[1] ? home : job;
  if (dayFraction <= AT_WORK) return lerp(home, work, dayFraction / AT_WORK);
  if (dayFraction < LEAVE_WORK) return work;
  if (dayFraction < HOME)
    return lerp(work, home, (dayFraction - LEAVE_WORK) / (HOME - LEAVE_WORK));
  return home;
}
