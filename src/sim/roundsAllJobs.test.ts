import balance from './balance.json';
import { applyCommand } from './commands';
import { dailyProduction, takenToday } from './jobs';
import { WORK_DAY, doorPoint, dropOffPoint } from './orders';
import { villagerPosition } from './positions';
import { createFullVillage, type GameState, type Resource, type RoundJob } from './state';
import { GameStore, msAtDayFraction } from './store';
import type { Building, BuildingKind } from './map';
import type { GameNode, NodeKind } from './nodes';
import { activityOf, type Activity } from '../view/activity';

const CASES: { job: RoundJob; resource: Resource; building?: BuildingKind; node?: NodeKind; does: Activity }[] = [
  { job: 'fisher', resource: 'food', does: 'fish' },
  { job: 'reedCutter', resource: 'reed', building: 'reedBed', does: 'reap' },
  { job: 'clayDigger', resource: 'clay', building: 'clayPit', does: 'hoe' },
  { job: 'miner', resource: 'stone', building: 'quarry', node: 'outcrop', does: 'chop' },
  { job: 'gatherer', resource: 'food', building: 'gatherersHut', node: 'bush', does: 'pick' },
];

/** A village in summer with one worker on the job, its workplace and, for a node job, two nodes beside it. */
function setup({ job, resource, building, node }: (typeof CASES)[number]) {
  const s = createFullVillage(1);
  s.day = balance.daysPerSeason;
  for (const v of s.villagers) v.job = 'idle';
  s.resources[resource] = 10;
  const who = s.villagers.find((v) => v.age >= 20 && v.age < 60)!;
  const home = s.buildings.find((b) => b.kind === 'house')!;
  if (building) {
    s.buildings = s.buildings.filter((b) => b.kind !== building);
    const work: Building = { id: 990, kind: building, x: home.x + 5, y: home.y + 5, w: 1, h: 1, rot: 0, done: true, progress: 1, required: 1 };
    s.buildings.push(work);
  }
  s.nodes = node ? [1, 2].map((i): GameNode => ({ id: 990 + i, kind: node, x: home.x + 7 + i, y: home.y + 5, amount: 40 })) : [];
  who.job = job;
  return { s, who };
}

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

describe.each(CASES)('a $job at work', (c) => {
  it('brings goods into the stores during the day, not only when it ends', () => {
    const { s, who } = setup(c);
    const before = s.resources[c.resource];
    let working = 0;
    watch(s, 0.6, () => {
      if (who.round?.leg === 'work' && activityOf(s, who, s.dayClock) === c.does) working++;
    });
    expect(working).toBeGreaterThan(0);
    expect(s.resources[c.resource]).toBeGreaterThan(before);
  });

  it('carries each load to the barn, a storehouse or a nearer hut that takes it', () => {
    const { s, who } = setup(c);
    let stored = s.resources[c.resource];
    let deliveries = 0;
    watch(s, WORK_DAY.leaveWork - 0.01, () => {
      if (s.resources[c.resource] <= stored) return;
      stored = s.resources[c.resource];
      deliveries++;
      const at = villagerPosition(s, who, s.dayClock);
      const [x, y] = dropOffPoint(s, who, who.round!.at, c.resource);
      expect(Math.hypot(at[0] - x, at[1] - y)).toBeLessThan(1.5);
    });
    expect(deliveries).toBeGreaterThan(1);
  });

  it('brings in the same over the whole day as before', () => {
    const { s, who } = setup(c);
    const expected = dailyProduction(s)[c.resource]!;
    const before = s.resources[c.resource];
    watch(s, WORK_DAY.leaveWork - 0.001);
    const soFar = s.resources[c.resource] - before + (who.carrying?.amount ?? 0);
    expect(soFar + (dailyProduction(s, true)[c.resource] ?? 0)).toBeCloseTo(expected);
  });
});

describe('a storehouse built by the work', () => {
  it('takes the loads in place of the barn', () => {
    const { s, who } = setup(CASES[2]);
    const pit = s.buildings.find((b) => b.id === 990)!;
    const store: Building = { id: 995, kind: 'storehouse', x: pit.x + 3, y: pit.y, w: 2, h: 2, rot: 0, done: true, progress: 1, required: 1 };
    s.buildings.push(store);
    const [x, y] = doorPoint(store);
    const doors: [number, number][] = [];
    watch(s, 0.7, () => {
      if (who.round?.leg === 'back') doors.push(who.round.door!);
    });
    expect(doors.length).toBeGreaterThan(0);
    for (const door of doors) expect(door).toEqual([x, y]);
  });
});

describe('a worker moved to another job and back', () => {
  it('keeps count of what they already brought in', () => {
    const { s, who } = setup(CASES[1]);
    const pit = setup(CASES[2]).s.buildings.find((b) => b.id === 990)!;
    s.buildings.push({ ...pit, id: 996, x: pit.x + 2 });
    const store = watch(s, 0.4);
    const reed = takenToday(s, who);
    expect(reed).toBeGreaterThan(0);
    applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'clayDigger', dayFraction: s.dayClock });
    store.elapse(msAtDayFraction(0.6) - msAtDayFraction(0.4));
    expect(takenToday(s, who)).toBeGreaterThan(0);
    applyCommand(s, { type: 'setJob', villagerId: who.id, job: 'reedCutter', dayFraction: s.dayClock });
    expect(takenToday(s, who)).toBeCloseTo(reed);
  });
});

describe('a worker moved to another job late in the day', () => {
  it('is paid only the rest of the day there', () => {
    const { s, who } = setup(CASES[1]);
    const pit = setup(CASES[2]).s.buildings.find((b) => b.id === 990)!;
    s.buildings.push({ ...pit, id: 996, x: pit.x + 2 });
    const reedDay = dailyProduction(s).reed!;
    watch(s, WORK_DAY.leaveWork - 0.001);
    const spent = takenToday(s, who) / reedDay;
    expect(spent).toBeGreaterThan(0.5);
    who.job = 'clayDigger';
    const fresh = { ...s, villagers: s.villagers.map((v) => (v === who ? { ...v, harvest: undefined } : v)) };
    expect(dailyProduction(s).clay ?? 0).toBeCloseTo(dailyProduction(fresh).clay! * (1 - spent));
  });
});

describe('a miner beside their quarry, far from any other store', () => {
  it('leaves the stone at the quarry', () => {
    const { s, who } = setup(CASES[3]);
    const quarry = s.buildings.find((b) => b.id === 990)!;
    quarry.x += 12;
    s.nodes.forEach((n) => (n.x += 12));
    const [x, y] = doorPoint(quarry);
    const doors: [number, number][] = [];
    watch(s, 0.7, () => {
      if (who.round?.leg === 'back') doors.push(who.round.door!);
    });
    expect(doors.length).toBeGreaterThan(0);
    for (const door of doors) expect(door).toEqual([x, y]);
  });
});
