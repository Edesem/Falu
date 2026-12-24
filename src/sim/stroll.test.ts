import { bedOf } from './orders';
import { addBuilding, buildingObb } from './building';
import balance from './balance.json';
import { pointInObb } from './geom';
import { inWater } from './world';
import { blockedAt } from './pathfinding';
import { isExplored } from './fog';
import { distanceToPaths } from './paths';
import { revealWalkedDay } from './sight';
import { villagerPosition, yardOf, type Point } from './positions';
import { wearWalkedDay } from './wear';
import { createFullVillage, type GameState, type Villager } from './state';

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

  it('never jumps, leaves from the doorstep and ends indoors', () => {
    const { s, v } = village();
    const bed = bedOf(s, v)!;
    let prev = villagerPosition(s, v, 0, true);
    expect(prev).toEqual(bed.step);
    for (let f = DT; f <= 1; f += DT) {
      const p = villagerPosition(s, v, f, true);
      expect(dist(p, prev), `at ${f}`).toBeLessThanOrEqual(DT * balance.orders.walkUnitsPerDay * balance.paths.speedBoost * 1.05);
      prev = p;
    }
    expect([...villagerPosition(s, v, 1, true)]).toEqual([...bed]);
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

  it.each([
    ['grassAlong', 4],
    ['grassClear', 1000],
    ['detourLimit', 0],
    ['streetsTried', 0],
  ] as const)('takes its %s number from the balance file', (name, other) => {
    // On a village with its path for the grass steps, and cut off from it by water for the detour limit.
    const walks = () => {
      const { s, v } = village();
      if (name === 'detourLimit') s.map.paths = [];
      return Array.from({ length: 6 }, () => {
        s.day += 1;
        return s.villagers.filter((o) => o.job === 'idle').flatMap((o) => day(s, o.id === v.id ? v : o));
      });
    };
    const before = walks();
    const was = balance.stroll[name];
    expect(was).toBeGreaterThan(0);
    balance.stroll[name] = other;
    try {
      expect(walks()).not.toEqual(before);
    } finally {
      balance.stroll[name] = was;
    }
  });

  it('leaves babies at home', () => {
    const { s, v } = village();
    v.age = 1;
    expect(share(day(s, v), stoodStill)).toBeGreaterThan(0.99);
  });

  it('wears no tracks of its own', () => {
    const { s, v } = village();
    s.villagers = [v];
    wearWalkedDay(s, 0, 1);
    expect(s.wear).toEqual({});
  });
});

describe('strolling when the village is awkward or changing', () => {
  const later = (s: GameState, v: Villager, from: number, to = leaveWork) => {
    const out: Point[] = [];
    for (let f = from; f < to; f += DT) out.push(villagerPosition(s, v, f, true));
    return out;
  };
  const noJumps = (seen: Point[]) => {
    for (let i = 1; i < seen.length; i++) expect(dist(seen[i], seen[i - 1])).toBeLessThanOrEqual(DT * balance.orders.walkUnitsPerDay * 1.05);
  };

  it('never cuts across between two stretches of a path that wanders out of range and back', () => {
    const { s, v } = village();
    s.nodes = [];
    s.map.paths = [{ id: 900, width: 0.7, points: [[12, 13.5], [20, 13.5], [30, 13.5], [36, 14], [38, 17], [36, 20], [30, 20.5], [20, 20.5], [14, 20.5]] }];
    let worst = 0;
    for (s.day = 0; s.day < 30; s.day++) for (const p of day(s, v)) worst = Math.max(worst, distanceToPaths(s, p[0], p[1]));
    // Their door is 2.5 from the path; cutting the corner would take them 3.5 from it.
    expect(worst).toBeLessThan(2.7);
  });

  it('never wades to get somewhere', () => {
    const { s, v } = village();
    s.nodes = [];
    s.map.paths = [];
    s.map.regions.push({ kind: 'pond', points: [[0, 8.6], [s.map.width, 8.6], [s.map.width, 9.6], [0, 9.6]] });
    for (s.day = 0; s.day < 10; s.day++) {
      for (const p of day(s, v)) {
        expect(inWater(s.map, p[0], p[1])).toBe(false);
        expect(p[1]).toBeGreaterThan(9);
      }
    }
  });

  it('sets out from where an order or a finished build left them', () => {
    const { s, v } = village();
    v.lead = { x: 22, y: 13.5, day: s.day, at: 0.4 };
    expect(villagerPosition(s, v, 0.3, true)).toEqual([22, 13.5]);
    expect(villagerPosition(s, v, 0.4, true)).toEqual([22, 13.5]);
    noJumps(later(s, v, 0.4));
  });

  it('stays put when something is built, and does not walk into it afterwards', () => {
    const { s, v } = village();
    const before = villagerPosition(s, v, 0.4, true);
    // Built on a patch of grass they would have stepped onto later.
    const other = createFullVillage(1);
    const ahead = later(other, v, 0.45).find((p) => dist(p, before) > 2 && distanceToPaths(other, p[0], p[1]) > 0.9)!;
    expect(ahead).toBeDefined();
    const hut = addBuilding(s, 'storehouse', { x: ahead[0], y: ahead[1], rot: 0 }, { done: true });
    hut.w = hut.h = 0.6; // clear of the path
    expect(dist(villagerPosition(s, v, 0.4, true), before)).toBeLessThan(1e-6);
    const after = later(s, v, 0.4);
    noJumps(after);
    expect(after.filter((p) => pointInObb(p, buildingObb(hut)))).toEqual([]);
  });

  it('takes to a newly drawn path without leaping', () => {
    const { s, v } = village();
    const before = villagerPosition(s, v, 0.4, true);
    s.map.paths.push({ id: 901, width: 0.7, points: [[14.5, 13.5], [14.5, 22]] });
    expect(dist(villagerPosition(s, v, 0.4, true), before)).toBeLessThan(1e-6);
    noJumps(later(s, v, 0.4));
  });
});

