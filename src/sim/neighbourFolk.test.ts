import balance from './balance.json';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerDay } from './orders';
import { leaveWorkOn } from './dayHours';
import { obbPointDistance } from './geom';
import { villageLayout } from './neighbourLayout';
import { folkPlace, neighbourFolk } from './neighbourFolk';
import { sexOf } from './names';
import { laidSamples } from './paths';
import { distanceToPolyline } from './spline';
import { createInitialState, type GameState } from './state';
import { inWater } from './world';

const F = balance.neighbours.folk;
const seeds = [1, 17, 42];
const worlds = new Map(seeds.map((seed) => [seed, createInitialState(seed)]));
const each = (check: (s: GameState, index: number) => void) => {
  for (const s of worlds.values()) s.neighbours.forEach((_, i) => check(s, i));
};
const times = Array.from({ length: 200 }, (_, i) => i / 200);

describe('the people of a neighbouring village', () => {
  it('are more the larger it is, each with a name of their people and an id of their own', () => {
    const ids = new Set<number>();
    let count = 0;
    each((s, i) => {
      if (s === worlds.get(17)) return;
      const folk = neighbourFolk(s, i);
      expect(folk).toHaveLength(F.count[s.neighbours[i].size]);
      for (const p of folk) expect(p.name).toBeTruthy();
    });
    const s = worlds.get(17)!;
    s.neighbours.forEach((_, i) => neighbourFolk(s, i).forEach((p) => (ids.add(p.id), count++)));
    expect(ids.size).toBe(count);
    for (const v of s.villagers) expect(ids.has(v.id)).toBe(false);
  });

  it('are named as the men and women they are, and none is too young to be out', () => {
    each((s, i) => {
      for (const p of neighbourFolk(s, i)) {
        expect(sexOf({ name: p.name })).toBe(p.sex);
        expect(p.age).toBeGreaterThanOrEqual(balance.stroll.minAge);
        if (p.married) expect(p.age).toBeGreaterThanOrEqual(balance.comingOfAgeYears);
      }
    });
  });

  it('are the same on every asking, and add nothing to the save', () => {
    const [a, b] = [createInitialState(17), createInitialState(17)];
    const before = JSON.stringify(a);
    const walk = (s: GameState) => neighbourFolk(s, 0).map((p) => times.map((t) => folkPlace(s, p, t)));
    expect(neighbourFolk(a, 0)).toEqual(neighbourFolk(b, 0));
    expect(walk(a)).toEqual(walk(b));
    expect(JSON.stringify(a)).toBe(before);
  });
});

describe('their day', () => {
  it('is spent out of doors, and the night at home', () => {
    each((s, i) => {
      const folk = neighbourFolk(s, i);
      for (const p of folk) {
        expect(folkPlace(s, p, 0)).toBeNull();
        expect(folkPlace(s, p, leaveWorkOn(s.day))).toBeNull();
        expect(folkPlace(s, p, 0.99)).toBeNull();
        expect(times.filter((t) => folkPlace(s, p, t)).length, p.name).toBeGreaterThan(times.length * 0.3);
      }
    });
  });

  it('keeps them to the lanes and their own gate, off the water and out of the houses', () => {
    each((s, i) => {
      const { lanes, pieces } = villageLayout(s, i);
      const lines = lanes.map(laidSamples);
      const inTheWay = pieces.filter((o) => !o.inside);
      for (const p of neighbourFolk(s, i))
        for (const t of times) {
          const at = folkPlace(s, p, t)?.at;
          if (!at) continue;
          expect(inWater(s.map, at[0], at[1])).toBe(false);
          expect(Math.min(...lines.map((l) => distanceToPolyline(l, at)))).toBeLessThan(F.gateReach);
          for (const o of inTheWay) expect(obbPointDistance(o, at), `${o.kind} at ${t}`).toBeGreaterThan(0);
        }
    });
  });

  it('has them walk about and stop, at no more than their pace', () => {
    const s = worlds.get(17)!;
    const dt = 0.0005;
    const furthest = (walkUnitsPerDay(s) * F.pace * dt) * 1.001;
    for (const p of neighbourFolk(s, 0)) {
      let [walked, stood] = [0, 0];
      for (let t = 0; t < 0.85; t += dt) {
        const [a, b] = [folkPlace(s, p, t)?.at, folkPlace(s, p, t + dt)?.at];
        if (!a || !b) continue;
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        expect(d).toBeLessThanOrEqual(furthest);
        if (d > 1e-9) walked += dt;
        else stood += dt;
      }
      expect(walked).toBeGreaterThan(0.05);
      expect(stood * DAYLIGHT_SECONDS_PER_DAY).toBeGreaterThan(F.pauseSeconds[0]);
    }
  });

  it('differs from person to person and from day to day', () => {
    const s = createInitialState(17);
    const [a, b] = neighbourFolk(s, 0);
    const day = (p: typeof a) => JSON.stringify(times.map((t) => folkPlace(s, p, t)));
    const first = day(a);
    expect(day(b)).not.toBe(first);
    s.day++;
    expect(day(a)).not.toBe(first);
  });

  it('has them look at what they stopped for', () => {
    const s = worlds.get(17)!;
    const looks = neighbourFolk(s, 0).flatMap((p) => times.map((t) => folkPlace(s, p, t)?.facing).filter(Boolean));
    expect(looks.length).toBeGreaterThan(0);
  });
});
