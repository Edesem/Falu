import { hoursOf } from './dayHours';
import { stepRounds } from './rounds';
import { stepWork, walkable, walkUnitsPerDay, WORK_DAY } from './orders';
import { isIndoors } from './bedtime';
import { bedOf } from './orders';
import { pointInObb, type Obb } from './geom';
import { covers, solidBox } from './solid';
import type { Building } from './map';
import { findPath, routeBetween } from './pathfinding';
import { travelLength } from './roads';
import { addBuilding, buildingObb } from './building';
import balance from './balance.json';
import { calendarOf } from './calendar';
import { distanceToWater, inRegion, inWater } from './world';
import { createFullVillage } from './state';
import { fractionAt, SUNSET_AT, WORK_ENDS } from '../view/daylight';
import { dropOffPoint } from './orders';
import { homeOf, workplaceOf, villagerPosition, yardOf, yardPoint } from './positions';

describe('villager positions', () => {
  const s = createFullVillage();
  const farmer = s.villagers.find((v) => v.name === 'István')!;
  const idle = s.villagers.find((v) => v.name === 'Zsófia')!;

  it('home is the family house', () => {
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === farmer.familyId)!;
    expect(homeOf(s, farmer)).toEqual([house.x, house.y]);
  });

  it('a farmer works at a field', () => {
    const [x, y] = workplaceOf(s, farmer);
    const field = s.buildings.find((b) => b.kind === 'field' && pointInObb([x, y], b));
    expect(field).toBeDefined();
  });

  it('a farmer has no trip to the fields in winter, when they yield nothing', () => {
    const w = createFullVillage();
    w.day = 3 * balance.daysPerSeason;
    expect(calendarOf(w.day).season).toBe('winter');
    const f = w.villagers.find((v) => v.job === 'farmer')!;
    expect(f).toBeDefined();
    expect(workplaceOf(w, f)).toEqual(homeOf(w, f));
    expect(villagerPosition(w, f, 0.3)).toEqual(homeOf(w, f));
  });

  it('a woodcutter still works outdoors in winter, when the work yields something', () => {
    const w = createFullVillage();
    w.day = 3 * balance.daysPerSeason;
    const cutter = w.villagers.find((v) => v.job === 'woodcutter')!;
    expect(workplaceOf(w, cutter)).not.toEqual(homeOf(w, cutter));
  });

  it('idle villagers stay home', () => {
    expect(workplaceOf(s, idle)).toEqual(homeOf(s, idle));
  });

  it('walks from home in the morning to work at midday and back at night', () => {
    expect(villagerPosition(s, farmer, 0)).toEqual(homeOf(s, farmer));
    expect(villagerPosition(s, farmer, 0.3)).toEqual(workplaceOf(s, farmer));
    expect(villagerPosition(s, farmer, 1)).toEqual(homeOf(s, farmer));
  });

  it('works while the sun is up and is home for the night', () => {
    const at = (hour: number) => villagerPosition(s, farmer, fractionAt(hour, calendarOf(s.day).season));
    expect(at(10)).toEqual(workplaceOf(s, farmer));
    expect(at(16)).toEqual(workplaceOf(s, farmer));
    expect(at(22)).toEqual(homeOf(s, farmer));
    expect(at(2)).toEqual(homeOf(s, farmer));
  });

  it('someone gathering walks out to the node, works there and comes back with a load', () => {
    const g = createFullVillage();
    const who = g.villagers.find((v) => v.age >= 20)!;
    const home = homeOf(g, who);
    g.nodes = [{ id: 1, kind: 'tree', x: Math.floor(home[0]) + 6.3, y: Math.floor(home[1]) + 0.7, amount: 100 }];
    who.job = 'idle';
    who.task = { type: 'gather', nodeId: 1, kind: 'tree', x: g.nodes[0].x, y: g.nodes[0].y, leg: 'out', legT: 0, previousJob: 'idle' };
    const node = g.nodes[0];
    const spawn = dropOffPoint(g, who);
    expect(villagerPosition(g, who, 0)).toEqual(home); // at home before the working day starts
    // The sim plays the day live, so step it to each moment before asking where they are.
    const seen = [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((f) => {
      stepWork(g, f);
      return villagerPosition(g, who, f);
    });
    const gap = (p: number[]) => Math.hypot(p[0] - node.x, p[1] - node.y);
    const reach = balance.placement.nodeRadius.tree;
    // Working beside the node: close, but never inside it.
    expect(seen.some((p) => gap(p) > reach && gap(p) < reach + 0.6)).toBe(true);
    expect(Math.min(...seen.map(gap))).toBeGreaterThan(reach);
    expect(seen[0][0]).toBeGreaterThan(spawn[0]); // on the way out, soon after setting off
  });
});


