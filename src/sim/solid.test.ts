import { addBuilding, applyBuilderWork, buildingObb } from './building';
import { pointInObb } from './geom';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { orderVillager, spotBeside, stepWork, walkable, yardOf, yardPoint } from './orders';
import { blockedAt, findPath, hasWayOut, pointAlong } from './pathfinding';
import { carolRoute, villagerPosition, workplaceOf } from './positions';
import { aside, inSolid, solidBox, WALK_OVER } from './solid';
import { buildSpot } from './slots';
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

  it('nobody is put beside a finished building in a walled-off pocket', () => {
    const s = empty();
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 }, { done: true });
    Object.assign(b, { w: 2, h: 2 });
    const v = { ...createFullVillage().villagers[0], id: 0 };
    const [px, py] = spotBeside(s, b, v); // where this villager would stand with nothing round it
    for (const [dx, dy, w, h] of [[-0.4, 0, 0.2, 1], [0.4, 0, 0.2, 1], [0, -0.4, 1, 0.2], [0, 0.4, 1, 0.2]])
      Object.assign(addBuilding(s, 'storehouse', { x: px + dx, y: py + dy, rot: 0 }, { done: true }), { w, h });
    expect(findPath(s, [25, 30], spotBeside(s, b, v))).not.toBeNull();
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

  it('a house is solid as far back as it is drawn, a large one further', () => {
    const s = empty();
    const small = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    expect(pointInObb([30, 30.7], solidBox(small))).toBe(true);
    expect(pointInObb([30, 31.5], solidBox(small))).toBe(false);
    small.house = { ...small.house!, size: 'large' };
    expect(pointInObb([30, 31.9], solidBox(small))).toBe(true);
    expect(blockedAt(s, 30, 31.9)).toBe(true);
    expect(pointInObb([30, 29.4], solidBox(small))).toBe(false); // the front does not move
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
    s.villagers[0].stay = { x: 30, y: 31.5 };
    applyBuilderWork(s, 10);
    expect(b.house?.size).toBe('large');
    expect(s.villagers[0].stay).toBeUndefined();
  });
});
