import balance from './balance.json';
import { applyCommand } from './commands';
import { bedOf, currentSpot, endTask, homePoint, walkable, yardOf, yardPoint } from './orders';
import { villagerPosition } from './positions';
import { deserialize } from './save';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay } from './tick';
import { pointInObb } from './geom';
import { poseFor } from './testing/testPose';
import { unlockAll } from './unlocks';
import { isStump } from './nodes';
import { buildingObb, jobCapacity } from './building';
import { inSolid } from './solid';

type Go = Extract<NonNullable<Villager['task']>, { type: 'go' }>;

/** A summer village with no jobs, and one grown-up to order about. */
function setup() {
  const s = createFullVillage(1);
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  const who = s.villagers.find((v) => v.age >= 20)!;
  return { s, who };
}

/** A walkable spot `d` units from (x, y), trying directions round the circle. */
function openSpot(s: GameState, x: number, y: number, d: number): [number, number] {
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const p: [number, number] = [x + Math.cos(a) * d, y + Math.sin(a) * d];
    if (walkable(s, p[0], p[1])) return p;
  }
  throw new Error('no open spot');
}

const goTo = (s: GameState, who: Villager, x: number, y: number, dayFraction?: number) =>
  applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'point', x, y, dayFraction } });

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('orders start where the sim draws the villager (#162, #171, #174, #196)', () => {
  it('a villager at work mid-day walks to a point from their workplace', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const drawn = villagerPosition(s, who, 0.3, true);
    expect(dist(drawn, yardOf(s, who))).toBeGreaterThan(0.5); // out in the fields, not at home
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 8);
    expect(goTo(s, who, tx, ty, 0.3)).toBeNull();
    const t = who.task as Go;
    expect([t.fromX, t.fromY]).toEqual(drawn);
  });

  it('a villager at work mid-day walks to a tree from their workplace', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const drawn = villagerPosition(s, who, 0.3, true);
    const tree = s.nodes.find((n) => n.kind === 'tree' && !isStump(n) && n.amount > 0)!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id, dayFraction: 0.3 } })).toBeNull();
    expect(who.task).toMatchObject({ type: 'gather', from: { x: drawn[0], y: drawn[1] } });
  });

  it('re-ordered while walking back from a cancelled order, starts where they are drawn, not on the line home', () => {
    const { s, who } = setup();
    who.job = 'farmer';
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 12);
    goTo(s, who, tx, ty);
    advanceDay(s);
    applyCommand(s, { type: 'cancelOrder', villagerId: who.id, dayFraction: 0.1 });
    expect(who.job).toBe('farmer');
    const drawn = villagerPosition(s, who, 0.102, true);
    const [ux, uy] = openSpot(s, ...yardOf(s, who), 5);
    expect(goTo(s, who, ux, uy, 0.102)).toBeNull();
    const t = who.task as Go;
    expect(dist([t.fromX, t.fromY], drawn)).toBeLessThan(1e-9);
  });
});

describe('a building placed over a move target (#167)', () => {
  it('ends the order, so nobody stands inside the new walls', () => {
    const { s, who } = setup();
    unlockAll(s);
    s.resources.wood = s.resources.stone = s.resources.clay = s.resources.reed = 1000;
    const pose = poseFor(s, 'woodcutterHut', { near: yardOf(s, who) });
    expect(walkable(s, pose.x, pose.y)).toBe(true);
    expect(goTo(s, who, pose.x, pose.y)).toBeNull();
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'woodcutterHut', x: pose.x, y: pose.y, rot: pose.rot })).toBeNull();
    expect(who.task).toBeUndefined();
  });

  it('leaves orders to spots outside the new building alone', () => {
    const { s, who } = setup();
    unlockAll(s);
    s.resources.wood = s.resources.stone = s.resources.clay = s.resources.reed = 1000;
    const pose = poseFor(s, 'woodcutterHut', { near: yardOf(s, who) });
    const away = openSpot(s, pose.x, pose.y, 8);
    goTo(s, who, ...away);
    applyCommand(s, { type: 'placeBuilding', kind: 'woodcutterHut', x: pose.x, y: pose.y, rot: pose.rot });
    const hut = s.buildings[s.buildings.length - 1];
    expect(pointInObb(away, buildingObb(hut))).toBe(false);
    expect(who.task).toMatchObject({ type: 'go' });
  });
});

