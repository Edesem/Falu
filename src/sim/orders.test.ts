import { findPath, pathLength, pointAlong } from './pathfinding';
import { closestOnSegment, pointInObb } from './geom';
import { planPlot } from './building';
import { pathSamples } from './paths';
import balance from './balance.json';
import { applyCommand } from './commands';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerSecond, endOrdersInside, dailyGathering, homeDoor, dropOffPoint, homePoint, yardOf, yardPoint, idleVillagers, orderVillager, tripSeconds, villageCentre, walkable, walkPerDay, walkerSpot, currentSpot, stepWork, finishSite, leadActive, onBuildSite, builderPosition, walkUnitsPerDay, WORK_DAY } from './orders';
import { routeBetween } from './pathfinding';
import { travelLength } from './roads';
import { bedOf } from './orders';
import { attendsFono } from './fonoAttendance';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState, type Villager } from './state';
import { gatherable, isStump, plantProblem, regrowthPerDay, type GameNode, type NodeKind } from './nodes';
import { advanceDay, dailyDelta } from './tick';
import { dailyHeatingNeed } from './winter';
import { carolRoute, villagerPosition } from './positions';
import { inSolid } from './solid';
import type { Building } from './map';
import { buildSpot } from './slots';
import { unlockAll } from './unlocks';

/** A village in summer (when bushes bear) with no other work going on, and only the nodes the test lays out. */
function setup() {
  const s = createFullVillage(1);
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  s.nodes = [];
  s.resources.wood = 0;
  s.resources.stone = 0;
  s.resources.food = 100;
  const who = s.villagers.find((v) => v.age >= 20)!;
  return { s, who };
}

/** Where someone with a house starts the day: on the step outside its side door. */
const doorstep = (s: GameState, v: Villager) => bedOf(s, v)!.step!;

describe('the village centre', () => {
  it('is the mean of the house positions', () => {
    const s = createFullVillage(1);
    const houses = s.buildings.filter((b) => b.kind === 'house');
    expect(houses.length).toBeGreaterThan(1);
    const [x, y] = villageCentre(s);
    expect(x).toBeCloseTo(houses.reduce((t, b) => t + b.x, 0) / houses.length, 6);
    expect(y).toBeCloseTo(houses.reduce((t, b) => t + b.y, 0) / houses.length, 6);
  });

  it('falls back to the middle of the clearing when there are no houses', () => {
    const s = createFullVillage(1);
    s.buildings = [];
    const c = s.map.clearing!;
    expect(villageCentre(s)).toEqual([c.x + c.w / 2, c.y + c.h / 2]);
  });

  it('does not move when the first path is extended or removed', () => {
    const s = createFullVillage(1);
    const before = villageCentre(s);
    const first = s.map.paths[0];
    const last = first.points[first.points.length - 1];
    s.map.paths[0] = { ...first, points: [...first.points, [last[0] + 3, last[1] + 3]] };
    expect(villageCentre(s)).toEqual(before);
    s.map.paths.shift();
    expect(villageCentre(s)).toEqual(before);
  });
});

let nextNodeId = 1000;
function addNode(s: GameState, who: Villager, kind: NodeKind, dx: number, amount: number, dy = 0): GameNode {
  const [hx, hy] = homePoint(s, who);
  const n: GameNode = { id: nextNodeId++, kind, x: Math.floor(hx) + dx, y: Math.floor(hy) + dy, amount };
  s.nodes.push(n);
  return n;
}

const order = (s: GameState, who: Villager, nodeId: number) =>
  applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: nodeId } });

function days(s: GameState, n: number) {
  for (let i = 0; i < n; i++) advanceDay(s);
}

/**
 * Days with the stores emptied each morning: a gatherer fills 500 of a resource in a day now (a load is 10, a second a unit),
 * and a full store ends the order, so tests that count what was cut need room every day.
 */
function daysWithRoom(s: GameState, n: number) {
  for (let i = 0; i < n; i++) {
    s.resources.wood = 0;
    s.resources.stone = 0;
    s.resources.food = 100;
    advanceDay(s);
  }
}

describe('ordering a villager to gather', () => {
  it('sends them to the node and takes them off their job', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const tree = addNode(s, who, 'tree', 3, 30);
    expect(order(s, who, tree.id)).toBeNull();
    expect(who.task).toMatchObject({ type: 'gather', nodeId: tree.id });
    expect(who.job).toBe('idle');
    expect(idleVillagers(s)).not.toContain(who);
  });

  it('refuses children the heavy work and the very young any work', () => {
    const { s, who } = setup();
    const stone = addNode(s, who, 'stone', 3, 15);
    const bush = addNode(s, who, 'bush', 3, 8);
    who.age = 12;
    expect(order(s, who, stone.id)).toBe("Children can't break stone");
    expect(order(s, who, bush.id)).toBeNull();
    who.task = undefined;
    who.age = 6;
    expect(order(s, who, bush.id)).toBe('Too young to work');
  });

  it('refuses an empty node, a missing one and bushes in winter', () => {
    const { s, who } = setup();
    const bush = addNode(s, who, 'bush', 3, 0);
    expect(order(s, who, bush.id)).toBe('That bush is empty');
    expect(order(s, who, 424242)).toBe('Nothing like that to work');
    bush.amount = 8;
    s.day = 3 * balance.daysPerSeason + 5; // winter
    expect(order(s, who, bush.id)).toBe('There are no berries in winter');
  });
});

describe('a gathering day', () => {
  it('a near node yields more than a far one, since the walks are shorter', () => {
    const near = setup();
    const far = setup();
    const nearTree = addNode(near.s, near.who, 'tree', 4, 400);
    const farTree = addNode(far.s, far.who, 'tree', 11, 400, 0);
    order(near.s, near.who, nearTree.id);
    order(far.s, far.who, farTree.id);
    daysWithRoom(near.s, 1);
    daysWithRoom(far.s, 1);
    const nearCut = 400 - nearTree.amount;
    const farCut = 400 - farTree.amount;
    expect(farCut).toBeGreaterThan(0);
    expect(nearCut).toBeGreaterThan(farCut);
  });

  it('delivers a load the first day even from a node at the edge of the search radius', () => {
    const { s, who } = setup();
    // About 15.5 units out: the round trip is a few real seconds, so it is no obstacle.
    const far = addNode(s, who, 'tree', 11, 400, 11);
    order(s, who, far.id);
    days(s, 1);
    expect(far.amount).toBeLessThan(400);
  });

  it('is slower for a child than for an adult', () => {
    const a = setup();
    const c = setup();
    const t1 = addNode(a.s, a.who, 'bush', 3, 400);
    const t2 = addNode(c.s, c.who, 'bush', 3, 400);
    c.who.age = 12;
    order(a.s, a.who, t1.id);
    order(c.s, c.who, t2.id);
    daysWithRoom(a.s, 1);
    daysWithRoom(c.s, 1);
    // Compare what was picked, not the stores: a child also eats less.
    expect(400 - t1.amount).toBeGreaterThan(400 - t2.amount);
    expect(400 - t2.amount).toBeGreaterThan(0);
  });

  it('practises the matching skill', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 4000);
    const before = who.skills.woodcutter ?? 0;
    order(s, who, tree.id);
    daysWithRoom(s, 1);
    expect(who.skills.woodcutter ?? 0).toBeGreaterThan(before);
  });
});

