import balance from './balance.json';
import { blockedAt } from './pathfinding';
import { distanceToPaths } from './paths';
import { villagerPosition, yardOf, type Point } from './positions';
import { revealWalkedDay } from './sight';
import { createFullVillage, type GameState, type Villager } from './state';
import { WORK_DAY } from './orders';

const { atWork, leaveWork } = balance.orders.workDay;
const DT = 0.0005;

const village = () => {
  const s = createFullVillage(1);
  const v = s.villagers.find((x) => x.name === 'Zsófia')!; // nine, with no job
  return { s, v };
};

/** Where they are all through the working day. */
function day(s: GameState, v: Villager): Point[] {
  const out: Point[] = [];
  for (let f = atWork; f < leaveWork; f += DT) out.push(villagerPosition(s, v, f, true));
  return out;
}
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const share = <T>(xs: T[], test: (x: T, i: number, all: T[]) => boolean) => xs.filter(test).length / xs.length;
const stoodStill = (p: Point, i: number, all: Point[]) => i > 0 && dist(p, all[i - 1]) < 1e-9;

describe('an idle villager strolls the village', () => {
  it('walks up and down, stopping now and then', () => {
    const { s, v } = village();
    const seen = day(s, v);
    const xs = seen.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(5);
    expect(share(seen, stoodStill)).toBeGreaterThan(0.25);
    expect(share(seen, stoodStill)).toBeLessThan(0.8);
  });

  it('keeps mostly to the drawn path, with some steps onto the grass', () => {
    const { s } = village();
    const seen = s.villagers.filter((v) => v.job === 'idle').flatMap((v) => day(s, v));
    const off = seen.map((p) => distanceToPaths(s, p[0], p[1]));
    expect(share(off, (d) => d < 0.45)).toBeGreaterThan(0.65);
    expect(share(off, (d) => d > 0.6)).toBeGreaterThan(0.03);
    expect(share(off, (d) => d > 3)).toBeLessThan(0.03);
  });

  it('stays close to home when no path is drawn', () => {
    const { s, v } = village();
    s.map.paths = [];
    const seen = day(s, v);
    const home = yardOf(s, v);
    expect(Math.max(...seen.map((p) => dist(p, home)))).toBeGreaterThan(1);
    expect(Math.max(...seen.map((p) => dist(p, home)))).toBeLessThan(balance.stroll.homeRadius + 2);
  });

  it('never jumps, and is home at both ends of the day', () => {
    const { s, v } = village();
    const home = yardOf(s, v);
    let prev = villagerPosition(s, v, 0, true);
    expect(prev).toEqual(home);
    for (let f = DT; f <= 1; f += DT) {
      const p = villagerPosition(s, v, f, true);
      expect(dist(p, prev), `at ${f}`).toBeLessThanOrEqual(DT * balance.orders.walkUnitsPerDay * 1.05);
      prev = p;
    }
    expect(villagerPosition(s, v, 1, true)).toEqual(home);
  });

  it('does not walk through houses, fields or water', () => {
    const { s, v } = village();
    const home = yardOf(s, v);
    const away = day(s, v).filter((p) => dist(p, home) > 1.5);
    expect(away.length).toBeGreaterThan(0);
    expect(share(away, (p) => blockedAt(s, p[0], p[1]))).toBeLessThan(0.01);
  });

  it('takes a different walk each day, the same one each time it is asked', () => {
    const { s, v } = village();
    const first = day(s, v);
    expect(day(createFullVillage(1), v)).toEqual(first);
    s.day += 1;
    expect(day(s, v)).not.toEqual(first);
  });

  it('leaves babies at home', () => {
    const { s, v } = village();
    v.age = 1;
    expect(share(day(s, v), stoodStill)).toBeGreaterThan(0.99);
  });

  it('does not scout the fog', () => {
    const { s, v } = village();
    s.villagers = [v];
    revealWalkedDay(s, 0, WORK_DAY.atWork);
    const before = s.explored.join('');
    revealWalkedDay(s, WORK_DAY.atWork, WORK_DAY.leaveWork);
    expect(s.explored.join('')).toBe(before);
  });
});