describe('villagers on an order keep the working day', () => {
  function gatherer() {
    const g = createFullVillage();
    const who = g.villagers.find((v) => v.age >= 20)!;
    const home = homeOf(g, who);
    g.nodes = [{ id: 1, kind: 'tree', x: Math.floor(home[0]) + 6.3, y: Math.floor(home[1]) + 0.7, amount: 100 }];
    who.job = 'idle';
    who.task = { type: 'gather', nodeId: 1, kind: 'tree', x: g.nodes[0].x, y: g.nodes[0].y, leg: 'out', legT: 0.3, previousJob: 'idle' };
    return { g, who, home };
  }
  const night = (s: ReturnType<typeof createFullVillage>) => [22, 23.5, 2, 6].map((h) => fractionAt(h, calendarOf(s.day).season));

  it('someone gathering on an order is home for the night', () => {
    const { g, who, home } = gatherer();
    for (const f of night(g)) expect(villagerPosition(g, who, f)).toEqual(home);
  });

  it('someone building on an order works at the site by day and is home for the night', () => {
    const g = createFullVillage();
    const who = g.villagers.find((v) => v.age >= 20)!;
    const site = addBuilding(g, 'house', { x: 24, y: 24, rot: 0 }, { done: false });
    who.task = { type: 'build', buildingId: site.id, previousJob: who.job };
    expectAtEdge(villagerPosition(g, who, 0.4), solidBox(site));
    for (const f of night(g)) expect(villagerPosition(g, who, f)).toEqual(homeOf(g, who));
  });

  it('walks out in the morning and home at dusk without jumping', () => {
    const { g, who } = gatherer();
    let last = villagerPosition(g, who, 0);
    for (let i = 1; i <= 2000; i++) {
      stepWork(g, i / 2000);
      const p = villagerPosition(g, who, i / 2000);
      expect(Math.hypot(p[0] - last[0], p[1] - last[1])).toBeLessThan((balance.orders.walkUnitsPerDay / 2000) * 1.5); // at most a step of the walking pace
      last = p;
    }
  });
});

describe('fishers', () => {
  it('stand on the bank, close to the lake or river, never in the water', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createFullVillage(seed);
      s.day = 0;
      const people = s.villagers.slice(0, 4);
      people.forEach((v) => (v.job = 'fisher'));
      for (const v of people) {
        const [x, y] = workplaceOf(s, v);
        expect(inWater(s.map, x, y)).toBe(false);
        expect(distanceToWater(s.map, x, y)).toBeLessThan(0.6);
      }
    }
  }, 60_000);

  it('give the same spot every time it is asked, and a new one when the water moves', () => {
    // A lake and no streams, so the fishers stand on its bank.
    const s = createFullVillage(3, 'T', { lake: 'large', rivers: 'none', creeks: 'none' });
    s.day = 0;
    const fisher = s.villagers[0];
    fisher.job = 'fisher';
    const first = workplaceOf(s, fisher);
    expect(workplaceOf(s, fisher)).toEqual(first);
    // The returned point is the caller's own: changing it changes nothing for the next caller.
    first[0] += 100;
    expect(workplaceOf(s, fisher)).not.toEqual(first);
    const spot = workplaceOf(s, fisher);

    // A lake moved elsewhere (a new polygon), and the bank spot moves with it.
    const pond = s.map.regions.find((r) => r.kind === 'pond');
    expect(pond, 'the game has its lake').toBeDefined();
    s.map.regions = s.map.regions.map((r) => (r === pond ? { ...r, points: r.points.map(([x, y]) => [x + 5, y + 3] as [number, number]) } : r));
    const moved = workplaceOf(s, fisher);
    expect(moved).not.toEqual(spot);
    expect(distanceToWater(s.map, moved[0], moved[1])).toBeLessThan(0.6);

    // A second fisher gets their own spot.
    s.villagers[1].job = 'fisher';
    expect(workplaceOf(s, s.villagers[1])).not.toEqual(workplaceOf(s, fisher));
  });

  it('take up a new spot when building moves the middle of the village', () => {
    // A river and no lake: the stretch of bank fished is the one nearest the village.
    const s = createFullVillage(3, 'T', { lake: 'none', rivers: 'one', creeks: 'none' });
    s.day = 0;
    const fisher = s.villagers[0];
    fisher.job = 'fisher';
    const river = s.map.streams!.find((st) => st.kind === 'river')!;
    const before = workplaceOf(s, fisher);
    // Enough houses at the far end of the river to move the middle of the village down there.
    const house = s.buildings.find((b) => b.kind === 'house')!;
    const ends = [river.points[10], river.points[river.points.length - 10]];
    const [x, y] = ends.sort((a, b) => Math.hypot(b[0] - before[0], b[1] - before[1]) - Math.hypot(a[0] - before[0], a[1] - before[1]))[0];
    for (let i = 0; i < 200; i++) s.buildings.push({ ...house, id: 90000 + i, x, y });
    const after = workplaceOf(s, fisher);
    // The same as a game that never asked before, which has nothing kept.
    const fresh = structuredClone(s);
    expect(after).toEqual(workplaceOf(fresh, fresh.villagers[0]));
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeGreaterThan(5);
  });
});