describe('a tree that is growing back', () => {
  it('cannot be ordered on yet, and says so', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 4);
    tree.amount = 0.5;
    expect(order(s, who, tree.id)).toBe('That tree is still growing back');
    tree.amount = 0;
    expect(order(s, who, tree.id)).toBe('That tree is still growing back');
  });
});

describe('the top bar forecast', () => {
  it('counts a growing tree that fills up overnight, as the real day will', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 400);
    order(s, who, tree.id);
    tree.amount = balance.nodes.tree.amount - 1e-4;
    tree.felled = true;
    const before = tree.amount;
    expect(dailyDelta(s).wood).toBeGreaterThan(-dailyHeatingNeed(s));
    expect(tree.amount).toBe(before); // forecasting leaves the real forest alone
    advanceDay(s);
    expect(s.gathered.wood ?? 0).toBeGreaterThan(0);
  });
});

describe('when a node runs out', () => {
  it('moves on to the nearest node of the same kind, then goes idle when none is near', () => {
    const { s, who } = setup();
    const first = addNode(s, who, 'tree', 3, 4);
    const second = addNode(s, who, 'tree', 5, 4);
    const nearer = addNode(s, who, 'tree', 4, 4, 1);
    const stone = addNode(s, who, 'stone', 3, 15, 1);
    const distant = addNode(s, who, 'tree', 40, 20);
    order(s, who, first.id);
    const rate = regrowthPerDay(s)(distant); // far from any other tree: the lone rate, every night
    expect(rate).toBeGreaterThan(0);
    days(s, 12);
    // Emptied trees start to regrow, but nobody cuts them again before they are full.
    for (const t of [first, nearer, second]) expect(gatherable(s, t)).toBe(false);
    expect(stone.amount).toBe(15);
    expect(distant.amount).toBeCloseTo(20 + 12 * rate, 10); // untouched: it only regrows
    expect(who.task).toBeUndefined();
    expect(idleVillagers(s)).toContain(who);
  });

  it('puts them back on the job they were taken from', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const tree = addNode(s, who, 'tree', 3, 4);
    order(s, who, tree.id);
    days(s, 6);
    expect(who.task).toBeUndefined();
    expect(who.job).toBe('farmer');
  });

  it('tells the village log when someone stands idle', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 4);
    order(s, who, tree.id);
    days(s, 6);
    const note = s.log.find((l) => l.text.includes(who.name) && l.text.includes('idle'))!;
    // It opens with their name, so the News menu can tell notes that say the same of several people as one.
    expect(note.kind).toBe('work');
    expect(note.text.startsWith(`${note.who} `)).toBe(true);
  });

  it('stops at a used-up stone, which is gone for good', () => {
    const { s, who } = setup();
    const stone = addNode(s, who, 'stone', 3, 4);
    order(s, who, stone.id);
    days(s, 10);
    expect(s.nodes.find((n) => n.id === stone.id)).toBeUndefined();
    expect(s.resources.stone).toBeCloseTo(4, 9);
    expect(who.task).toBeUndefined();
  });
});

describe('forecast and idle villagers', () => {
  it('puts the gathered income into the daily forecast', () => {
    const { s, who } = setup();
    const before = dailyDelta(s).wood;
    const tree = addNode(s, who, 'tree', 3, 400);
    order(s, who, tree.id);
    expect(dailyDelta(s).wood).toBeGreaterThan(before);
  });

  it('counts working-age villagers with neither a job nor an order as idle', () => {
    const { s, who } = setup();
    const grown = s.villagers.filter((v) => v.age >= 10);
    expect(idleVillagers(s)).toHaveLength(grown.length);
    const tree = addNode(s, who, 'tree', 3, 30);
    order(s, who, tree.id);
    expect(idleVillagers(s)).toHaveLength(grown.length - 1);
  });
});

