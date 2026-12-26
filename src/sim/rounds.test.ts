import balance from './balance.json';
import { applyCommand } from './commands';
import { dailyProduction } from './jobs';
import { storageCap } from './building';
import { WORK_DAY, doorPoint, stepWork } from './orders';
import { villagerPosition } from './positions';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState, type Villager } from './state';
import { GameStore, msAtDayFraction } from './store';
import type { Building } from './map';
import type { GameNode } from './nodes';
import { activityOf } from '../view/activity';

/** A village in summer with one worker on `job`, and only the workplace and trees the test lays out. */
function setup(job: 'woodcutter' | 'farmer') {
  const s = createFullVillage(1);
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  s.resources.wood = 100;
  s.resources.food = 100;
  const who = s.villagers.find((v) => v.age >= 20 && v.age < 60)!;
  const kind = job === 'woodcutter' ? 'woodcutterHut' : 'field';
  s.buildings = s.buildings.filter((b) => b.kind !== kind);
  const home = s.buildings.find((b) => b.kind === 'house')!;
  const work: Building = { id: 990, kind, x: home.x + 5, y: home.y + 5, w: 1, h: 1, rot: 0, done: true, progress: 1, required: 1 };
  s.buildings.push(work);
  const tree: GameNode = { id: 991, kind: 'tree', x: work.x + 3, y: work.y, amount: 33 };
  const spare: GameNode = { id: 992, kind: 'tree', x: work.x + 4, y: work.y, amount: 33 };
  s.nodes = job === 'woodcutter' ? [tree, spare] : [];
  who.job = job;
  return { s, who, work, tree };
}

/** The quota for the day, as the end of day would pay it to a worker who did nothing. */
const quota = (s: GameState, r: 'wood' | 'food') => dailyProduction(s)[r]!;

/** Runs the watched day up to a day fraction in small frames, calling `look` after each. */
function watch(s: GameState, to: number, look: () => void = () => {}): GameStore {
  const store = new GameStore(s);
  store.speed = 'normal';
  const end = msAtDayFraction(to);
  for (let ms = 0; ms < end; ms += 1000) {
    store.elapse(Math.min(1000, end - ms));
    look();
  }
  return store;
}

const dist = (a: [number, number], b: { x: number; y: number }) => Math.hypot(a[0] - b.x, a[1] - b.y);