/** Outside the walls but right against them. */
function expectAtEdge([x, y]: [number, number], b: Building | Obb) {
  const box = 'kind' in b ? buildingObb(b) : b;
  expect(pointInObb([x, y], box)).toBe(false);
  expect(pointInObb([x, y], { ...box, w: box.w + 0.6, h: box.h + 0.6 })).toBe(true);
}

describe('standing places in a turned building', () => {
  const turns = [0.6, Math.PI / 2 + 0.3, -2.2];

  it('builders stand round the edge of the rotated site, each in their own spot', () => {
    for (const rot of turns) {
      const s = createFullVillage();
      const site = addBuilding(s, 'field', { x: 20.3, y: 21.1, rot });
      const crew = s.villagers.filter((v) => v.age >= 16).slice(0, 5);
      crew.forEach((v) => (v.job = 'builder'));
      const spots = crew.map((v) => workplaceOf(s, v));
      for (const p of spots) expectAtEdge(p, site);
      expect(new Set(spots.map((p) => p.join(','))).size).toBe(crew.length);
    }
  });

  it('builders with the job go to a house being upgraded, each in their own spot', () => {
    const s = createFullVillage();
    const house = s.buildings.find((b) => b.kind === 'house' && b.done)!;
    house.upgrade = { id: 'porch', progress: 0, required: 10 };
    const crew = s.villagers.filter((v) => v.age >= 16).slice(0, 4);
    crew.forEach((v) => {
      v.job = 'builder';
      v.stay = { x: 1, y: 1 };
    });
    const spots = crew.map((v) => workplaceOf(s, v));
    for (const [x, y] of spots) {
      expect(Math.hypot(x - house.x, y - house.y)).toBeLessThan(5); // at the house, not at their old spot
      expect(pointInObb([x, y], buildingObb(house))).toBe(false); // in the yard, not inside the walls
      expect(walkable(s, x, y)).toBe(true);
    }
    expect(new Set(spots.map((p) => p.join(','))).size).toBe(crew.length);
  });

  it('an open site comes before a house upgrade, as the builders work it first', () => {
    const s = createFullVillage();
    const house = s.buildings.find((b) => b.kind === 'house' && b.done)!;
    house.upgrade = { id: 'porch', progress: 0, required: 10 };
    const site = addBuilding(s, 'field', { x: 20.3, y: 21.1, rot: 0 });
    const v = s.villagers.find((x) => x.age >= 16)!;
    v.job = 'builder';
    expectAtEdge(workplaceOf(s, v), site);
  });

  it('a villager ordered to build stands at the edge of the rotated site', () => {
    const s = createFullVillage();
    const site = addBuilding(s, 'field', { x: 20.3, y: 21.1, rot: 0.6 });
    for (const v of s.villagers.slice(0, 8)) {
      v.task = { type: 'build', buildingId: site.id } as never;
      expectAtEdge(villagerPosition(s, v, 0.3), site);
    }
  });

  it('farmers work inside a turned field', () => {
    const s = createFullVillage();
    const field = s.buildings.find((b) => b.kind === 'field')!;
    field.rot = 1.1;
    const [x, y] = workplaceOf(s, s.villagers.find((v) => v.job === 'farmer')!);
    expect(pointInObb([x, y], buildingObb(field))).toBe(true);
  });

  it('the yard before the door of a turned house is outside its walls, on its plot, and turns with it', () => {
    const s = createFullVillage();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    house.rot = 0.9;
    const [x, y] = yardPoint(house);
    expect(covers(house, [x, y])).toBe(false);
    expect(Math.hypot(x - house.x, y - house.y)).toBeLessThan(1);
    house.rot = 0.9 + Math.PI;
    const [ox, oy] = yardPoint(house);
    expect(ox - house.x).toBeCloseTo(-(x - house.x));
    expect(oy - house.y).toBeCloseTo(-(y - house.y));
  });

  it("a villager's yard is the yard of their own family's house, found by family and not by coordinates", () => {
    const s = createFullVillage();
    const farmer = s.villagers.find((v) => v.job === 'farmer')!;
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === farmer.familyId)!;
    house.rot = 0.7;
    const near = (p: [number, number]) => Math.hypot(p[0] - house.x, p[1] - house.y);
    expect(near(yardOf(s, farmer))).toBeLessThan(5);
    // A house a hair off its recorded spot is still found.
    house.x += 1e-9;
    expect(near(yardOf(s, farmer))).toBeLessThan(5);
    // Without a house of its own a family stands near the village centre.
    s.buildings = s.buildings.filter((b) => b !== house);
    const c = homeOf(s, farmer);
    const [yx, yy] = yardOf(s, farmer);
    expect(Math.hypot(yx - c[0], yy - c[1])).toBeLessThan(5);
  });

  it('villagers of one family stand scattered near the house, not in one clump, off the house and lake', () => {
    const s = createFullVillage();
    for (const fam of s.families) {
      const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === fam.id)!;
      const spots = s.villagers.filter((v) => v.familyId === fam.id).map((v) => yardOf(s, v));
      for (const [x, y] of spots) {
        expect(Math.hypot(x - house.x, y - house.y)).toBeLessThan(5);
        expect(covers(house, [x, y])).toBe(false);
        expect(inRegion(s.map, 'pond', x, y)).toBe(false);
      }
      if (spots.length > 1) expect(new Set(spots.map((p) => p.join())).size).toBe(spots.length);
    }
  });

  it('the scatter is the same for the same game and does not change as time passes', () => {
    const a = createFullVillage();
    const b = createFullVillage();
    expect(a.villagers.map((v) => yardOf(a, v))).toEqual(b.villagers.map((v) => yardOf(b, v)));
  });

  it('a villager does not jump when something is built or a tree changes near their spot', () => {
    const s = createFullVillage();
    const who = s.villagers[0];
    const before = yardOf(s, who);
    s.buildings.push({ ...s.buildings.find((b) => b.kind === 'house')!, id: 99999, familyId: -1, x: before[0] + 1.5, y: before[1] });
    s.nodes = s.nodes.filter((n) => Math.hypot(n.x - before[0], n.y - before[1]) > 3);
    expect(yardOf(s, who)).toEqual(before);
  });

  it('a villager with no house of their own does not jump when another house is built', () => {
    const s = createFullVillage();
    const who = s.villagers[0];
    s.buildings = s.buildings.filter((b) => !(b.kind === 'house' && b.familyId === who.familyId));
    const before = yardOf(s, who);
    const other = s.buildings.find((b) => b.kind === 'house')!;
    s.buildings.push({ ...other, id: 99998, familyId: -2, x: other.x + 15, y: other.y + 15 });
    expect(yardOf(s, who)).toEqual(before);
  });

  it("a gatherer carries each load back to the door of the house they belong to, not to their scattered spawn spot", () => {
    const g = createFullVillage();
    const who = g.villagers.find((v) => v.age >= 20)!;
    const house = g.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!;
    const door = yardPoint(house);
    const spawn = yardOf(g, who);
    g.nodes = [{ id: 1, kind: 'tree', x: Math.floor(house.x) + 6.3, y: Math.floor(house.y) + 0.7, amount: 100 }];
    who.job = 'idle';
    const task = { type: 'gather' as const, nodeId: 1, kind: 'tree' as const, x: g.nodes[0].x, y: g.nodes[0].y, previousJob: 'idle' as const };
    expect(Math.hypot(spawn[0] - door[0], spawn[1] - door[1])).toBeGreaterThan(0.3); // spawn and the house are apart
    for (const atYard of [false, true]) {
      who.task = { ...task, leg: 'out', legT: 0 }; // the start of a trip: out from the door too
      const start = villagerPosition(g, who, WORK_DAY.atWork, atYard);
      expect(Math.hypot(start[0] - door[0], start[1] - door[1])).toBeLessThan(0.01);
      who.task = { ...task, leg: 'back', legT: 1 }; // the end of a trip: the load arrives
      const end = villagerPosition(g, who, WORK_DAY.atWork + 1e-9, atYard);
      expect(Math.hypot(end[0] - door[0], end[1] - door[1])).toBeLessThan(0.01);
      expect(Math.hypot(end[0] - spawn[0], end[1] - spawn[1])).toBeGreaterThan(0.3);
    }
  });

  it('a villager not gathering still stays at the house by default (unchanged)', () => {
    const g = createFullVillage();
    const v = g.villagers.find((x) => x.job === 'idle')!;
    expect(villagerPosition(g, v, 1)).toEqual(homeOf(g, v));
  });

  it('at night a villager is at their side door when the view asks for it', () => {
    const s = createFullVillage();
    const farmer = s.villagers.find((v) => v.job === 'farmer')!;
    expect([...villagerPosition(s, farmer, 1, true)]).toEqual([...bedOf(s, farmer)!]);
    expect(villagerPosition(s, farmer, 1)).toEqual(homeOf(s, farmer));
  });
});

