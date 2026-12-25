import { builderSite } from '../sim/houseUpgrades';
import { solidBox } from '../sim/solid';
import { obbPointDistance } from '../sim/geom';
import { villagerPosition, workplaceOf } from '../sim/positions';
import { createFullVillage, type Villager } from '../sim/state';
import { sheepPose } from './sheep';
import { addBuilding } from '../sim/building';
import { GREEN, onGreen } from '../sim/greenLayout';
import { festivalFocus, workFocus as focusFrom } from './workFocus';

const NOON = 0.4;

const village = () => createFullVillage();
const workFocus = (s: ReturnType<typeof village>, v: Villager, f: number) => focusFrom(s, v, f, villagerPosition(s, v, f, true));
const villager = (s: ReturnType<typeof village>, over: Partial<Villager>): Villager => Object.assign(s.villagers[0], { task: undefined, round: undefined, ...over });
const gather = (kind: 'tree' | 'stone' | 'sheep', nodeId: number, x: number, y: number): Villager['task'] => ({ type: 'gather', nodeId, kind, x, y, leg: 'work', legT: 0, previousJob: 'idle' });

describe('workFocus', () => {
  it('is the tree or stone a gatherer is working', () => {
    const s = village();
    const v = villager(s, { job: 'idle', task: gather('tree', 1, 12, 34) });
    expect(workFocus(s, v, NOON)).toEqual([12, 34]);
  });

  it('is where a sheep is drawn, which may not yet be where it is going', () => {
    const s = village();
    s.nodes.push({ id: 9999, kind: 'sheep', x: 10, y: 10, amount: 1, fromX: 12, fromY: 10 });
    const v = villager(s, { job: 'idle', task: gather('sheep', 9999, 10, 10) });
    const pose = sheepPose(s.nodes.at(-1)!, 0.05);
    expect(workFocus(s, v, 0.05)).toEqual([pose.x, pose.y]);
  });

  it('is the wall of the site a builder is at', () => {
    const s = village();
    const site = s.buildings.find((b) => b.kind === 'house')!;
    site.done = false;
    const v = villager(s, { job: 'builder' });
    expect(builderSite(s)).toBe(site);
    const [x, y] = villagerPosition(s, v, NOON);
    const focus = workFocus(s, v, NOON)!;
    expect(obbPointDistance(solidBox(site), focus)).toBeCloseTo(0);
    expect(Math.hypot(focus[0] - x, focus[1] - y)).toBeLessThan(2);
    v.job = 'idle';
    v.task = { type: 'build', buildingId: site.id, previousJob: 'idle' };
    expect(obbPointDistance(solidBox(site), workFocus(s, v, NOON)!)).toBeCloseTo(0);
  });

  it('is the tree of a woodcutter on their round', () => {
    const s = village();
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    const v = villager(s, { job: 'woodcutter' });
    v.round = { job: 'woodcutter', leg: 'work', at: [tree.x + 0.5, tree.y], t: 0, nodeId: tree.id };
    expect(workFocus(s, v, NOON)).toEqual([tree.x, tree.y]);
  });

  it('is the workshop a worker stands outside', () => {
    const s = village();
    const v = villager(s, { job: 'miner' });
    const quarry = s.buildings.find((b) => b.kind === 'quarry' && b.done) ?? Object.assign(s.buildings.find((b) => b.kind === 'house')!, { kind: 'quarry' as const });
    const at = workplaceOf(s, v);
    const focus = workFocus(s, v, NOON)!;
    expect(obbPointDistance(solidBox(quarry), focus)).toBeCloseTo(0);
    expect(Math.hypot(focus[0] - at[0], focus[1] - at[1])).toBeLessThan(1);
  });

  it('is the water for a fisher', () => {
    const s = village();
    const v = villager(s, { job: 'fisher' });
    const at = workplaceOf(s, v);
    const focus = workFocus(s, v, NOON)!;
    const gap = Math.hypot(focus[0] - at[0], focus[1] - at[1]);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(2);
  });

  it('is the lake or river a fisher works, not a creek passing behind them', () => {
    const s = village();
    const v = villager(s, { job: 'fisher' });
    s.map.regions = [{ kind: 'pond', points: [[10, 10], [14, 10], [14, 14]] }];
    s.map.streams = [{ kind: 'creek', points: [[8, 9.5], [16, 9.5]], widths: [0.2, 0.2], levels: [0, 0] }];
    expect(focusFrom(s, v, NOON, [12, 9.6])).toEqual([12, 10]);
  });

  it('is nothing for someone among their work in a field, or with none', () => {
    const s = village();
    expect(workFocus(s, villager(s, { job: 'farmer' }), NOON)).toBeNull();
    expect(workFocus(s, villager(s, { job: 'idle' }), NOON)).toBeNull();
  });

  it('is the dance ring for a musician on the green’s stage and for all who come to a festival', () => {
    const s = village();
    const green = addBuilding(s, 'green', { x: 21, y: 16, rot: 0.5 }, { done: true });
    const middle = onGreen(green, GREEN.ring.x, GREEN.ring.z);
    expect(workFocus(s, villager(s, { job: 'musician' }), NOON)).toEqual(middle);
    expect(festivalFocus(s, villager(s, { job: 'farmer' }), 0.85)).toBeNull();
    s.festival.history = [{ id: 'harvest', day: s.day, held: true, score: 1 }];
    expect(festivalFocus(s, villager(s, { job: 'farmer' }), 0.85)).toEqual(middle);
    expect(festivalFocus(s, villager(s, { job: 'farmer' }), NOON)).toBeNull();
  });

  it('is the ring of the green a musician plays at, when there are two', () => {
    const s = village();
    const greens = [{ x: 21, y: 16 }, { x: 40, y: 30 }].map((at) => addBuilding(s, 'green', { ...at, rot: 0 }, { done: true }));
    const players = s.villagers.filter((v) => v.age >= 17).slice(0, 2);
    for (const v of players) v.job = 'musician';
    const faced = players.map((v) => workFocus(s, v, NOON));
    for (const g of greens) expect(faced).toContainEqual(onGreen(g, GREEN.ring.x, GREEN.ring.z));
  });
});