describe('a woodcutter at work', () => {
  it('gets more wood off spruce than off oak in a watched day', () => {
    const day = (treeLine: number) => {
      const { s } = setup('woodcutter');
      s.map.treeLine = treeLine;
      const standing = () => s.nodes.reduce((sum, n) => sum + n.amount, 0);
      const before = standing();
      const usual = quota(s, 'wood');
      watch(s, 0.9);
      return { got: before - standing(), usual };
    };
    const [oak, spruce] = [day(1000), day(-1000)];
    expect(oak.got).toBeCloseTo(oak.usual);
    expect(spruce.got).toBeCloseTo(spruce.usual);
    expect(spruce.got / oak.got).toBeCloseTo(balance.nodes.tree.spruce.chopSpeed);
  });

  it('walks to a tree near the hut and chops it while the day runs', () => {
    const { s, who, tree } = setup('woodcutter');
    let chopping = 0;
    watch(s, 0.5, () => {
      if (who.round?.leg !== 'work') return;
      const f = s.dayClock;
      expect(dist(villagerPosition(s, who, f), tree)).toBeLessThan(1);
      if (activityOf(s, who, f) === 'chop') chopping++;
    });
    expect(chopping).toBeGreaterThan(0);
    expect(tree.amount).toBeLessThan(33);
  });

  it('carries the wood to the hut, where it joins the stores before the day ends', () => {
    const { s, who, work } = setup('woodcutter');
    const [dx, dy] = doorPoint(work);
    let delivered = 0;
    let stored = s.resources.wood;
    watch(s, WORK_DAY.leaveWork - 0.01, () => {
      if (s.resources.wood <= stored) return;
      delivered += s.resources.wood - stored;
      stored = s.resources.wood;
      expect(dist(villagerPosition(s, who, s.dayClock), { x: dx, y: dy })).toBeLessThan(1.5);
    });
    expect(delivered).toBeGreaterThanOrEqual(10);
  });

  it('brings in no more over the whole day than before', () => {
    const { s } = setup('woodcutter');
    const expected = quota(s, 'wood');
    const treesBefore = s.nodes.reduce((t, n) => t + n.amount, 0);
    const store = watch(s, 0.99);
    store.elapse(msAtDayFraction(1) - msAtDayFraction(0.99) + 1);
    expect(s.day).toBe(balance.daysPerSeason + 1);
    const cut = treesBefore - s.nodes.reduce((t, n) => t + Math.min(n.amount, 33), 0);
    // Regrowth overnight may give a little back, so the trees can only look less cut than they were.
    expect(cut).toBeLessThanOrEqual(expected + 1);
    expect(cut).toBeGreaterThan(expected - 3);
  });

  it('does not count hut wood as gathered by hand', () => {
    const { s } = setup('woodcutter');
    const before = s.gathered.wood ?? 0;
    watch(s, 0.99);
    expect(s.gathered.wood ?? 0).toBe(before);
  });

  it('walks away from the tree, not jumps, when given another job mid-day', () => {
    const { s, who } = setup('woodcutter');
    watch(s, 0.5);
    const at: [number, number] = villagerPosition(s, who, s.dayClock);
    expect(applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'idle', dayFraction: s.dayClock })).toBeNull();
    const after = villagerPosition(s, who, s.dayClock);
    expect(Math.hypot(after[0] - at[0], after[1] - at[1])).toBeLessThan(0.01);
    expect(who.round).toBeUndefined();
  });

  it('does not get a second day of wood by being taken off the job and put back', () => {
    const { s, who } = setup('woodcutter');
    const full = quota(s, 'wood');
    const store = watch(s, WORK_DAY.leaveWork - 0.001);
    const got = s.resources.wood - 100 + (who.carrying?.amount ?? 0);
    applyCommand(store.state, { type: 'setJob', villagerId: who.id, job: 'idle', dayFraction: 0.8 });
    applyCommand(store.state, { type: 'setJob', villagerId: who.id, job: 'woodcutter', dayFraction: 0.8 });
    expect(got + quota(s, 'wood')).toBeGreaterThanOrEqual(full);
    expect(dailyProduction(s, true).wood ?? 0).toBeLessThanOrEqual(full - got + 1);
  });

  it('rests, rather than swinging at nothing, when the stores are full', () => {
    const { s, who, tree } = setup('woodcutter');
    s.resources.wood = storageCap(s);
    watch(s, 0.5);
    expect(activityOf(s, who, s.dayClock)).toBe('rest');
    expect(tree.amount).toBe(33);
  });

  it('keeps a load of something else that the full stores could not take', () => {
    const { s, who } = setup('woodcutter');
    s.resources.stone = storageCap(s);
    who.carrying = { resource: 'stone', amount: 7 };
    watch(s, 0.5);
    expect(who.carrying).toEqual({ resource: 'stone', amount: 7 });
  });

  it('keeps the hut wood in hand when sent to chop by hand, without counting it as gathered', () => {
    const { s, who, tree } = setup('woodcutter');
    watch(s, 0.99, () => {});
    s.dayClock = 0.5;
    who.carrying = { resource: 'wood', amount: 6, hut: 6 };
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id, dayFraction: 0.5 } })).toBeNull();
    expect(s.resources.wood).toBe(wood);
    const before = s.gathered.wood ?? 0;
    stepWork(s, WORK_DAY.leaveWork);
    expect(s.gathered.wood! - before).toBeCloseTo(s.resources.wood - wood - 6);
  });

  it('keeps the round of a save made mid-day', () => {
    const { s, who } = setup('woodcutter');
    watch(s, 0.5);
    const loaded = deserialize(serialize(s));
    expect(loaded.villagers.find((v: Villager) => v.id === who.id)!.round).toEqual(who.round);
  });

  it('drops the round of a save without the time of day, which starts at dawn', () => {
    const { s, who } = setup('woodcutter');
    watch(s, 0.5);
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 10, state: s }));
    const again = loaded.villagers.find((v: Villager) => v.id === who.id)!;
    expect(again.round).toBeUndefined();
  });
});