describe('a villager sent to a point', () => {
  it('walks from where they set out, then heads home for the night', async () => {
    const { createFullVillage } = await import('./state');
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const [hx, hy] = bedOf(s, v)!.step!;
    const d = 6; // near enough to go home from each night
    const dir = [1, -1].map((k) => [hx + k * d, hy] as const).find(([x, y]) => walkable(s, x, y));
    expect(dir).toBeDefined();
    const [sx, sy] = dir!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x: sx, y: sy } })).toBeNull();
    expect(villagerPosition(s, v, 0, true)).toEqual([hx, hy]);
    const mid = villagerPosition(s, v, d / balance.orders.walkUnitsPerDay / 2, true);
    // Half way, or nearly: the way may bend round a neighbour's house.
    expect(Math.abs(mid[0] - (hx + sx) / 2)).toBeLessThan(1);
    expect(villagerPosition(s, v, 0.2, true)).toEqual([sx, sy]);
    expect([...villagerPosition(s, v, 0.9, true)]).toEqual([...bedOf(s, v)!]);
  });
});

describe('a moved villager sent to work', () => {
  it('walks from their spot into the work route without jumping', async () => {
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const b = s.buildings.find((x) => x.kind === 'house')!;
    const site = addBuilding(s, 'woodcutterHut', { x: b.x + 6, y: b.y, rot: 0 }, { done: false });
    v.task = { type: 'go', x: b.x - 4, y: b.y + 3, fromX: b.x - 4, fromY: b.y + 3, walked: 1, previousJob: 'idle' };
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id: site.id, dayFraction: 0.2 } })).toBeNull();
    expect(villagerPosition(s, v, 0.2)).toEqual([b.x - 4, b.y + 3]);
    const mid = villagerPosition(s, v, 0.2005);
    expect(Math.hypot(mid[0] - (b.x - 4), mid[1] - (b.y + 3))).toBeLessThan(1);
    const later = villagerPosition(s, v, 0.6);
    delete (v.task as { lead?: unknown }).lead;
    expect(later).toEqual(villagerPosition(s, v, 0.6));
  });

  it('walks at the winter pace in winter', async () => {
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    s.day = 3 * balance.daysPerSeason;
    expect(calendarOf(s.day).season).toBe('winter');
    const v = s.villagers.find((x) => x.age >= 20)!;
    const b = s.buildings.find((x) => x.kind === 'house')!;
    const site = addBuilding(s, 'woodcutterHut', { x: b.x + 6, y: b.y, rot: 0 }, { done: false });
    v.task = { type: 'go', x: b.x - 4, y: b.y + 3, fromX: b.x - 4, fromY: b.y + 3, walked: 1, previousJob: 'idle' };
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id: site.id, dayFraction: 0.2 } })).toBeNull();
    const lead = (v.task as unknown as { lead: { x: number; y: number } }).lead;
    const route = (() => {
      const saved = v.task as { lead?: unknown };
      const l = saved.lead;
      delete saved.lead;
      const r = villagerPosition(s, v, 0.2);
      saved.lead = l;
      return r;
    })();
    // The way they walk goes round the hut, so it is longer than the straight line.
    const d = travelLength(s.map, routeBetween(s, [lead.x, lead.y], route));
    const summerDays = d / balance.orders.walkUnitsPerDay;
    // Past the summer arrival time, but short of the winter one, they are still on the way.
    const p = villagerPosition(s, v, 0.2 + summerDays * 1.5);
    expect(Math.hypot(p[0] - route[0], p[1] - route[1])).toBeGreaterThan(1e-6);
    // ...and they arrive at the winter time.
    const q = villagerPosition(s, v, 0.2 + (summerDays / balance.orders.winterSpeed) * 1.01);
    expect(q).toEqual(route);
  });

  it('does not jump or rewind when a walk ordered at dusk crosses into winter', async () => {
    const { applyCommand } = await import('./commands');
    const { advanceDay } = await import('./tick');
    const s = createFullVillage(1);
    s.day = 3 * balance.daysPerSeason - 1; // last day of autumn
    expect(calendarOf(s.day).season).toBe('autumn');
    const v = s.villagers.find((x) => x.age >= 20)!;
    const house = s.buildings.find((x) => x.kind === 'house')!;
    // A long walk across the map, ordered late in the day, so dark falls on the way and it is still under way when winter starts.
    const x = house.x + 40;
    s.nodes = []; // the walk goes round things; here it is a straight one across bare ground
    s.plots = [];
    const y = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((d) => house.y + d).find((yy) => walkable(s, x, yy) && findPath(s, yardOf(s, v), [x, yy])?.length === 2)!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x, y, dayFraction: WORK_DAY.leaveWork - 0.06 } })).toBeNull();
    const task = v.task as Extract<NonNullable<typeof v.task>, { type: 'go' }>;
    expect(task.walked).toBeLessThan(0);
    const d = Math.hypot(task.x - task.fromX, task.y - task.fromY);
    const dist = (p: number[]) => Math.hypot(p[0] - task.fromX, p[1] - task.fromY);
    const before = villagerPosition(s, v, 0.9999);
    expect(dist(before)).toBeGreaterThan(0);
    expect(dist(before)).toBeLessThan(d);
    advanceDay(s);
    expect(calendarOf(s.day).season).toBe('winter');
    // Midnight: no jump, and no step back along the route.
    const after = villagerPosition(s, v, 0);
    expect(dist(after)).toBeGreaterThanOrEqual(dist(before) - 1e-6);
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(0.5);
    // The rest of the walk is at the winter pace, not the autumn one.
    const winterStep = (balance.orders.walkUnitsPerDay * balance.orders.winterSpeed) / d;
    const mid = villagerPosition(s, v, 0.02);
    expect(dist(mid)).toBeCloseTo(Math.min(1, task.walked + 0.02 * winterStep) * d, 0); // the route bends a little at the doorstep
  });
});