describe('ordering a villager to build', () => {
  it('works the chosen site until it is finished, then frees them', () => {
    const { s, who } = setup();
    const b = {
      id: 9001, kind: 'storehouse' as const, x: 1.5, y: 1.5, rot: 0, w: 1, h: 1, progress: 0, required: 6, done: false,
    };
    s.buildings.push(b);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id } })).toBeNull();
    expect(who.task).toMatchObject({ type: 'build', buildingId: b.id });
    days(s, 1);
    expect(b.progress).toBeGreaterThan(0);
    days(s, 10);
    expect(b.done).toBe(true);
    expect(who.task?.type).not.toBe('build'); // free of the order; an idle villager just stands by the new building
  });

  describe('after the building is finished', () => {
    const finishSite = (job: Villager['job']) => {
      const { s, who } = setup();
      who.job = job;
      const b = { id: 9010, kind: 'storehouse' as const, x: 1.5, y: 1.5, rot: 0, w: 1, h: 1, progress: 0, required: 6, done: false };
      s.buildings.push(b);
      applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id } });
      for (let i = 0; i < 10 && !b.done; i++) days(s, 1);
      expect(b.done).toBe(true);
      return { s, who, b, spot: buildSpot(s, b, who.id) };
    };
    const near = (p: [number, number], q: [number, number]) => expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1e-6);

    it('an idle villager waits where the building was built, and comes back there after a stroll', () => {
      const { s, who, b } = finishSite('idle');
      expect(who.task).toBeUndefined(); // still idle, so the player can give them work
      expect(idleVillagers(s)).toContain(who);
      const stands = villagerPosition(s, who, 0.99);
      expect(Math.hypot(stands[0] - b.x, stands[1] - b.y)).toBeLessThan(5); // by the new building, not at home
      expect(walkable(s, stands[0], stands[1])).toBe(true); // and not inside its walls
      days(s, 1);
      for (const f of [0, 0.99]) near(villagerPosition(s, who, f), stands);
    });

    it('a builder with no site to work stays where the last one was built', () => {
      const { s, who, b } = finishSite('builder');
      expect(who.job).toBe('builder');
      const stands = villagerPosition(s, who, 0.5);
      expect(Math.hypot(stands[0] - b.x, stands[1] - b.y)).toBeLessThan(5);
      near(villagerPosition(s, who, 0.3), stands);
      days(s, 1);
      near(villagerPosition(s, who, 0.5), stands);
    });

    it('is cleared by a new order or a chosen job', () => {
      const a = finishSite('idle');
      expect(a.who.stay).toBeDefined();
      applyCommand(a.s, { type: 'setJob', villagerId: a.who.id, job: 'idle' });
      expect(a.who.stay).toBeUndefined();
      const c = finishSite('idle');
      const tree = addNode(c.s, c.who, 'tree', 3, 30);
      order(c.s, c.who, tree.id);
      expect(c.who.stay).toBeUndefined();
    });

    it('keeps the spot through a save and load', () => {
      const { s, who } = finishSite('idle');
      const loaded = deserialize(serialize(s));
      expect(loaded.villagers.find((v) => v.id === who.id)!.stay).toEqual(who.stay);
    });

    it('moves on when a new building is put up over the spot', () => {
      const { s, who } = finishSite('idle');
      const { x, y } = who.stay!;
      const house = { id: 9011, kind: 'storehouse' as const, x, y, rot: 0, w: 1, h: 1, progress: 0, required: 6, done: false };
      s.buildings.push(house);
      endOrdersInside(s, house);
      expect(who.stay).toBeUndefined();
    });

    it('someone with a job to do walks from the site to their workplace', () => {
      const { who, spot } = finishSite('farmer');
      expect(who.job).toBe('farmer');
      expect(who.lead).toMatchObject({ x: spot[0], y: spot[1] });
    });
  });

  it('goes faster on a house when a Roma clay digger makes bricks', () => {
    const progress = (brickmaker: boolean) => {
      const { s, who } = setup();
      if (brickmaker) s.villagers.find((v) => v.name === 'Gyula')!.job = 'clayDigger';
      const b = { id: 9002, kind: 'house' as const, x: 2, y: 2, rot: 0, w: 2, h: 2, progress: 0, required: 50000, done: false };
      s.buildings.push(b);
      applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id } });
      days(s, 1);
      return b.progress;
    };
    expect(progress(true)).toBeGreaterThan(progress(false));
  });

  it('does no building while the villager is still walking to the site, and starts once they stand on it', () => {
    const progressAt = (distance: number, to: number) => {
      const { s, who } = setup();
      const [yx, yy] = yardOf(s, who);
      const b = { id: 9003, kind: 'storehouse' as const, x: yx + distance, y: yy, rot: 0, w: 1, h: 1, progress: 0, required: 100000, done: false };
      s.buildings.push(b);
      s.dayClock = 0.3;
      applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id, dayFraction: 0.3 } });
      stepWork(s, to);
      return b.progress;
    };
    const far = balance.orders.walkUnitsPerDay / 4; // a quarter of a day on foot, so they stand on the site from about 0.55
    expect(progressAt(far, 0.5)).toBe(0); // still on the road: no progress at all
    const arrived = progressAt(far, 0.6);
    expect(arrived).toBeGreaterThan(0);
    expect(arrived).toBeLessThan(progressAt(0.5, 0.6) * 0.5); // only the time on the site counts, not the walk
  });

  it('an order given the evening before still waits for the walk from home next morning', () => {
    const { s, who } = setup();
    const [yx, yy] = yardOf(s, who);
    const b = { id: 9004, kind: 'storehouse' as const, x: yx + 60, y: yy, rot: 0, w: 1, h: 1, progress: 0, required: 100000, done: false };
    s.buildings.push(b);
    s.dayClock = 0.9;
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id, dayFraction: 0.9 } });
    s.day += 1;
    s.dayClock = 0;
    stepWork(s, 0.03); // the lead walk is long over, but they are still on the road from home
    expect(b.progress).toBe(0);
    stepWork(s, 0.2);
    expect(b.progress).toBeGreaterThan(0);
  });

  it('does no building for someone whose lead was dropped by a load until they have walked from home', () => {
    const { s, who } = setup();
    const [yx, yy] = yardOf(s, who);
    const b = { id: 9005, kind: 'storehouse' as const, x: yx + 300, y: yy, rot: 0, w: 1, h: 1, progress: 0, required: 100000, done: false };
    s.buildings.push(b);
    s.dayClock = 0;
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id } });
    const loaded = deserialize(serialize(s));
    loaded.dayClock = 0;
    stepWork(loaded, 0.03);
    expect(loaded.buildings.find((x) => x.id === b.id)!.progress).toBe(0);
  });

  it('refuses a finished building, and children', () => {
    const { s, who } = setup();
    const done = s.buildings.find((b) => b.done)!;
    const target = (id: number) => ({ type: 'building' as const, id });
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: target(done.id) })).toBe(
      'That is already finished',
    );
    const open = { id: 9002, kind: 'storehouse' as const, x: 1.5, y: 1.5, rot: 0, w: 1, h: 1, progress: 0, required: 6, done: false };
    s.buildings.push(open);
    who.age = 12;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: target(open.id) })).toBe(
      "Children can't build",
    );
  });
});

describe('a villager with the builder job', () => {
  /** A summer village with one builder and one site `distance` from their door. */
  function builderSetup(distance: number) {
    const { s, who } = setup();
    who.job = 'builder';
    s.day += 1;
    const [yx, yy] = yardOf(s, who);
    const site = { id: 9010, kind: 'storehouse' as const, x: yx + distance, y: yy, rot: 0, w: 1, h: 1, progress: 0, required: 100000, done: false };
    s.buildings.push(site);
    return { s, who, site };
  }

  /** When the view first shows them standing where they build: they stay there till the working day ends. */
  function arrival(s: GameState, who: Villager): number {
    const end = villagerPosition(s, who, 0.6, true);
    for (let f = 0; f < 0.6; f += 0.005) {
      const at = villagerPosition(s, who, f, true);
      if (Math.hypot(at[0] - end[0], at[1] - end[1]) < 1e-6) return f;
    }
    return 0.6;
  }

  const far = balance.orders.walkUnitsPerDay / 4;

  it('adds nothing to a site while still walking there, and builds once they are on it', () => {
    const { s, who, site } = builderSetup(far);
    const there = arrival(s, who);
    expect(there).toBeGreaterThan(0.15);
    stepWork(s, there - 0.02);
    expect(site.progress).toBe(0);
    stepWork(s, there + 0.05);
    expect(site.progress).toBeGreaterThan(0);
  });

  it('counts only the builders who are on the site', () => {
    const alone = builderSetup(2);
    stepWork(alone.s, 0.1);
    expect(alone.site.progress).toBeGreaterThan(0); // they live beside it: work starts at dawn

    const pair = builderSetup(2);
    const other = pair.s.villagers.find((v) => v !== pair.who && v.age >= 20 && v.familyId !== pair.who.familyId)!;
    other.job = 'builder';
    other.camp = { x: pair.site.x + far, y: pair.site.y }; // woke in a tent a long way off
    stepWork(pair.s, 0.1);
    expect(pair.site.progress).toBeCloseTo(alone.site.progress, 6);
  });

  it('adds nothing while still walking over from where they were left', () => {
    const { s, who, site } = builderSetup(2);
    s.dayClock = 0.3;
    who.lead = { x: site.x + far, y: site.y, day: s.day, at: 0.3 };
    stepWork(s, 0.45);
    expect(site.progress).toBe(0);
    stepWork(s, 0.7);
    expect(site.progress).toBeGreaterThan(0);
  });
});

