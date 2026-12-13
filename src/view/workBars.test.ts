import balance from '../sim/balance.json';
import { createFullVillage } from '../sim/state';
import { homeOf } from '../sim/positions';
import { nodeFullAmount, workBars } from './workBars';

function gatherer(amount: number, kind: 'tree' | 'stone' = 'tree', leg: 'out' | 'work' | 'back' = 'work') {
  const g = createFullVillage();
  const who = g.villagers.find((v) => v.age >= 20)!;
  const home = homeOf(g, who);
  g.nodes = [{ id: 1, kind, x: Math.floor(home[0]) + 6.3, y: Math.floor(home[1]) + 0.7, amount }];
  who.job = 'idle';
  who.task = { type: 'gather', nodeId: 1, kind, x: g.nodes[0].x, y: g.nodes[0].y, leg, legT: 0, previousJob: 'idle' };
  return { g, who };
}

describe('work bars', () => {
  it('shows how much of the node is left while a villager stands at it', () => {
    const { g } = gatherer(balance.nodes.tree.amount / 2);
    const bars = workBars(g);
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ nodeId: 1, x: g.nodes[0].x, y: g.nodes[0].y });
    expect(bars[0].left).toBeCloseTo(0.5);
  });

  it('shows nothing while the villager walks out to the node or carries a load home', () => {
    expect(workBars(gatherer(10, 'tree', 'out').g)).toEqual([]);
    expect(workBars(gatherer(10, 'tree', 'back').g)).toEqual([]);
  });

  it('shows nothing for a villager who is not gathering', () => {
    const { g, who } = gatherer(10);
    who.task = undefined;
    expect(workBars(g)).toEqual([]);
  });

  it('shows one bar per node however many villagers work it', () => {
    const { g, who } = gatherer(10);
    const other = g.villagers.find((v) => v.age >= 20 && v !== who)!;
    other.job = 'idle';
    other.task = { ...who.task!, previousJob: 'idle' } as typeof who.task;
    expect(workBars(g)).toHaveLength(1);
  });

  it('knows each kind of node full size, and tells boulders from small stones', () => {
    expect(nodeFullAmount({ kind: 'tree', amount: 3 })).toBe(balance.nodes.tree.amount);
    expect(nodeFullAmount({ kind: 'bush', amount: 3 })).toBe(balance.nodes.bush.amount);
    expect(nodeFullAmount({ kind: 'outcrop', amount: 3 })).toBe(balance.nodes.outcrop.amount);
    expect(nodeFullAmount({ kind: 'stone', amount: 10 })).toBe(balance.nodes.stone.small);
    expect(nodeFullAmount({ kind: 'stone', amount: 40 })).toBe(balance.nodes.stone.boulder);
  });

  it('never reports more than full', () => {
    const { g } = gatherer(500);
    expect(workBars(g)[0].left).toBe(1);
  });

  it('waits for a villager the view is still walking to the node', () => {
    const { g, who } = gatherer(10);
    expect(workBars(g, (id) => id === who.id)).toEqual([]);
    expect(workBars(g, () => false)).toHaveLength(1);
  });

  it('shows nothing for a node that cannot be gathered now, like a bush out of season', () => {
    const { g } = gatherer(0);
    expect(workBars(g)).toEqual([]);
  });
});