describe('a moved villager whose order ends', () => {
  async function moved() {
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20 && x.job === 'farmer') ?? s.villagers.find((x) => x.age >= 20)!;
    const h = homeOf(s, v);
    const spot: [number, number] = [h[0] - 12, h[1] + 9];
    v.task = { type: 'go', x: spot[0], y: spot[1], fromX: spot[0], fromY: spot[1], walked: 1, previousJob: v.job };
    return { applyCommand, s, v, spot };
  }
  const jump = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it('does not jump when the order is cancelled mid-day', async () => {
    const { applyCommand, s, v, spot } = await moved();
    expect(applyCommand(s, { type: 'cancelOrder', villagerId: v.id, dayFraction: 0.2 })).toBeNull();
    expect(jump(villagerPosition(s, v, 0.2), spot)).toBeLessThan(0.01);
    expect(jump(villagerPosition(s, v, 0.2005), spot)).toBeLessThan(1);
  });

  it('does not jump when a job is chosen for them mid-day', async () => {
    const { applyCommand, s, v, spot } = await moved();
    expect(applyCommand(s, { type: 'setJob', villagerId: v.id, job: 'idle', dayFraction: 0.2 })).toBeNull();
    expect(jump(villagerPosition(s, v, 0.2), spot)).toBeLessThan(0.01);
  });

  it('walks back between the spot and their routine, then reaches the routine', async () => {
    const { applyCommand, s, v, spot } = await moved();
    applyCommand(s, { type: 'cancelOrder', villagerId: v.id, dayFraction: 0.2 });
    const routine = (f: number) => {
      const lead = v.lead;
      delete v.lead;
      const p = villagerPosition(s, v, f);
      v.lead = lead;
      return p;
    };
    const mid = villagerPosition(s, v, 0.2005);
    expect(jump(mid, spot)).toBeGreaterThan(0.01);
    expect(jump(mid, routine(0.2005))).toBeGreaterThan(0.01);
    const withLead = villagerPosition(s, v, 0.9);
    delete v.lead;
    expect(withLead).toEqual(villagerPosition(s, v, 0.9));
  });
});

