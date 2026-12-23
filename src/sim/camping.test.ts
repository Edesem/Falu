import balance from './balance.json';
import { bedtimeOf, isIndoors } from './bedtime';
import { addBuilding } from './building';
import { FESTIVALS, setFestivalCalendar } from './festival';
import { bedOf, endTask, homeDoor, stepWork, walkable, WORK_DAY } from './orders';
import { arriveAtPlaces } from './places';
import { campTonight, villagerPosition } from './positions';
import { deserialize, serialize } from './save';
import { createInitialState, type GameState, type Villager } from './state';
import { GameStore } from './store';
import { addHouseOnNewPlot, bareWorld } from './testing/testPose';
import { advanceDay } from './tick';

type Pt = [number, number];
const DUSK = WORK_DAY.leaveWork;
const FAR = balance.orders.campDistance;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
afterEach(() => setFestivalCalendar(FESTIVALS));

/** Open meadow with one family's house at one end, in summer, and a grown-up of theirs to order about. */
function stage() {
  const s = bareWorld();
  s.map.regions = [];
  s.map.paths = [{ id: 1, points: [[4, 14], [30, 14]], width: 0.7 }] as GameState['map']['paths'];
  s.day = balance.daysPerSeason + 1;
  for (const v of s.villagers) v.job = 'idle';
  const who = s.villagers.find((v) => v.age >= 20 && v.age < 50)!;
  const house = addHouseOnNewPlot(s, [8, 14.6], { familyId: who.familyId });
  return { s, who, home: [house.x, house.y] as Pt };
}

/** An open spot about `d` from the house. */
function spotAway(s: GameState, [x, y]: Pt, d: number): Pt {
  for (let k = 0; k < 90; k++) {
    const a = (k / 90) * Math.PI * 2;
    const p: Pt = [x + Math.cos(a) * d, y + Math.sin(a) * d];
    if (walkable(s, ...p)) return p;
  }
  throw new Error('no open spot');
}

const go = (who: Villager, from: Pt, to: Pt, walked: number) => {
  who.task = { type: 'go', x: to[0], y: to[1], fromX: from[0], fromY: from[1], walked, previousJob: 'idle' };
  return who.task;
};

function addTree(s: GameState, [x, y]: Pt) {
  const n = { id: 9000, kind: 'tree' as const, x, y, amount: 400, max: 400 };
  s.nodes.push(n as GameState['nodes'][number]);
  return n;
}

