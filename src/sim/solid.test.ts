import { deserialize, serialize } from './save';
import { hoursOn } from './dayHours';
import balance from './balance.json';
import { addBuilding, applyBuilderWork, buildingObb } from './building';
import { houseDoor } from './doors';
import { houseLayout } from './houseLayout';
import { localToWorld, pointInObb } from './geom';
import { BUILDING_SPECS, type Building, type BuildingKind, type Plot } from './map';
import type { GameNode } from './nodes';
import { orderVillager, spotBeside, stepWork, walkable, yardOf, yardPoint } from './orders';
import { blockedAt, findPath, hasWayOut, pointAlong, routeBetween } from './pathfinding';
import { carolRoute, homeOf, villagerPosition, workplaceOf } from './positions';
import { aside, inSolid, solidBox, WALK_OVER } from './solid';
import { buildSpot, edgeSpot } from './slots';
import { createFullVillage, createInitialState } from './state';

/** Body room a standing villager needs clear of a wall. */
const BODY = 0.15;

const empty = () => {
  const s = createInitialState(1, 'x');
  s.nodes = [];
  s.buildings = [];
  s.plots = [];
  s.map.paths = [];
  s.map.regions = [];
  s.map.streams = [];
  return s;
};

describe('solid buildings', () => {
  const kinds = Object.keys(BUILDING_SPECS) as BuildingKind[];

  it.each(kinds)('builders stand just outside a %s site, never in it or on it', (kind) => {
    const s = empty();
    for (const rot of [0, 0.7]) {
      s.buildings = [];
      const b = addBuilding(s, kind, { x: 30, y: 30, rot });
      for (let id = 1; id <= 40; id++) {
        const [x, y] = buildSpot(s, b, id);
        expect(inSolid(s.buildings, x, y, BODY)).toBe(false);
        // and right at its edge (the green and the clay pit have no walls for `inSolid` to report)
        if (!WALK_OVER.includes(kind)) expect(inSolid(s.buildings, x, y, 0.4)).toBe(true);
      }
    }
  });

  it('a crew spreads round the site rather than standing in one spot', () => {
    const s = empty();
    const b = addBuilding(s, 'bakery', { x: 30, y: 30, rot: 0 });
    const spots = new Set([1, 2, 3, 4, 5, 6].map((id) => buildSpot(s, b, id).map((n) => n.toFixed(2)).join()));
    expect(spots.size).toBeGreaterThanOrEqual(5);
  });

  it('does not stand a builder inside a neighbouring building', () => {
    const s = empty();
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 });
    addBuilding(s, 'storehouse', { x: 31.1, y: 30, rot: 0 }, { done: true });
    for (let id = 1; id <= 40; id++) expect(inSolid(s.buildings, ...buildSpot(s, b, id), BODY)).toBe(false);
  });

  /** A 2 by 2 site with a pocket along its east wall, shut at both ends by gaps too narrow to walk through. */
  const pocketed = () => {
    const s = empty();
    const site = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 });
    Object.assign(site, { w: 2, h: 2 });
    for (const y of [28.8, 31.2]) Object.assign(addBuilding(s, 'storehouse', { x: 31.3, y, rot: 0 }, { done: true }), { w: 0.4, h: 0.4 });
    return { s, site };
  };
  const reachable = (s: ReturnType<typeof empty>, site: ReturnType<typeof pocketed>['site']) => {
    for (let id = 1; id <= 40; id++) expect(findPath(s, [25, 30], buildSpot(s, site, id))).not.toBeNull();
  };

  it('no builder is given a spot in a pocket walled off by neighbours', () => {
    const { s, site } = pocketed();
    Object.assign(addBuilding(s, 'storehouse', { x: 32, y: 30, rot: 0 }, { done: true }), { w: 1, h: 2.8 });
    reachable(s, site);
  });

  it('nor in one shut off by water', () => {
    const { s, site } = pocketed();
    s.map.regions = [{ kind: 'pond', points: [[31.45, 28], [34, 28], [34, 32], [31.45, 32]] }] as typeof s.map.regions;
    reachable(s, site);
  });

  it('a pocket that is opened up is stood in again', () => {
    const { s, site } = pocketed();
    const wall = addBuilding(s, 'storehouse', { x: 32, y: 30, rot: 0 }, { done: true });
    Object.assign(wall, { w: 1, h: 2.8 });
    const spots = () => Array.from({ length: 40 }, (_, id) => buildSpot(s, site, id));
    const inPocket = ([x, y]: [number, number]) => x > 31 && x < 31.5 && Math.abs(y - 30) < 1;
    expect(spots().some(inPocket)).toBe(false);
    s.buildings = s.buildings.filter((b) => b !== wall);
    expect(spots().some(inPocket)).toBe(true);
  });

  /** Small walls shutting in the spot at (px, py). */
  const fence = (s: ReturnType<typeof empty>, px: number, py: number) => {
    for (const [dx, dy, w, h] of [[-0.4, 0, 0.2, 1], [0.4, 0, 0.2, 1], [0, -0.4, 1, 0.2], [0, 0.4, 1, 0.2]])
      Object.assign(addBuilding(s, 'storehouse', { x: px + dx, y: py + dy, rot: 0 }, { done: true }), { w, h });
  };

  it('nobody is put beside a finished building in a walled-off pocket', () => {
    const s = empty();
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true });
    Object.assign(b, { w: 2, h: 2 });
    const v = { ...createFullVillage().villagers[0], id: 0 };
    const [px, py] = spotBeside(s, b, v); // where this villager would stand with nothing round it
    fence(s, px, py);
    expect(findPath(s, [25, 30], spotBeside(s, b, v))).not.toBeNull();
  });

  it('nor in the yard, when it is shut in and every other spot is taken', () => {
    const s = empty();
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true });
    const v = { ...createFullVillage().villagers[0], id: 0 };
    // A tree on each spot `spotBeside` tries.
    for (let ring = 0; ring < 6; ring++)
      for (let k = 0; k < 8; k++) {
        const r = Math.hypot(b.w, b.h) / 2 + 0.8 + ring * 0.7;
        s.nodes.push({ id: 1000 + s.nodes.length, kind: 'tree', x: 30 + Math.cos((k * Math.PI) / 4) * r, y: 30 + Math.sin((k * Math.PI) / 4) * r } as GameNode);
      }
    fence(s, ...yardPoint(b));
    expect(findPath(s, [15, 30], yardPoint(b))).toBeNull();
    expect(findPath(s, [15, 30], spotBeside(s, b, v))).not.toBeNull();
  });

  /** A villager at the evening's end of the walk, with the spot they were to stand on walled off. */
  const eveningOut = (kind: 'spinningHouse' | 'green') => {
    const s = createFullVillage();
    s.nodes = [];
    s.map.paths = [];
    s.day = 3 * balance.daysPerSeason + 5;
    s.fono.warm = true;
    if (kind === 'green') s.festival.history = [{ id: 'harvest', day: s.day, held: true, score: 1 }];
    const v = s.villagers.find((x) => x.age >= 17 && x.spouseId !== undefined)!;
    v.job = 'idle';
    const [hx, hy] = homeOf(s, v);
    s.buildings = s.buildings.filter((o) => o.kind !== kind);
    const b = addBuilding(s, kind, { x: hx + 8, y: hy, rot: 0 }, { done: true });
    const spot = () => villagerPosition(s, v, hoursOn(s.day).partAt - 0.002, true);
    const open = spot();
    expect(Math.hypot(open[0] - b.x, open[1] - b.y)).toBeLessThan(2); // they are at it
    fence(s, ...open);
    return { s, open, spot };
  };

  it.each(['spinningHouse', 'green'] as const)('nobody spends the evening in a walled-off pocket by the %s', (kind) => {
    const { s, open, spot } = eveningOut(kind);
    const at = spot();
    expect(Math.hypot(at[0] - open[0], at[1] - open[1])).toBeGreaterThan(0.3);
    expect(findPath(s, homeOf(s, s.villagers[0]), at)).not.toBeNull();
  });

  it('a clear way out is seen without looking at every corner round about', () => {
    const s = empty();
    for (let i = 0; i < 100; i++) s.plots.push({ id: 1000 + i, x: 24 + (i % 10) * 0.4, y: 28 + Math.floor(i / 10) * 0.4, rot: 0, w: 0.2, h: 0.2 } as Plot);
    const { width } = s.map;
    let reads = 0;
    Object.defineProperty(s.map, 'width', { get: () => (reads++, width) });
    expect(hasWayOut(s, [30, 30])).toBe(true);
    expect(reads).toBeLessThan(100); // 400 plot corners are never gone through
  });

  it('the obstacles are summed up once for all the spots tried round a building', () => {
    const s = empty();
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true });
    const [px, py] = edgeSpot(s, b, 0);
    fence(s, px, py); // so more than one spot is asked about
    let reads = 0;
    const world = { map: s.map, buildings: s.buildings, plots: s.plots, get nodes() { return reads++, s.nodes; } };
    const spot = edgeSpot(world, b, 0);
    expect(spot).not.toEqual([px, py]);
    reads = 0;
    expect(edgeSpot(world, b, 0)).toEqual(spot); // every answer is remembered now
    expect(reads).toBeLessThanOrEqual(2);
  });

  it('a long narrow passage is a way out', () => {
    const s = empty();
    const rot = Math.PI / 32; // between two of the directions looked in
    const at = (along: number, across: number) => ({ x: 30 + along * Math.cos(rot) - across * Math.sin(rot), y: 30 + along * Math.sin(rot) + across * Math.cos(rot), rot });
    for (const side of [-0.75, 0.75]) Object.assign(addBuilding(s, 'storehouse', at(9, side), { done: true }), { w: 20, h: 0.5 });
    Object.assign(addBuilding(s, 'storehouse', at(-1, 0), { done: true }), { w: 0.5, h: 2 });
    expect(findPath(s, [30, 30], [50, 40])).not.toBeNull();
    expect(hasWayOut(s, [30, 30])).toBe(true);
  });

  describe('reaching the village (#777)', () => {
    /** A village hall, and well away from it a strip 24 long walled in all round, longer than the way out looked for. */
    const sealed = () => {
      const s = empty();
      const wall = (x: number, y: number, w: number, h: number) => Object.assign(addBuilding(s, 'storehouse', { x, y, rot: 0 }, { done: true }), { w, h });
      addBuilding(s, 'villageHall', { x: 15, y: 15, rot: 0 }, { done: true });
      const north = wall(40, 39.25, 24, 0.5);
      wall(40, 40.75, 24, 0.5);
      wall(28.25, 40, 0.5, 2);
      const east = wall(51.75, 40, 0.5, 2);
      return { s, north, east, inside: [40, 40] as [number, number], outside: [40, 35] as [number, number] };
    };

    it('a long sealed strip is shut in, the ground outside it is not', () => {
      const { s, inside, outside } = sealed();
      expect(hasWayOut(s, outside)).toBe(true);
      expect(hasWayOut(s, inside)).toBe(false);
      expect(hasWayOut(s, [45, 40])).toBe(false);
    });

    it('standing right against a wall does not let anyone through it', () => {
      const { s } = sealed();
      expect(hasWayOut(s, [40, 39.55])).toBe(false);
      expect(hasWayOut(s, [40, 38.95])).toBe(true);
    });

    it('opens when a wall comes down, and shuts again when it goes back up', () => {
      const { s, east, inside } = sealed();
      expect(hasWayOut(s, inside)).toBe(false);
      s.buildings = s.buildings.filter((b) => b !== east);
      expect(hasWayOut(s, inside)).toBe(true);
      s.buildings = [...s.buildings, { ...east, id: 5000 }];
      expect(hasWayOut(s, inside)).toBe(false);
    });

    it('asks again when the hall is reached by another door', () => {
      const s = empty();
      const wall = (x: number, y: number, w: number, h: number) => Object.assign(addBuilding(s, 'storehouse', { x, y, rot: 0 }, { done: true }), { w, h });
      const hall = addBuilding(s, 'villageHall', { x: 30, y: 30, rot: 0 }, { done: true });
      // A yard closed round the hall's back door: the hall is part of its wall, the front door is outside.
      wall(24, 30, 12 - hall.w + 0.2, 0.5);
      wall(36, 30, 12 - hall.w + 0.2, 0.5);
      wall(18.25, 37.5, 0.5, 15.5);
      wall(41.75, 37.5, 0.5, 15.5);
      wall(30, 45, 24, 0.5);
      wall(21, 30, 6, 0.5);
      wall(39, 30, 6, 0.5);
      expect(hasWayOut(s, [30, 40])).toBe(false);
      wall(30, 30 - hall.h / 2 - 0.25, 0.6, 0.4); // something put down on the front door
      expect(hasWayOut(s, [30, 40])).toBe(true);
    });

    it('asks only for a way out where there is no village to reach', () => {
      const { s, inside } = sealed();
      s.buildings = s.buildings.filter((b) => b.kind !== 'villageHall');
      expect(hasWayOut(s, inside)).toBe(true);
    });
  });

  it('a house is solid as far back as it is drawn, a large one further', () => {
    const s = empty();
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    const back = (size: 'small' | 'large') => {
      b.house = { ...b.house!, size };
      const { centre, front, length } = houseLayout(b);
      expect(blockedAt(s, 30 + centre, 30 + front + length - 0.05)).toBe(true);
      expect(pointInObb([30 + centre, 30 + front + length + 0.05], solidBox(b))).toBe(false);
      return front + length;
    };
    expect(back('large')).toBeGreaterThan(back('small') + 0.4);
  });

  it.each(['small', 'large'] as const)('a %s house’s porch is solid, and its door can still be reached', (size) => {
    const s = empty();
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    b.house = { ...b.house!, size, porch: false };
    const plain = solidBox(b);
    b.house = { ...b.house, porch: true };
    expect(solidBox(b).w).toBeGreaterThan(plain.w + 0.1);
    expect(inSolid(s.buildings, ...yardPoint(b))).toBe(false);
    expect(hasWayOut(s, houseDoor(b).step!)).toBe(true);
  });

  it('nobody is left standing where a house’s new porch goes up', () => {
    const s = empty();
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    b.house = { ...b.house!, porch: false };
    b.upgrade = { id: 'porch', progress: 0, required: 1 };
    s.villagers = createFullVillage().villagers.slice(0, 1);
    s.villagers[0].stay = onPorch(b);
    applyBuilderWork(s, 10);
    expect(b.house?.porch).toBe(true);
    expect(s.villagers[0].stay).toBeUndefined();
  });

  it('the spot by a house door is outside its walls', () => {
    const s = empty();
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
    expect(inSolid(s.buildings, ...yardPoint(b), BODY)).toBe(false);
  });

  it('nobody waits at home inside some other building', () => {
    const s = createFullVillage();
    const v = s.villagers[0];
    const [x, y] = yardOf(s, v);
    addBuilding(s, 'storehouse', { x, y, rot: 0 }, { done: true });
    expect(inSolid(s.buildings, ...yardOf(s, v))).toBe(false);
  });

  it('workers stand beside a building with walls, not inside it', () => {
    const s = createFullVillage();
    for (const v of s.villagers.filter((v) => v.job === 'woodcutter')) {
      expect(inSolid(s.buildings, ...workplaceOf(s, v), BODY)).toBe(false);
    }
  });

  it('carol singers go to doors, not into the middle of houses', () => {
    const s = createFullVillage();
    for (const p of carolRoute(s)) expect(inSolid(s.buildings, ...p)).toBe(false);
  });

  it('a walk ending right against a wall still goes round the building', () => {
    const s = empty();
    addBuilding(s, 'bakery', { x: 30, y: 30, rot: 0 }, { done: true });
    const to: [number, number] = [31.05, 30]; // 0.05 off the east wall, within a walker's clearance
    expect(walkable(s, ...to)).toBe(true);
    const path = findPath(s, [27, 30], to)!;
    for (let i = 0; i <= 200; i++) expect(inSolid(s.buildings, ...pointAlong(path, i / 200), -0.01)).toBe(false); // grazing a corner is fine
  });

  it('a builder sent to a site never passes through it on the way or while working', () => {
    const s = createFullVillage();
    const who = s.villagers.find((v) => v.age >= 20)!;
    const house = s.buildings.find((b) => b.kind === 'house')!;
    const site = addBuilding(s, 'storehouse', { x: house.x + 6, y: house.y, rot: 0 });
    expect(orderVillager(s, who.id, { type: 'building', id: site.id })).toBeNull();
    for (let f = 0.02; f < 0.5 && !site.done; f += 0.02) {
      stepWork(s, f);
      expect(pointInObb(villagerPosition(s, who, f, true), buildingObb(site))).toBe(false);
    }
  });

  it('a sideways nudge in the drawing never puts someone in a wall', () => {
    const s = empty();
    addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true }); // walls from 29.5 to 30.5
    expect(inSolid(s.buildings, ...aside(s.buildings, [30.72, 30], [-0.15, 0]), 0.14)).toBe(false);
    expect(aside(s.buildings, [32, 30], [-0.15, 0])[0]).toBeCloseTo(31.85); // in the open it is the whole nudge
  });

  it('the nudge shrinks smoothly near a wall, so a walker passing it does not pop sideways', () => {
    const s = empty();
    addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true });
    let last: number | undefined;
    for (let x = 31.2; x > 30.6; x -= 0.01) {
      const nudge = aside(s.buildings, [x, 30], [-0.15, 0])[0] - x;
      if (last !== undefined) expect(Math.abs(nudge - last)).toBeLessThan(0.02);
      last = nudge;
    }
  });

  it('nobody is left standing inside a house that is made larger', () => {
    const s = empty();
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    b.upgrade = { id: 'largerHouse', progress: 0, required: 1 };
    s.villagers = createFullVillage().villagers.slice(0, 1);
    const { centre, front, length } = houseLayout({ ...b, house: { ...b.house!, size: 'large' } });
    s.villagers[0].stay = { x: 30 + centre, y: 30 + front + length - 0.1 };
    applyBuilderWork(s, 10);
    expect(b.house?.size).toBe('large');
    expect(s.villagers[0].stay).toBeUndefined();
  });
});