describe('strolling where the way is hard', () => {
  const water = (s: GameState, y: number) => s.map.regions.push({ kind: 'pond', points: [[0, y], [s.map.width, y], [s.map.width, y + 0.6], [0, y + 0.6]] });

  it('does not freeze the game when water cuts off half of where they might go', () => {
    const s = createFullVillage(1);
    s.map.paths = [];
    water(s, 8.6);
    for (const v of s.villagers) v.job = 'idle';
    const from = performance.now();
    for (const v of s.villagers) villagerPosition(s, v, 0.4, true);
    expect(performance.now() - from).toBeLessThan(2000);
  });

  it('walks the next path along when the nearest is over the water', () => {
    const { s, v } = village();
    s.nodes = [];
    water(s, 8.6);
    s.map.paths = [
      { id: 900, width: 0.7, points: [[9, 7.8], [24, 7.8]] }, // 3 from the door, across the water
      { id: 901, width: 0.7, points: [[9, 17], [24, 17]] },
    ];
    const seen = day(s, v);
    expect(share(seen, (p) => Math.abs(p[1] - 17) < 0.5)).toBeGreaterThan(0.4);
    expect(seen.every((p) => p[1] > 9)).toBe(true);
  });

  it('goes round the trees on the way back from far off', () => {
    const { s, v } = village();
    s.map.paths = [];
    const from: Point = [50, 40];
    s.nodes = [];
    for (let i = -40; i <= 40; i++) s.nodes.push({ id: 2000 + i, kind: 'tree', x: 40 + i * 0.3, y: 30 - i * 0.3, amount: 10 });
    v.stay = { x: 20, y: 17 }; // waiting on open grass, not inside a plot
    v.lead = { x: from[0], y: from[1], day: s.day, at: 0.2 };
    const hits = day(s, v).filter((p) => blockedAt({ map: s.map, buildings: [], plots: [], nodes: s.nodes }, p[0], p[1]));
    expect(hits).toEqual([]);
  });

  it('does not leap when a walk home runs into the next morning', () => {
    const { s, v } = village();
    s.day = 3 * balance.daysPerSeason; // winter, when the way takes twice as long
    const home = yardOf(s, v);
    v.lead = { x: home[0] + 70, y: home[1] + 20, day: s.day, at: 0.97 };
    s.day++;
    let prev = villagerPosition(s, v, 0, true);
    for (let f = DT; f < leaveWork; f += DT) {
      const p = villagerPosition(s, v, f, true);
      expect(dist(p, prev), `at ${f}`).toBeLessThanOrEqual(DT * balance.orders.walkUnitsPerDay * 1.05);
      prev = p;
    }
  });
});

describe('an idle villager still goes out of an evening', () => {
  it('wears a track and lifts the fog on the way to the fonó', () => {
    const s = createFullVillage(1);
    s.day = 3 * balance.daysPerSeason + 5;
    s.map.paths = []; // so how far a morning's stroll took them does not decide whether they get there
    addBuilding(s, 'spinningHouse', { x: 32, y: 24, rot: 0 }, { done: true });
    s.fono.warm = true;
    const v = s.villagers.find((x) => x.age >= 17 && x.spouseId !== undefined)!;
    v.job = 'idle';
    s.villagers = [v];
    s.explored.fill(0);
    wearWalkedDay(s, 0, 1);
    revealWalkedDay(s, 0, 1);
    expect(Object.keys(s.wear).length).toBeGreaterThan(0);
    expect(isExplored(s, 32, 24)).toBe(true);
  });
});