describe('leads (#168, #169)', () => {
  it('a save without the time of day drops leads, since it starts again at dawn', () => {
    const { s, who } = setup();
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 10);
    goTo(s, who, tx, ty);
    endTask(s, who, 0.6);
    expect(who.lead).toBeDefined();
    const other = s.villagers.find((v) => v !== who && v.age >= 20)!;
    const site = s.buildings[0];
    other.task = { type: 'build', buildingId: site.id, previousJob: 'idle', lead: { x: 1, y: 1, day: s.day, at: 0.6 } };
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 10, state: s }));
    expect(loaded.villagers.find((v) => v.id === who.id)!.lead).toBeUndefined();
    const t = loaded.villagers.find((v) => v.id === other.id)!.task;
    expect(t && t.type === 'build' ? t.lead : 'none').toBeUndefined();
  });

  it('a lead from more than a day ago is cleared at dawn', () => {
    const { s, who } = setup();
    who.lead = { x: 1, y: 1, day: s.day, at: 0.5 };
    const other = s.villagers.find((v) => v !== who && v.age >= 20)!;
    other.task = { type: 'build', buildingId: s.buildings[0].id, previousJob: 'idle', lead: { x: 1, y: 1, day: s.day, at: 0.5 } };
    advanceDay(s);
    expect(who.lead).toBeDefined(); // a walk begun late yesterday may still be under way this morning
    advanceDay(s);
    expect(who.lead).toBeUndefined();
    const t = other.task;
    expect(t && t.type === 'build' ? t.lead : undefined).toBeUndefined();
  });
});

describe('a lead walk keeps a steady pace over a season change (#175)', () => {
  it('does not jump at midnight into winter', () => {
    const { s, who } = setup();
    s.day = balance.daysPerSeason * 3 - 1; // the last day of autumn
    const [hx, hy] = yardOf(s, who);
    who.lead = { x: hx + 60, y: hy, day: s.day, at: 0.78 };
    const before = villagerPosition(s, who, 0.99999, true); // camped where dark found them
    expect(dist(before, [hx, hy])).toBeGreaterThan(balance.orders.campDistance);
    advanceDay(s);
    const after = villagerPosition(s, who, 0, true);
    expect(dist(before, after)).toBeLessThan(0.05);
  });
});

describe('an order onto the spot they stand on (#181)', () => {
  it('keeps them there instead of sending them home first', () => {
    const { s, who } = setup();
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 6);
    goTo(s, who, tx, ty);
    advanceDay(s);
    const here = villagerPosition(s, who, 0.3, true);
    expect(dist(here, [tx, ty])).toBeLessThan(1e-9);
    expect(goTo(s, who, tx, ty, 0.3)).toBeNull();
    expect(dist(villagerPosition(s, who, 0.3, true), [tx, ty])).toBeLessThan(1e-9);
    expect(dist(villagerPosition(s, who, 0.5, true), [tx, ty])).toBeLessThan(1e-9);
  });
});

describe('a job chosen for someone on a walk (#182)', () => {
  it('a youth kept in the family trade takes the last free place in it', () => {
    const { s, who } = setup();
    const fam = s.families.find((f) => f.id === who.familyId)!;
    fam.trade = ['farmer'];
    const cap = jobCapacity(s, 'farmer');
    expect(cap).toBeGreaterThan(0);
    // The farm has exactly one free place.
    for (const v of s.villagers.filter((x) => x !== who && x.age >= 12).slice(0, cap - 1)) v.job = 'farmer';
    expect(s.villagers.filter((v) => v.job === 'farmer').length).toBe(cap - 1);
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 6);
    goTo(s, who, tx, ty);
    (who.task as Go).previousJob = 'farmer';
    s.decisions.push({ id: 999, type: 'comingOfAge', villagerId: who.id, wish: 'miner' });
    expect(applyCommand(s, { type: 'resolveDecision', decisionId: 999, accept: false, dayFraction: 0.3 })).toBeNull();
    expect(who.job).toBe('farmer');
  });
});

describe('endTask without a day fraction (#183)', () => {
  it('records the lead at the sim clock, not at dawn', () => {
    const { s, who } = setup();
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 10);
    goTo(s, who, tx, ty);
    s.dayClock = 0.4;
    endTask(s, who);
    expect(who.lead?.at).toBe(0.4);
  });
});