/** On the ground a house's porch takes, just clear of the walkers' distance from the wall behind it. */
function onPorch(b: Building): { x: number; y: number } {
  const l = houseLayout({ ...b, house: { ...b.house!, porch: true } });
  const [x, y] = localToWorld(b, l.centre + l.side * (l.width / 2 + l.porch - 0.03), l.front + l.length / 2);
  return { x, y };
}

describe('a saved village with a set-back house', () => {
  it('loads, and its people still reach the door', () => {
    const s = createFullVillage();
    const b = s.buildings.find((x) => x.kind === 'house')!;
    b.house = { ...b.house!, roof: 'thatch', porch: true };
    const loaded = deserialize(serialize(s));
    const house = loaded.buildings.find((x) => x.id === b.id)!;
    expect(hasWayOut(loaded, houseDoor(house).step!)).toBe(true);
  });
});

it('loading moves whoever an older save left waiting where a house now stands back', () => {
  const s = createFullVillage();
  const b = s.buildings.find((x) => x.kind === 'house')!;
  b.house = { ...b.house!, porch: true };
  s.villagers[0].stay = onPorch(b);
  expect(deserialize(serialize(s)).villagers[0].stay).toBeUndefined();
});

it('a walk remembered from before a porch was added goes round where the house now stands back', () => {
  const s = createInitialState(1, 'x');
  s.nodes = [];
  s.buildings = [];
  s.plots = [];
  s.map.paths = [];
  s.map.regions = [];
  s.map.streams = [];
  const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
  b.house = { ...b.house!, porch: false };
  const { x } = onPorch(b);
  const [from, to]: [number, number][] = [[x, 28], [x, 33]];
  // Straight past the yard wall, as close as anyone walks.
  expect(routeBetween(s, from, to).length).toBe(2);
  b.house = { ...b.house, porch: true };
  const way = routeBetween(s, from, to);
  for (let i = 0; i <= 100; i++) expect(pointInObb(pointAlong(way, i / 100), solidBox(b))).toBe(false);
});