describe('a builder whose place of work moves during the day', () => {
  const far = balance.orders.walkUnitsPerDay / 4;
  const apart = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /** A summer village, one housed builder, and sites by their door (`near`) or a quarter day's walk off. */
  function village() {
    const { s, who } = setup();
    who.job = 'builder';
    s.day += 1;
    const [yx, yy] = yardOf(s, who);
    const addSite = (id: number, dx: number, required = 100000) => {
      const site = { id, kind: 'storehouse' as const, x: yx + dx, y: yy, rot: 0, w: 1, h: 1, progress: 0, required, done: false };
      s.buildings.push(site);
      return site;
    };
    return { s, who, addSite };
  }

  /** Moving on at 0.3, they are drawn where they were, and build only after the walk. */
  function walksThere(s: GameState, who: Villager, site: { progress: number }, was: [number, number]) {
    expect(apart(villagerPosition(s, who, s.dayClock, true), was)).toBeLessThan(0.5);
    const at = s.dayClock;
    stepWork(s, at + 0.05);
    expect(site.progress).toBe(0);
    stepWork(s, WORK_DAY.leaveWork - 0.01);
    expect(site.progress).toBeGreaterThan(0);
  }

  it('walks when the site they were on is cancelled and the next one is far off', () => {
    const { s, who, addSite } = village();
    const near = addSite(9010, 2);
    const next = addSite(9011, far);
    stepWork(s, 0.3);
    const was = villagerPosition(s, who, s.dayClock, true);
    expect(applyCommand(s, { type: 'cancelSite', buildingId: near.id })).toBeNull();
    walksThere(s, who, next, was);
  });

  it('walks when given the job during the day', () => {
    const { s, who, addSite } = village();
    const site = addSite(9010, far);
    who.job = 'idle';
    stepWork(s, 0.3);
    s.dayClock = 0.3;
    const was = villagerPosition(s, who, s.dayClock, true);
    expect(applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'builder', dayFraction: 0.3 })).toBeNull();
    walksThere(s, who, site, was);
  });

  it('walks on to the next site when they finish one', () => {
    const { s, who, addSite } = village();
    const near = addSite(9010, 2, 1);
    const next = addSite(9011, far);
    let to = 0;
    while (!near.done) stepWork(s, (to += 0.002));
    const was: [number, number] = buildSpot(s, near, 0);
    expect(apart(villagerPosition(s, who, who.lead!.at, true), was)).toBeLessThan(0.5);
    const spill = next.progress; // the rest of the last step's work
    stepWork(s, to + 0.1);
    expect(next.progress).toBe(spill);
    stepWork(s, WORK_DAY.leaveWork - 0.01);
    expect(next.progress).toBeGreaterThan(spill);
  });

  it('walks on when the dev menu finishes their site', () => {
    const { s, who, addSite } = village();
    const near = addSite(9010, 2);
    const next = addSite(9011, far);
    stepWork(s, 0.3);
    const was = villagerPosition(s, who, s.dayClock, true);
    finishSite(s, near.id, (v) => villagerPosition(s, v, s.dayClock, true));
    walksThere(s, who, next, was);
  });

  it('goes straight to a site beside the last one, however far both are from home', () => {
    const { s, who, addSite } = village();
    const first = addSite(9010, far * 2);
    const next = addSite(9011, far * 2 + 2);
    const [x, y] = buildSpot(s, first, 0);
    who.lead = { x, y, day: s.day, at: 0.001 }; // left standing on the first site early today
    s.dayClock = 0.2; // the walk from home would not be over for half a day
    expect(applyCommand(s, { type: 'cancelSite', buildingId: first.id })).toBeNull();
    stepWork(s, 0.3);
    expect(next.progress).toBeGreaterThan(0);
  });

  it('is followed by the sim exactly as they are drawn', () => {
    const { s, who, addSite } = village();
    const site = addSite(9010, far);
    const same = () => {
      for (let at = s.dayClock; at < WORK_DAY.leaveWork; at += 0.02) {
        expect(apart(builderPosition(s, who, site, at), villagerPosition(s, who, at, true))).toBeLessThan(0.01);
      }
    };
    same(); // from the door in the morning
    s.dayClock = 0.2;
    who.lead = { x: site.x - 5, y: site.y, day: s.day, at: 0.2 };
    same();
  });

  it('starts paving from where they are when a road is marked during their walk', () => {
    const { s, who, addSite } = village();
    addSite(9010, far);
    stepWork(s, 0.05);
    const was = villagerPosition(s, who, s.dayClock, true);
    unlockAll(s);
    s.explored.fill(1);
    expect(applyCommand(s, { type: 'drawPath', points: [[was[0], was[1] + 3], [was[0] + 4, was[1] + 3]] })).toBeNull();
    stepWork(s, 0.051);
    expect(apart(who.paving!.from, was)).toBeLessThan(0.5);
  });

  it('times a sent villager from the doorstep they are drawn leaving', () => {
    const { s, who, addSite } = village();
    who.job = 'idle';
    const site = addSite(9010, far);
    who.task = { type: 'build', buildingId: site.id, previousJob: 'idle' };
    const walk = (from: [number, number]) => travelLength(s.map, routeBetween(s, from, buildSpot(s, site, who.id))) / walkUnitsPerDay(s);
    const door = walk(doorstep(s, who));
    const yard = walk(yardOf(s, who));
    expect(Math.abs(door - yard)).toBeGreaterThan(1e-4);
    expect(onBuildSite(s, who, who.task, site, door - 1e-6)).toBe(false);
    expect(onBuildSite(s, who, who.task, site, door + 1e-6)).toBe(true);
  });
});

describe('cancelling and changing jobs', () => {
  it('drops the order when the player sets a job or cancels', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 30);
    order(s, who, tree.id);
    expect(applyCommand(s, { type: 'cancelOrder', villagerId: who.id })).toBeNull();
    expect(who.task).toBeUndefined();
    order(s, who, tree.id);
    applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'idle' });
    expect(who.task).toBeUndefined();
  });
});

describe('review fixes', () => {
  it('does not claim someone stands idle when they go back to their job', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const tree = addNode(s, who, 'tree', 3, 4);
    order(s, who, tree.id);
    days(s, 6);
    expect(who.job).toBe('farmer');
    expect(s.log.some((l) => l.text.includes(who.name) && l.text.includes('idle'))).toBe(false);
    expect(s.log.some((l) => l.text.includes(who.name) && l.text.includes('back to'))).toBe(true);
  });

  it('ends the order when the stores are full, and forecasts nothing meanwhile', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 400);
    order(s, who, tree.id);
    s.resources.wood = 1e6;
    expect(dailyGathering(s).wood ?? 0).toBe(0);
    days(s, 3);
    expect(tree.amount).toBe(400);
    expect(who.task).toBeUndefined();
  });

  it('drops the order when a coming-of-age decision gives them a job', () => {
    const { s, who } = setup();
    who.age = 14;
    const bush = addNode(s, who, 'bush', 3, 30);
    order(s, who, bush.id);
    s.decisions.push({ id: 77, type: 'comingOfAge', villagerId: who.id, wish: 'woodcutter' });
    applyCommand(s, { type: 'resolveDecision', decisionId: 77, accept: true });
    expect(who.task).toBeUndefined();
  });
});