describe('a decision resolved for a moved villager', () => {
  it('does not make them jump', async () => {
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const h = homeOf(s, v);
    const spot: [number, number] = [h[0] - 12, h[1] + 9];
    v.task = { type: 'go', x: spot[0], y: spot[1], fromX: spot[0], fromY: spot[1], walked: 1, previousJob: v.job };
    s.decisions = [{ id: 99, villagerId: v.id, wish: 'farmer' } as (typeof s.decisions)[number]];
    expect(applyCommand(s, { type: 'resolveDecision', decisionId: 99, accept: false, dayFraction: 0.2 })).toBeNull();
    const p = villagerPosition(s, v, 0.2);
    expect(Math.hypot(p[0] - spot[0], p[1] - spot[1])).toBeLessThan(0.01);
  });
});

describe('a new order for someone walking back from a cancelled order', () => {
  it('starts the new walk from where they are shown, not from home', async () => {
    const { applyCommand } = await import('./commands');
    const { currentSpot } = await import('./orders');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const h = homeOf(s, v);
    v.lead = { x: h[0] - 12, y: h[1] + 9, day: s.day, at: 0.2 };
    const p = currentSpot(s, v, 0.2);
    expect(Math.hypot(p[0] - v.lead.x, p[1] - v.lead.y)).toBeLessThan(0.01);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x: h[0] - 2, y: h[1] + 1, dayFraction: 0.2 } })).toBeNull();
    const t = v.task as { fromX: number; fromY: number };
    expect(Math.hypot(t.fromX - (h[0] - 12), t.fromY - (h[1] + 9))).toBeLessThan(0.01);
  });
});