describe('the working day of a woodcutter', () => {
  it('starts chopping as soon as they get there, not at a set hour later', () => {
    const { s, who } = setup('woodcutter');
    watch(s, WORK_DAY.atWork * 0.9);
    expect(who.round).toBeDefined();
    expect(who.round!.leg).not.toBe('done');
    expect(who.round!.t > 0 || who.round!.leg === 'work').toBe(true);
  });

  it('goes on chopping into the afternoon, however small the last load is', () => {
    const { s, who } = setup('woodcutter');
    who.skills.woodcutter = 0.3; // more than one full load for the day, less than two
    expect(quota(s, 'wood') % balance.orders.rounds.woodcutter.load).toBeGreaterThan(0);
    let last = 0;
    watch(s, WORK_DAY.leaveWork - 0.001, () => {
      if (who.round?.leg === 'work') last = s.dayClock;
    });
    expect(last).toBeGreaterThan(WORK_DAY.leaveWork * 0.9);
  });

  it('still walks out from home first when yesterday left them a walk to finish', () => {
    const { s, who, work } = setup('woodcutter');
    who.lead = { x: work.x, y: work.y, day: s.day - 1, at: 0.7 };
    watch(s, 0.002);
    expect(who.round).toBeUndefined();
  });

  it('takes the axe up again when the full stores get room', () => {
    const { s, who, tree } = setup('woodcutter');
    s.resources.wood = storageCap(s);
    const store = watch(s, 0.3);
    expect(tree.amount).toBe(33);
    s.resources.wood = 0;
    store.elapse(msAtDayFraction(0.6) - msAtDayFraction(0.3));
    expect(tree.amount).toBeLessThan(33);
    expect(who.round?.leg).not.toBe('done');
  });
});

describe('a woodcutter left holding a load', () => {
  it('puts it away and carries on once the stores have room', () => {
    const { s, who, tree } = setup('woodcutter');
    const store = watch(s, 0.2);
    s.resources.wood = storageCap(s);
    store.elapse(msAtDayFraction(0.45) - msAtDayFraction(0.2));
    expect(who.carrying?.resource).toBe('wood');
    s.resources.wood = 0;
    const before = tree.amount;
    store.elapse(msAtDayFraction(0.7) - msAtDayFraction(0.45));
    expect(tree.amount).toBeLessThan(before);
  });
});

describe('a farmer at work', () => {
  it('has finished the round at dusk, even when the day is played to its end in one go', () => {
    const { s, who } = setup('farmer');
    const store = watch(s, 0.3);
    store.setDayFraction(0.9);
    expect(who.round?.dusk).toBeDefined();
  });

  it('brings food in during the day, not only when it ends', () => {
    const { s } = setup('farmer');
    const before = s.resources.food;
    watch(s, 0.5);
    expect(s.resources.food).toBeGreaterThan(before);
  });

  it('brings in the same over the whole day as before', () => {
    const { s, who } = setup('farmer');
    const expected = quota(s, 'food');
    const before = s.resources.food;
    watch(s, WORK_DAY.leaveWork - 0.001);
    const soFar = s.resources.food - before + (who.carrying?.amount ?? 0);
    expect(soFar + (dailyProduction(s, true).food ?? 0)).toBeCloseTo(expected);
  });

  it('hoes in the field between loads', () => {
    const { s, who, work } = setup('farmer');
    let hoeing = 0;
    watch(s, 0.6, () => {
      if (who.round?.leg !== 'work') return;
      expect(dist(villagerPosition(s, who, s.dayClock), work)).toBeLessThan(1.5);
      if (activityOf(s, who, s.dayClock) === 'hoe') hoeing++;
    });
    expect(hoeing).toBeGreaterThan(0);
  });

  it('has no round in winter, so they stay in their yard rather than inside the house', () => {
    const { s, who } = setup('farmer');
    s.day = balance.daysPerSeason * 3;
    watch(s, 0.5);
    expect(who.round).toBeUndefined();
  });
});