describe('walking back from a cancelled order in winter (#193)', () => {
  it('is drawn by the sim at the winter pace', () => {
    const { s, who } = setup();
    s.day = balance.daysPerSeason * 3 + 2; // winter
    s.nodes = []; // the way back goes round things, so the test walks over bare ground
    s.plots = [];
    s.map.paths = [];
    const home = yardOf(s, who);
    who.lead = { x: home[0] + 30, y: home[1], day: s.day, at: 0.1 };
    const elapsed = 0.01;
    const walked = elapsed * balance.orders.walkUnitsPerDay * balance.orders.winterSpeed;
    const at = currentSpot(s, who, 0.1 + elapsed);
    expect(at[0]).toBeCloseTo(home[0] + 30 - walked, 6);
  });
});

describe('order day fractions that are not numbers (#194)', () => {
  it('are taken as dawn, so no NaN reaches the save', () => {
    const { s, who } = setup();
    const [tx, ty] = openSpot(s, ...yardOf(s, who), 10);
    expect(goTo(s, who, tx, ty, NaN)).toBeNull();
    const t = who.task as Go;
    expect(Number.isFinite(t.walked)).toBe(true);
    expect(Number.isFinite(t.fromX) && Number.isFinite(t.fromY)).toBe(true);
    applyCommand(s, { type: 'cancelOrder', villagerId: who.id, dayFraction: NaN });
    expect(Number.isFinite(who.lead!.at)).toBe(true);
  });
});

describe('whether a spot is too far to walk home from (#195)', () => {
  it('is measured from the door they would go in by, however they are drawn', () => {
    const { s, who } = setup();
    const door = bedOf(s, who)!;
    const spot = openSpot(s, ...([door[0], door[1]] as [number, number]), balance.orders.campDistance + 0.05);
    const t: Go = { type: 'go', x: spot[0], y: spot[1], fromX: spot[0], fromY: spot[1], walked: 1, previousJob: 'idle' };
    who.task = t;
    for (const at of [currentSpot(s, who, 0.95), villagerPosition(s, who, 0.95, false), villagerPosition(s, who, 0.95, true)]) expect(at).toEqual(spot);
  });
});

describe("a family's house (#197)", () => {
  it('is a finished one, even when an unfinished site comes first', () => {
    const { s, who } = setup();
    const home = homePoint(s, who);
    const yard = yardOf(s, who);
    const real = s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!;
    const site = { ...real, id: 9999, x: real.x + 20, done: false, progress: 0 };
    s.buildings.unshift(site);
    expect(homePoint(s, who)).toEqual(home);
    expect(yardOf(s, who)).toEqual(yard);
  });
});

describe('the yard spot (#185)', () => {
  it('is never inside the family house, even when every scattered try fails', () => {
    const { s, who } = setup();
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!;
    // A lake all round the house leaves no free spot within the scatter radius.
    const r = 6;
    s.map.regions.push({ kind: 'pond', points: [[house.x - r, house.y - r], [house.x + r, house.y - r], [house.x + r, house.y + r], [house.x - r, house.y + r]] } as GameState['map']['regions'][number]);
    expect(pointInObb(yardOf(s, who), buildingObb(house))).toBe(false);
  });

  it('stays out of the clay pit and on the map', () => {
    const { s, who } = setup();
    const before = yardOf(s, who);
    s.map.regions.push({ kind: 'clay', points: [[before[0] - 0.3, before[1] - 0.3], [before[0] + 0.3, before[1] - 0.3], [before[0] + 0.3, before[1] + 0.3], [before[0] - 0.3, before[1] + 0.3]] } as GameState['map']['regions'][number]);
    expect(dist(yardOf(s, who), before)).toBeGreaterThan(0.3);
  });

  it('is not inside a neighbour’s building, even when every scattered try and the wall behind them are', () => {
    const { s, who } = setup();
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!;
    const [x, y] = yardPoint(house);
    const side = 2 * balance.orders.scatterRadius + 1;
    const neighbour = { ...house, id: 99999, kind: 'storehouse' as const, familyId: undefined, x, y, rot: 0, w: side, h: side };
    s.buildings.push(neighbour);
    expect(inSolid(s.buildings, ...yardOf(s, who))).toBe(false);
  });

  it('takes its scatter from balance.json', () => {
    expect(balance.orders.scatterRadius).toBeGreaterThan(0);
    expect(balance.orders.scatterTries).toBeGreaterThan(0);
  });

  it('is near the yard point', () => {
    const { s, who } = setup();
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId === who.familyId)!;
    expect(dist(yardOf(s, who), yardPoint(house))).toBeLessThanOrEqual(balance.orders.scatterRadius + 1e-9);
  });
});