describe('camping when dark falls far from home', () => {
  it('camps where they stand when home is over 100 m away, and goes home from nearer', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, FAR + 2);
    go(who, home, far, 1);
    expect(campTonight(s, who)).toEqual(far);
    expect(villagerPosition(s, who, 0.99, true)).toEqual(far);
    expect(isIndoors(s, who, 0.99)).toBe(false);

    go(who, home, spotAway(s, home, FAR - 3), 1);
    expect(campTonight(s, who)).toBeUndefined();
    expect([...villagerPosition(s, who, 1, true)]).toEqual([...bedOf(s, who)!]);
  });

  it('does not camp by day', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, FAR + 2);
    go(who, home, far, 1);
    expect(dist(villagerPosition(s, who, 0, true), home)).toBeLessThan(2);
  });

  it('camps a gatherer by the tree, who starts work from the camp in the morning', () => {
    const { s, who, home } = stage();
    const tree = addTree(s, spotAway(s, home, FAR + 6));
    who.task = { type: 'gather', nodeId: tree.id, kind: 'tree', x: tree.x, y: tree.y, leg: 'work', legT: 0, previousJob: 'idle' };
    s.dayClock = DUSK - 0.002;
    stepWork(s, 0.9);
    const camp = campTonight(s, who)!;
    expect(dist(camp, [tree.x, tree.y])).toBeLessThan(1);
    advanceDay(s);
    expect(dist(villagerPosition(s, who, 0, true), camp)).toBeLessThan(1e-6);
    expect(dist(villagerPosition(s, who, WORK_DAY.atWork, true), camp)).toBeLessThan(1e-6);
  });

  it('camps someone whose job is far off, and has them wake there', () => {
    const { s, who, home } = stage();
    const at = spotAway(s, home, FAR + 5);
    addBuilding(s, 'quarry', { x: at[0], y: at[1], rot: 0 }, { done: true });
    who.job = 'miner';
    const camp = campTonight(s, who)!;
    expect(dist(camp, at)).toBeLessThan(3);
    advanceDay(s);
    expect(who.camp).toEqual({ x: camp[0], y: camp[1] });
    expect(dist(villagerPosition(s, who, 0, true), camp)).toBeLessThan(1e-6);
  });

  it('stops a long walk at dusk and takes it up from the camp', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, 60);
    // Half the way is behind them when dark falls.
    const perDay = balance.orders.walkUnitsPerDay / dist(home, far);
    const task = go(who, home, far, 0.5 - DUSK * perDay);
    const camp = villagerPosition(s, who, DUSK, true);
    expect(dist(camp, home)).toBeCloseTo(30, 0);
    expect(villagerPosition(s, who, 0.99, true)).toEqual(camp);
    advanceDay(s);
    expect(task.walked).toBeCloseTo(0.5, 6);
    expect(dist(villagerPosition(s, who, 0, true), camp)).toBeLessThan(1e-6);
    expect(dist(villagerPosition(s, who, 0.5, true), far)).toBeLessThan(1e-6);
  });

  it('sets out again from the door for a far spot when dark turned them back near home', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, 40);
    const perDay = balance.orders.walkUnitsPerDay / dist(home, far);
    const task = go(who, home, far, 0.2 - DUSK * perDay);
    task.placeId = 77;
    expect(campTonight(s, who)).toBeUndefined();
    expect(arriveAtPlaces(s, 0.99)).toBe(false);
    advanceDay(s);
    expect(who.task).toBe(task); // has not reached the place in their sleep
    expect(dist(villagerPosition(s, who, 0, true), home)).toBeLessThan(2);
  });

  it('goes home once their work is near again', () => {
    const { s, who, home } = stage();
    go(who, home, spotAway(s, home, FAR + 2), 1);
    advanceDay(s);
    expect(who.camp).toBeDefined();
    endTask(s, who, 0.1);
    advanceDay(s);
    expect(who.camp).toBeUndefined();
    expect(villagerPosition(s, who, 0, true)).toEqual(bedOf(s, who)!.step);
  });

  it('walks a woken idler home at walking pace instead of racing', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, 60);
    who.camp = { x: far[0], y: far[1] };
    const step = 0.01;
    for (let f = 0; f < DUSK; f += step) {
      const d = dist(villagerPosition(s, who, f, true), villagerPosition(s, who, Math.min(DUSK - 1e-6, f + step), true));
      expect(d).toBeLessThan(balance.orders.walkUnitsPerDay * step * 1.01);
    }
  });

  it('does not keep the village waiting for bedtime', () => {
    const { s, who, home } = stage();
    go(who, home, spotAway(s, home, 60), 1);
    expect(bedtimeOf(s)).toBeLessThan(0.9);
  });

  it('survives a save', () => {
    const { s, who, home } = stage();
    const tree = addTree(s, spotAway(s, home, FAR + 6));
    who.task = { type: 'gather', nodeId: tree.id, kind: 'tree', x: tree.x, y: tree.y, leg: 'work', legT: 0, previousJob: 'idle' };
    advanceDay(s);
    const at = villagerPosition(s, who, 0, true);
    const back = deserialize(serialize(s));
    const same = back.villagers.find((v) => v.id === who.id)!;
    expect(same.camp).toEqual(who.camp);
    expect(dist(villagerPosition(back, same, 0, true), at)).toBeLessThan(1e-6);
  });

  it('goes to the festival rather than camp', () => {
    const { s, who, home } = stage();
    const at = spotAway(s, home, FAR + 5);
    addBuilding(s, 'quarry', { x: at[0], y: at[1], rot: 0 }, { done: true });
    who.job = 'miner';
    expect(campTonight(s, who)).toBeDefined();
    addBuilding(s, 'green', { x: home[0] + 5, y: home[1] + 6, rot: 0 }, { done: true });
    s.festival.history = [{ id: 'harvest', day: s.day, held: true, score: 1 }];
    expect(campTonight(s, who)).toBeUndefined();
  });

  it('keeps to where everyone slept when jobs change after dark', () => {
    const { s, who, home } = stage();
    const at = spotAway(s, home, FAR + 5);
    addBuilding(s, 'quarry', { x: at[0], y: at[1], rot: 0 }, { done: true });
    s.villagers = [who];
    who.job = 'miner';
    const g = new GameStore(s);
    g.setDayFraction(0.9);
    const camp = campTonight(s, who)!;
    expect(camp).toBeDefined();
    expect(g.dispatch({ type: 'changeJobCount', job: 'miner', delta: -1 })).toBeNull();
    expect(who.job).toBe('idle');
    expect(villagerPosition(s, who, 0.95, true)).toEqual(camp);
    g.skipDays(1);
    expect(who.camp).toEqual({ x: camp[0], y: camp[1] });
    // The other way round: an idler in bed is not whisked off to the quarry.
    g.skipDays(1);
    expect(who.camp).toBeUndefined();
    g.setDayFraction(0.9);
    expect(g.dispatch({ type: 'changeJobCount', job: 'miner', delta: 1 })).toBeNull();
    expect(who.job).toBe('miner');
    expect(isIndoors(s, who, 0.999)).toBe(true);
    g.skipDays(1);
    expect(who.camp).toBeUndefined();
  });

  it('keeps the evening\'s tents in a save, wherever a camper\'s orders stand by then', () => {
    const { s, who, home } = stage();
    const far = spotAway(s, home, FAR + 2);
    go(who, home, far, 1);
    const g = new GameStore(s);
    g.setDayFraction(0.9);
    const back = deserialize(serialize(s));
    const same = back.villagers.find((v) => v.id === who.id)!;
    endTask(back, same, 0.1);
    expect(campTonight(back, same)).toEqual(far);
    advanceDay(back);
    expect(same.camp).toEqual({ x: far[0], y: far[1] });
  });

  it('a builder paving a far path camps by it, and sets out from the tent in the morning', () => {
    const { s, who, home } = stage();
    who.job = 'builder';
    s.map.paths = [2, 3].map((id) => ({ id, points: [[30, 14 + id], [70, 14 + id]], width: 0.7, built: 0 })) as GameState['map']['paths'];
    advanceDay(s);
    expect(who.camp).toBeDefined();
    const camp: Pt = [who.camp!.x, who.camp!.y];
    expect(dist(camp, home)).toBeGreaterThan(FAR);
    stepWork(s, 0.001);
    expect(who.paving).toBeDefined();
    expect(dist(villagerPosition(s, who, s.dayClock, true), camp)).toBeLessThan(1);
  });

  it('a new village camps nobody', () => {
    const s = createInitialState(1);
    for (const v of s.villagers) expect(campTonight(s, v)).toBeUndefined();
    expect(homeDoor(s, s.villagers[0])).toBeDefined();
  });
});