describe('an order given after the walk back has finished', () => {
  it('does not start from home', async () => {
    const { applyCommand } = await import('./commands');
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const h = homeOf(s, v);
    v.lead = { x: h[0] - 3, y: h[1] + 2, day: s.day, at: 0 };
    s.nodes = [{ id: 7001, kind: 'tree', x: h[0] + 8, y: h[1] + 8, amount: 50 } as (typeof s.nodes)[number]];
    applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: 7001, dayFraction: 0.9 } });
    expect(v.task && 'lead' in v.task ? v.task.lead : undefined).toBeUndefined();
  });
});

describe('working day', () => {
  it('the sim working day matches the view clock', async () => {
    const { WORK_DAY } = await import('./orders');
    expect(WORK_DAY.leaveWork).toBe(WORK_ENDS);
    expect(balance.nightStartsAt).toBe(SUNSET_AT);
  });
});

describe('the daily commute pace', () => {
  const s = createFullVillage();
  const farmer = s.villagers.find((v) => v.name === 'István')!;
  const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it('walks out at a real walking pace, not stretched over the whole morning window', () => {
    const home = villagerPosition(s, farmer, 0, true);
    const work = villagerPosition(s, farmer, WORK_DAY.atWork + 0.001, true);
    const d = dist(home, work);
    expect(d).toBeGreaterThan(1);
    // Arrives well before the morning window closes: the walk takes only distance / pace of a day.
    const walkDays = d / balance.orders.walkUnitsPerDay;
    expect(walkDays).toBeLessThan(WORK_DAY.atWork / 2);
    const arrived = villagerPosition(s, farmer, walkDays + 0.002, true);
    expect(dist(arrived, work)).toBeLessThan(1e-6);
  });

  it('walks home at a real pace after work, then waits at the door', () => {
    const work = villagerPosition(s, farmer, WORK_DAY.leaveWork - 0.001, true);
    const home = villagerPosition(s, farmer, 0.99, true);
    const walkDays = dist(work, home) / balance.orders.walkUnitsPerDay;
    const there = villagerPosition(s, farmer, WORK_DAY.leaveWork + walkDays + 0.002, true);
    expect(dist(there, home)).toBeLessThan(1e-6);
  });
});