describe('saving', () => {
  it('keeps orders through a save and load', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 30);
    order(s, who, tree.id);
    const back = deserialize(serialize(s));
    expect(back.villagers.find((v) => v.id === who.id)?.task).toEqual(who.task);
  });

  it('sets a gatherer from a save without the time of day out from their own door at dawn', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 30);
    order(s, who, tree.id);
    const back = deserialize(JSON.stringify({ format: 'falu-save', version: 10, state: s }));
    const [x, y] = homeDoor(back, who);
    expect(back.villagers.find((v) => v.id === who.id)?.task).toEqual({ ...who.task, from: { x, y }, door: undefined });
  });

  it('still loads version 3 saves', () => {
    const s = createFullVillage(1);
    const old = JSON.parse(serialize(s));
    old.version = 3;
    expect(() => deserialize(JSON.stringify(old))).not.toThrow();
  });
});

describe('tripSeconds with float node centres', () => {
  it('measures the walk from the house door to the node centre without a half-unit offset', () => {
    const s = createFullVillage(1);
    s.nodes = []; // walk time follows the way round things, so the test walks over bare ground, straight out from the door
    s.plots = [];
    const v = s.villagers.find((o) => o.age >= 20)!;
    const [hx, hy] = dropOffPoint(s, v);
    const house = s.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === v.familyId)!;
    s.buildings = [house];
    const len = Math.hypot(hx - house.x, hy - house.y);
    const [dx, dy] = [(hx - house.x) / len, (hy - house.y) / len];
    const near = tripSeconds(s, v, 'tree', hx + dx * 3, hy + dy * 3, 1);
    const far = tripSeconds(s, v, 'tree', hx + dx * 6, hy + dy * 6, 1);
    // Walk time is proportional to distance: 3 units out is exactly half of 6 units out.
    expect(far.walk).toBeCloseTo(near.walk * 2, 9);
  });
});

describe('dropOffPoint', () => {
  it("is the door of the villager's own family house, and the yard spot if the family has no house", () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((o) => o.age >= 20)!;
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId)!;
    expect(dropOffPoint(s, v)).toEqual(yardPoint(house));
    s.buildings = s.buildings.filter((b) => b !== house);
    expect(dropOffPoint(s, v)).toEqual(yardOf(s, v));
  });
});

describe('a house door spot beside a neighbour (#697)', () => {
  const setup = (rot = 0) => {
    const s = createFullVillage(1);
    const v = s.villagers.find((o) => o.age >= 20)!;
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === v.familyId)!;
    house.rot = rot;
    // A storehouse close against the side the door spot is on.
    const [x, y] = yardPoint(house);
    const store: Building = { id: 9999, kind: 'storehouse', x: x + Math.cos(rot) * 0.6, y: y + Math.sin(rot) * 0.6, rot, w: 1.6, h: 1.2, done: true, required: 1, progress: 1 };
    s.buildings.push(store);
    expect(inSolid(s.buildings, x, y)).toBe(true);
    return { s, v, house };
  };

  it('is on another side of the house, never inside the neighbour', () => {
    for (const rot of [0, 2.1]) {
      const { s, v, house } = setup(rot);
      const [x, y] = homeDoor(s, v);
      expect(inSolid(s.buildings, x, y)).toBe(false);
      expect(Math.hypot(x - house.x, y - house.y)).toBeLessThan(1.5);
    }
  });

  it('is where the carol singers stop too', () => {
    const { s, v } = setup();
    expect(carolRoute(s)).toContainEqual(homeDoor(s, v));
  });
});

describe('ordering a villager to walk to a point', () => {
  const goTo = (s: GameState, who: Villager, x: number, y: number) =>
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y } });

  it('sends them towards the point and takes them off their job', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const [hx, hy] = homePoint(s, who);
    const [tx, ty] = openSpot(s, hx, hy, 4);
    expect(goTo(s, who, tx, ty)).toBeNull();
    expect(who.job).toBe('idle');
    const [yx, yy] = doorstep(s, who);
    expect(who.task).toMatchObject({ type: 'go', x: tx, y: ty, fromX: yx, fromY: yy, walked: 0, previousJob: 'farmer' });
  });

  it('lets children walk too', () => {
    const { s } = setup();
    const child = s.villagers.find((v) => v.age < 10)!;
    const [hx, hy] = homePoint(s, child);
    expect(goTo(s, child, ...openSpot(s, hx, hy, 3))).toBeNull();
  });

  it('refuses points off the map or in the lake', () => {
    const { s, who } = setup();
    expect(goTo(s, who, -5, -5)).toBe("They can't walk there");
    const pond = s.map.regions.find((r) => r.kind === 'pond');
    if (pond) {
      const [px, py] = pond.points.reduce(([ax, ay], [x, y]) => [ax + x / pond.points.length, ay + y / pond.points.length], [0, 0]);
      expect(goTo(s, who, px, py)).toBe("They can't walk there");
    }
  });

  it('walks there over the days and then stays put until told otherwise', () => {
    const { s, who } = setup();
    const [hx, hy] = homePoint(s, who);
    const [fx, fy] = openSpot(s, hx, hy, 10);
    goTo(s, who, fx, fy);
    days(s, 1);
    expect(who.task).toMatchObject({ type: 'go', walked: 1 });
    days(s, 5);
    expect(who.task?.type).toBe('go');
  });

  it('goes home at night when re-ordered to the spot they already stand on', () => {
    const { s, who } = setup();
    const [hx, hy] = yardOf(s, who);
    const [tx, ty] = openSpot(s, hx, hy, 4);
    goTo(s, who, tx, ty);
    days(s, 1);
    const order = (dayFraction: number) =>
      applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: tx, y: ty, dayFraction } });
    expect(order(0.3)).toBeNull();
    const t = who.task as Extract<Villager['task'], { type: 'go' }>;
    expect(t.walked).toBeGreaterThanOrEqual(1);
    const [nx, ny] = currentSpot(s, who, 0.9);
    expect(Math.hypot(nx - hx, ny - hy)).toBeLessThan(1e-6);
  });

  it('can be cancelled, putting them back on their old job', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const [hx, hy] = homePoint(s, who);
    goTo(s, who, hx + 3, hy);
    expect(applyCommand(s, { type: 'cancelOrder', villagerId: who.id })).toBeNull();
    expect(who.task).toBeUndefined();
    expect(who.job).toBe('farmer');
  });

  it('survives a save and load', () => {
    const { s, who } = setup();
    const [hx, hy] = homePoint(s, who);
    goTo(s, who, hx + 3, hy);
    const back = deserialize(serialize(s));
    expect(back.villagers.find((v) => v.id === who.id)!.task).toEqual(who.task);
  });
});

describe('walk order fixes', () => {
  const goTo = (s: GameState, who: Villager, x: number, y: number, dayFraction?: number) =>
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y, dayFraction } });

  it('moved mid-day while working, sets out from where they are drawn, not from the house', () => {
    const { s, who } = setup();
    const [hx, hy] = homePoint(s, who);
    const [fx, fy] = openSpot(s, hx, hy, 6);
    const [tx, ty] = openSpot(s, hx, hy, 9);
    expect(orderVillager(s, who.id, { type: 'point', x: tx, y: ty, dayFraction: 0.3 }, [fx, fy])).toBeNull();
    const t = who.task as Extract<Villager['task'], { type: 'go' }>;
    expect([t.fromX, t.fromY]).toEqual([fx, fy]);
  });

  it('re-ordered while walking, sets out from where the walk has them', () => {
    const { s, who } = setup();
    const [hx, hy] = homePoint(s, who);
    const [ax, ay] = openSpot(s, hx, hy, 10);
    goTo(s, who, ax, ay);
    const [bx, by] = openSpot(s, hx, hy, 5);
    const expected = currentSpot(s, who, 0.1);
    goTo(s, who, bx, by, 0.1);
    const t = who.task as Extract<Villager['task'], { type: 'go' }>;
    expect([t.fromX, t.fromY]).toEqual(expected);
  });

  it('re-ordered mid-day, sets out from where they are shown, not where they were at dawn', () => {
    const { s, who } = setup();
    s.map.paths = []; // timed over grass
    const [hx, hy] = doorstep(s, who);
    const d = 10;
    const [ax, ay] = openSpot(s, hx, hy, d);
    goTo(s, who, ax, ay);
    expect(goTo(s, who, ...openSpot(s, hx, hy, 5), 0.002)).toBeNull();
    const t = who.task as Extract<Villager['task'], { type: 'go' }>;
    const way = findPath(s, [hx, hy], [ax, ay])!; // the way may bend round a neighbour's house
    const [x, y] = pointAlong(way, (0.002 * balance.orders.walkUnitsPerDay) / pathLength(way));
    expect(t.fromX).toBeCloseTo(x, 6);
    expect(t.fromY).toBeCloseTo(y, 6);
  });

  it('walks at half speed in winter', () => {
    const { s, who } = setup();
    s.day = balance.daysPerSeason * 3;
    const [hx, hy] = homePoint(s, who);
    expect(goTo(s, who, ...openSpot(s, hx, hy, 10))).toBeNull();
    const t = who.task as Extract<Villager['task'], { type: 'go' }>;
    const winter = walkPerDay(s, t);
    s.day = balance.daysPerSeason;
    expect(winter).toBeCloseTo(walkPerDay(s, t) * balance.orders.winterSpeed, 6);
  });

  it('refuses points inside a building', () => {
    const { s, who } = setup();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(goTo(s, who, house.x, house.y)).toBe("They can't walk there");
  });
});

/** A walkable spot `d` units from (x, y), trying directions round the circle. */
function openSpot(s: GameState, x: number, y: number, d: number): [number, number] {
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const p: [number, number] = [x + Math.cos(a) * d, y + Math.sin(a) * d];
    if (walkable(s, p[0], p[1])) return p;
  }
  throw new Error('no open spot');
}

describe('someone sent to a spot, day by day', () => {
  const goTo = (s: GameState, who: Villager, x: number, y: number) =>
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y } });

  it('stands at the spot by day and walks home for the night once there', () => {
    const { s, who } = setup();
    const home = yardOf(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    goTo(s, who, ...spot);
    days(s, 1);
    expect(currentSpot(s, who, 0)).toEqual(home);
    expect(currentSpot(s, who, WORK_DAY.leaveWork - 0.01)).toEqual(spot);
    expect(currentSpot(s, who, 0.99)).toEqual(home);
  });

  it('takes as long each morning as the first walk would, scaled by distance', () => {
    const { s, who } = setup();
    s.map.paths = []; // timed over grass
    const home = yardOf(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    goTo(s, who, ...spot);
    days(s, 1);
    const w = 6 / balance.orders.walkUnitsPerDay;
    const at = currentSpot(s, who, w / 2);
    expect(Math.hypot(at[0] - home[0], at[1] - home[1])).toBeCloseTo(3, 3);
    expect(currentSpot(s, who, w + 0.001)).toEqual(spot);
    // Leaves at the usual time and needs the same walk to get home.
    const back = currentSpot(s, who, WORK_DAY.leaveWork + w / 2);
    expect(Math.hypot(back[0] - spot[0], back[1] - spot[1])).toBeCloseTo(3, 3);
    expect(currentSpot(s, who, WORK_DAY.leaveWork + w + 0.001)).toEqual(home);
  });

  it('turns someone still walking out at dusk round and sends them home', () => {
    const { s, who } = setup();
    const home = yardOf(s, who);
    // On the far side of home from where their stroll has them, so the way there is a real walk.
    const near = villagerPosition(s, who, WORK_DAY.leaveWork - 1 / balance.orders.walkUnitsPerDay);
    const away = Math.atan2(home[1] - near[1], home[0] - near[0]);
    const spot = openSpot(s, home[0] + Math.cos(away) * 3, home[1] + Math.sin(away) * 3, 1);
    // Ordered one unit's walk before dusk, so the walk out is not over when the villagers start home.
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: spot[0], y: spot[1], dayFraction: WORK_DAY.leaveWork - 1 / balance.orders.walkUnitsPerDay } })).toBeNull();
    const dist = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const atDusk = currentSpot(s, who, WORK_DAY.leaveWork);
    expect(dist(atDusk, spot)).toBeGreaterThan(0.5); // never reached the spot
    expect(dist(currentSpot(s, who, WORK_DAY.leaveWork + 0.05), home)).toBeLessThan(dist(atDusk, home));
    expect(currentSpot(s, who, balance.nightStartsAt + 0.01)).toEqual(home);
  });

  it('stays at the spot overnight when it is too far to go home from, and wakes there', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const far = balance.orders.campDistance + 2;
    const spot = openSpot(s, home[0], home[1], far);
    const t = { type: 'go' as const, x: spot[0], y: spot[1], fromX: home[0], fromY: home[1], walked: 1, previousJob: 'idle' as const };
    who.task = t;
    expect(walkerSpot(s, t, home, 0.99)).toEqual(spot);
    expect(walkerSpot(s, t, spot, 0)).toEqual(spot); // the morning after, from the camp
    // Also from the yard: the choice to camp doesn't depend on which home point is used.
    const yard: [number, number] = [home[0] + 0.8, home[1]];
    expect(walkerSpot(s, t, yard, 0.99, home)).toEqual(spot);
  });

  it('camps on arrival the first day, with no jump the next morning', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const far = balance.orders.campDistance + 2;
    const spot = openSpot(s, home[0], home[1], far);
    const t = { type: 'go' as const, x: spot[0], y: spot[1], fromX: home[0], fromY: home[1], walked: 0.5, previousJob: 'idle' as const };
    who.task = t;
    expect(walkerSpot(s, t, home, 0.99)).toEqual(spot);
    // Arrived: the next day starts at the spot, not at home.
    days(s, 1);
    expect(currentSpot(s, who, 0)).toEqual(spot);
    expect(currentSpot(s, who, 0.99)).toEqual(spot);
  });

  it('is home by the end of the day after a late first-day arrival', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    const from = openSpot(s, home[0], home[1], 7.9);
    const t = { type: 'go' as const, x: spot[0], y: spot[1], fromX: from[0], fromY: from[1], walked: -0.7, previousJob: 'idle' as const };
    who.task = t;
    const end = walkerSpot(s, t, home, 0.9999);
    expect(Math.hypot(end[0] - home[0], end[1] - home[1])).toBeLessThan(0.1);
  });

  it('is home by the end of the day even when they arrive late, without jumping at midnight', () => {
    const { s, who } = setup();
    const home = yardOf(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    // A walk that started at home and arrives at 0.95 of the day, pinned so balance changes can't move it.
    const task = { type: 'go' as const, x: spot[0], y: spot[1], fromX: home[0], fromY: home[1], walked: 0, previousJob: 'idle' as const };
    task.walked = 1 - 0.95 * walkPerDay(s, task);
    who.task = task;
    who.job = 'idle';
    const end = currentSpot(s, who, 0.9999);
    expect(Math.hypot(end[0] - home[0], end[1] - home[1])).toBeLessThan(0.05);
    // Nothing teleports between the last instant of the day and the start of the next.
    const night = villagerPosition(s, who, 0.9999, true);
    days(s, 1);
    const dawn = villagerPosition(s, who, 0, true);
    expect(Math.hypot(night[0] - dawn[0], night[1] - dawn[1])).toBeLessThan(0.5); // out through the door they went in by
  });

  it('skips the winter spinning evenings', () => {
    const { s, who } = setup();
    who.job = 'idle';
    expect(attendsFono(who)).toBe(true);
    const home = homePoint(s, who);
    goTo(s, who, ...openSpot(s, home[0], home[1], 4));
    expect(attendsFono(who)).toBe(false);
  });
});