describe('long walks keep the walking pace', () => {
  const STEP = 0.0005;
  /** The furthest anyone gets in one step between two moments, as a multiple of what the walking pace allows. */
  const rush = (s: ReturnType<typeof createFullVillage>, v: ReturnType<typeof createFullVillage>['villagers'][number], from: number, to: number) => {
    let worst = 0;
    let at = villagerPosition(s, v, from, true);
    for (let f = from + STEP; f <= to; f += STEP) {
      const next = villagerPosition(s, v, f, true);
      worst = Math.max(worst, Math.hypot(next[0] - at[0], next[1] - at[1]) / (STEP * walkUnitsPerDay(s)));
      at = next;
    }
    return worst;
  };
  /** A village on bare ground with the farmers' field `far` units from their house. */
  const farField = (far: number) => {
    const s = createFullVillage();
    s.nodes = [];
    s.map.paths = []; // on a path they would be quicker than the pace over grass
    const v = s.villagers.find((x) => x.name === 'István')!;
    const field = s.buildings.find((b) => b.kind === 'field')!;
    const home = homeOf(s, v);
    field.x = home[0] + far;
    field.y = home[1];
    s.buildings = s.buildings.filter((b) => b.kind !== 'field' || b === field);
    return { s, v };
  };

  it('does not hurry someone home from a field 18 units away', () => {
    const { s, v } = farField(18);
    expect(rush(s, v, WORK_DAY.leaveWork, 0.9995)).toBeLessThan(1.05);
    expect(isIndoors(s, v, WORK_DAY.leaveWork + 0.02)).toBe(false); // still on the road
    expect(isIndoors(s, v, 0.9995)).toBe(true);
  });

  it('does not hurry someone out to a field 30 units away in the morning', () => {
    const { s, v } = farField(30);
    expect(rush(s, v, 0, WORK_DAY.atWork)).toBeLessThan(1.05);
  });

  it('does not hurry someone out to a quarry 35 units away on a winter morning', () => {
    const { s, v } = farField(35);
    s.day = 3 * balance.daysPerSeason + 5;
    const at = s.buildings.find((b) => b.kind === 'field')!;
    addBuilding(s, 'quarry', { x: at.x, y: at.y, rot: 0 }, { done: true });
    s.buildings = s.buildings.filter((b) => b !== at);
    v.job = 'miner';
    expect(rush(s, v, 0, 0.3)).toBeLessThan(1.05);
    const work = workplaceOf(s, v);
    const there = villagerPosition(s, v, 0.3, true);
    expect(Math.hypot(there[0] - work[0], there[1] - work[1])).toBeLessThan(1e-6);
  });

  it.each(['woodcutter', 'farmer'] as const)('a %s far from home starts the round once they have walked there', (job) => {
    const { s, v } = farField(60);
    s.day = balance.daysPerSeason; // summer
    const field = s.buildings.find((b) => b.kind === 'field')!;
    if (job === 'woodcutter') {
      addBuilding(s, 'woodcutterHut', { x: field.x, y: field.y, rot: 0 }, { done: true });
      s.buildings = s.buildings.filter((b) => b !== field);
      s.nodes = [{ id: 1, kind: 'tree', x: field.x + 4, y: field.y, amount: 33 }];
    }
    v.job = job;
    let at = villagerPosition(s, v, 0, true);
    for (let f = 0.002; f < 0.3; f += 0.002) {
      stepRounds(s, f - 0.002, f);
      s.dayClock = f;
      const next = villagerPosition(s, v, f, true);
      expect(Math.hypot(next[0] - at[0], next[1] - at[1]), `at ${f}`).toBeLessThan(0.002 * walkUnitsPerDay(s) * 1.05 + (v.round ? 0.8 : 0)); // a step of the round is a second long
      at = next;
    }
    expect(v.round).toBeDefined();
  });

  it('does not hurry the winter company to a far fonó or home from it', () => {
    const s = createFullVillage();
    s.nodes = [];
    s.map.paths = []; // the pace over grass
    s.day = 3 * balance.daysPerSeason + 5;
    const v = s.villagers.find((x) => x.age >= 17 && x.spouseId !== undefined)!;
    v.job = 'idle';
    const home = homeOf(s, v);
    addBuilding(s, 'spinningHouse', { x: home[0] + 12, y: home[1], rot: 0 }, { done: true });
    s.fono.warm = true;
    expect(rush(s, v, WORK_DAY.leaveWork, 0.9995)).toBeLessThan(1.05);
    expect(isIndoors(s, v, 0.9995)).toBe(true);
  });
});

describe('the evening walk to the fonó and the green', () => {
  it('stays a walk, however late work ends', () => {
    expect(hoursOf('spring').gatherAt - WORK_DAY.leaveWork).toBeGreaterThanOrEqual(0.06 - 1e-9);
    expect(hoursOf('spring').gatherAt).toBeLessThan(0.9); // and the company still has time at the fonó before going home
  });
});