describe('orders start from the doorstep, not the middle of the house', () => {
  it('a walk ordered at dawn sets out from the doorstep', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const yard = doorstep(s, who);
    expect(yard).not.toEqual(home);
    const spot = openSpot(s, home[0], home[1], 6);
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: spot[0], y: spot[1] } });
    expect(who.task).toMatchObject({ type: 'go', fromX: yard[0], fromY: yard[1] });
  });

  it('work ordered while on a walk from home leads from the doorstep', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const yard = doorstep(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: spot[0], y: spot[1] } });
    const tree = addNode(s, who, 'tree', 3, 30);
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id } });
    const t = who.task as Extract<Villager['task'], { type: 'gather' }>;
    expect(t.from).toEqual({ x: yard[0], y: yard[1] });
  });
});

describe('a moved villager given work', () => {
  it('remembers where they were standing, so they walk to the work from there', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: spot[0], y: spot[1] } });
    days(s, 1);
    const tree = addNode(s, who, 'tree', 3, 30);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id, dayFraction: 0.2 } })).toBeNull();
    expect(who.task).toMatchObject({ type: 'gather', from: { x: spot[0], y: spot[1] } });
  });

  it('starts from home as before when they were not on a walk', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 30);
    order(s, who, tree.id);
    expect(who.task && 'lead' in who.task).toBe(false);
  });
});

describe('orders start from the drawn spot', () => {
  function setup() {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    const tree = s.nodes.find((n) => n.kind === 'tree' && !isStump(n))!;
    return { s, v, tree };
  }
  const order = (s: GameState, v: Villager, id: number) => applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id, dayFraction: 0.3 } });

  it('keeps the given start as where the walk out starts', () => {
    const { s, v, tree } = setup();
    expect(orderVillager(s, v.id, { type: 'node', id: tree.id, dayFraction: 0.3 }, [10, 12])).toBeNull();
    expect(v.task && 'from' in v.task ? v.task.from : undefined).toMatchObject({ x: 10, y: 12 });
  });

  it('starts from the walk already under way', () => {
    const { s, v, tree } = setup();
    v.task = { type: 'go', x: 20, y: 20, fromX: 20, fromY: 20, walked: 1, previousJob: 'idle' };
    expect(order(s, v, tree.id)).toBeNull();
    expect(v.task && 'from' in v.task ? v.task.from : undefined).toMatchObject({ x: 20, y: 20 });
  });
});

describe('walking pace', () => {
  it('gets a 10 unit move order done within a few real seconds at normal speed', () => {
    const { s, who } = setup();
    const home = doorstep(s, who);
    const spot = openSpot(s, home[0], home[1], 6);
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x: spot[0], y: spot[1] } });
    const fiveSeconds = 5 / DAYLIGHT_SECONDS_PER_DAY;
    expect(currentSpot(s, who, fiveSeconds)).toEqual(spot);
  });

  it('covers 2.25 to 3 units a real second: brisk, but a walk', () => {
    const { s } = setup();
    expect(walkUnitsPerSecond(s, 0)).toBeGreaterThan(2.25);
    expect(walkUnitsPerSecond(s, 0)).toBeLessThan(3);
  });

  it('leaves even a winter walk home from the edge of the camping distance time before midnight', () => {
    const days = balance.orders.campDistance / (balance.orders.walkUnitsPerDay * balance.orders.winterSpeed);
    expect(WORK_DAY.leaveWork + days).toBeLessThan(0.95);
  });
});

describe('carrying capacity and gather pace', () => {
  it('holds 10 of anything but stone before heading home, and half that of stone', () => {
    for (const kind of ['tree', 'bush'] as const) expect(balance.orders.gather[kind].carry).toBe(10);
    for (const kind of ['stone', 'outcrop'] as const) expect(balance.orders.gather[kind].carry).toBe(5);
  });

  it('takes the seconds per unit that the balance says, less for skill', () => {
    const { s, who } = setup();
    const { work } = tripSeconds(s, who, 'tree', 0, 0, 10);
    expect(work).toBeCloseTo(10 * (balance.orders.gather.tree.secondsPerUnit / (1 + (who.skills.woodcutter ?? 0))), 6);
  });
});

describe('bought tools speed hand-given orders too (#583)', () => {
  const level = 2;
  const faster = 1 + level * balance.purchases.tools.bonus;

  it('a gathering order goes faster', () => {
    const { s, who } = setup();
    const plain = tripSeconds(s, who, 'tree', 0, 0, 10).work;
    s.purchases = { seed: 0, tools: level };
    expect(tripSeconds(s, who, 'tree', 0, 0, 10).work).toBeCloseTo(plain / faster);
  });

  it('a building order goes faster', () => {
    const built = (tools: number) => {
      const { s, who } = setup();
      s.purchases = { seed: 0, tools };
      const b = { id: 9001, kind: 'storehouse' as const, x: 1.5, y: 1.5, rot: 0, w: 1, h: 1, progress: 0, required: 10000, done: false };
      s.buildings.push(b);
      applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'building', id: b.id } });
      days(s, 2);
      return b.progress;
    };
    expect(built(level)).toBeGreaterThan(built(0) * 1.01);
  });
});

describe('review fixes for carrying', () => {
  it('forecasts no more than the stores have room for', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 4000);
    order(s, who, tree.id);
    s.resources.wood = 450;
    expect(dailyGathering(s).wood ?? 0).toBeLessThanOrEqual(50 + 1e-9);
    expect(dailyDelta(s).wood).toBeLessThanOrEqual(50 + 1e-9);
  });

  it('still practises the skill on the day the stores fill', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 3, 4000);
    const before = who.skills.woodcutter ?? 0;
    order(s, who, tree.id);
    s.resources.wood = 480; // fills mid-day
    advanceDay(s);
    expect(who.task).toBeUndefined();
    expect(who.skills.woodcutter ?? 0).toBeGreaterThan(before);
  });
});

describe('saves from before gathering was played live', () => {
  it('turns an old trip-based gather order into one that sets out from the door at dawn, keeping what is carried', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 4, 30);
    order(s, who, tree.id);
    const old = JSON.parse(serialize(s));
    const task = old.state.villagers.find((v: Villager) => v.id === who.id).task;
    delete task.leg;
    delete task.legT;
    task.trip = 0.6;
    old.state.villagers.find((v: Villager) => v.id === who.id).carrying = { resource: 'wood', amount: 3 };
    delete old.state.dayClock;
    old.version = 10;
    const back = deserialize(JSON.stringify(old));
    const t = back.villagers.find((v) => v.id === who.id)!.task;
    expect(t).toMatchObject({ type: 'gather', leg: 'out', legT: 0 });
    expect(t && 'trip' in t).toBe(false);
    expect(back.dayClock).toBe(0);
    expect(back.villagers.find((v) => v.id === who.id)!.carrying).toEqual({ resource: 'wood', amount: 3 });
  });

  it('keeps a live order and what is carried through a save and load', () => {
    const { s, who } = setup();
    const tree = addNode(s, who, 'tree', 4, 30);
    order(s, who, tree.id);
    who.carrying = { resource: 'wood', amount: 6 };
    const back = deserialize(serialize(s));
    expect(back.villagers.find((v) => v.id === who.id)!.carrying).toEqual({ resource: 'wood', amount: 6 });
    expect(back.villagers.find((v) => v.id === who.id)!.task).toMatchObject({ type: 'gather', nodeId: tree.id });
  });
});

describe('a walk under way when something is put across it', () => {
  type Go = Extract<NonNullable<Villager['task']>, { type: 'go' }>;
  const line = (t: Go): [number, number][] => t.path ?? [[t.fromX, t.fromY], [t.x, t.y]];
  const off = (line_: [number, number][], p: [number, number]) =>
    Math.min(...line_.slice(1).map((b, i) => {
      const on = closestOnSegment(p, line_[i], b);
      return Math.hypot(on[0] - p[0], on[1] - p[1]);
    }));

  /** A plot that can be marked beside the first path, with a walk from one side of it to the other. */
  function walkAcrossAPlot() {
    const { s, who } = setup();
    s.resources.wood = 100;
    unlockAll(s);
    const samples = pathSamples(s.map.paths[0]);
    for (const [px, py] of samples) {
      for (const dy of [-0.8, 0.8, -1.2, 1.2]) {
        const plan = planPlot(s, px, py + dy);
        if ('problem' in plan) continue;
        const { box } = plan;
        const [c, sn] = [Math.cos(box.rot), Math.sin(box.rot)];
        const end = (k: number): [number, number] => [box.x + c * k * (box.w / 2 + 1.5), box.y + sn * k * (box.w / 2 + 1.5)];
        const [from, to] = [end(-1), end(1)];
        if (!walkable(s, ...from) || !walkable(s, ...to)) continue;
        expect(orderVillager(s, who.id, { type: 'point', x: to[0], y: to[1] }, from)).toBeNull();
        if (off(line(who.task as Go), [box.x, box.y]) > 0.3) continue;
        return { s, who, click: [px, py + dy] as const, box };
      }
    }
    throw new Error('no plot to walk across');
  }

  it('goes round a plot marked on the way', () => {
    const { s, who, click, box } = walkAcrossAPlot();
    expect(applyCommand(s, { type: 'markPlot', x: click[0], y: click[1] })).toBeNull();
    const t = who.task as Go;
    for (let f = 0; f <= 1; f += 0.02) expect(pointInObb(walkerSpot(s, { ...t, walked: f }, [t.x, t.y], 0), box)).toBe(false);
  });

  it('stops at a plot marked over the spot they were sent to', () => {
    const { s, who, click, box } = walkAcrossAPlot();
    expect(orderVillager(s, who.id, { type: 'point', x: box.x, y: box.y }, [(who.task as Go).fromX, (who.task as Go).fromY])).toBeNull();
    expect(applyCommand(s, { type: 'markPlot', x: click[0], y: click[1] })).toBeNull();
    expect(who.task).toBeUndefined();
    expect(s.log.at(-1)!.text).toContain('made way for the new plot');
  });

  it('goes round a sapling planted on the way', () => {
    const { s, who } = setup();
    s.resources.wood = 100;
    unlockAll(s);
    // A spot where a sapling can go, with a straight walk over it from one side to the other.
    let planted: [number, number] | undefined;
    for (let y = 4; y < s.map.height - 4 && !planted; y++)
      for (let x = 4; x < s.map.width - 4 && !planted; x++)
        if (!plantProblem(s, x, y) && !findPath(s, [x - 3, y], [x + 3, y])?.slice(2).length && walkable(s, x - 3, y) && walkable(s, x + 3, y)) planted = [x, y];
    const [px, py] = planted!;
    expect(orderVillager(s, who.id, { type: 'point', x: px + 3, y: py }, [px - 3, py])).toBeNull();
    expect(off(line(who.task as Go), planted!)).toBeLessThan(0.01);
    expect(applyCommand(s, { type: 'plantTree', x: px, y: py })).toBeNull();
    expect(off(line(who.task as Go), planted!)).toBeGreaterThan(balance.orders.collision.radius.tree);
  });
});

describe('someone waiting by a finished building, asked where they are', () => {
  const waiting = () => {
    const { s, who } = setup();
    const [hx, hy] = homePoint(s, who);
    const [x, y] = openSpot(s, hx, hy, 8);
    who.stay = { x, y };
    s.dayClock = 0.5;
    return { s, who, stay: [x, y] as [number, number] };
  };

  it('is where they wait', () => {
    const { s, who, stay } = waiting();
    expect(currentSpot(s, who, 0.5)).toEqual(stay);
  });

  it('is where an order with no starting point sets out from', () => {
    const { s, who, stay } = waiting();
    const tree = addNode(s, who, 'tree', 3, 30);
    expect(orderVillager(s, who.id, { type: 'node', id: tree.id, dayFraction: 0.5 })).toBeNull();
    const t = who.task as Extract<NonNullable<Villager['task']>, { type: 'gather' }>;
    expect([t.from!.x, t.from!.y]).toEqual(stay);
  });

  it('is on the way back to the waiting spot after a cancelled order', () => {
    const { s, who, stay } = waiting();
    who.lead = { x: stay[0] + 2, y: stay[1], day: s.day, at: 0 };
    expect(currentSpot(s, who, 0.6)).toEqual(stay);
  });
});

describe('the walk back from a lead in the evening, with a waiting spot', () => {
  it('is timed by the way to where it is headed', () => {
    const { s, who } = setup();
    const [hx, hy] = yardOf(s, who);
    who.stay = { x: hx + 8, y: hy };
    who.lead = { x: hx + 8, y: hy, day: s.day, at: WORK_DAY.leaveWork };
    // Standing on the waiting spot, but bound for home now that work is over.
    expect(leadActive(s, who, WORK_DAY.leaveWork + 0.001)).toBe(true);
  });
});
