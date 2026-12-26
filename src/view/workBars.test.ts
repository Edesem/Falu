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
  it('measures a spruce against the smaller stock a spruce holds', () => {
    const { g } = gatherer(balance.nodes.tree.spruce.amount / 2);
    g.map.treeLine = -1000;
    expect(workBars(g)[0].left).toBeCloseTo(0.5);
  });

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

describe('construction site bars', () => {
  function withSite(progress: number, done = false) {
    const { g } = gatherer(10);
    g.buildings.push({ id: 900, kind: 'house', x: 20, y: 21, rot: 0, w: 2, h: 2, required: 40, progress, done });
    return g;
  }

  it('shows a bar over an unfinished site at once, empty before anyone has laid a stone', () => {
    const bars = workBars(withSite(0)).filter((b) => b.site);
    expect(bars).toEqual([{ nodeId: 900, x: 20, y: 21, left: 0, site: true }]);
  });

  it('fills with the share built, from 0 towards 1', () => {
    expect(workBars(withSite(10)).find((b) => b.site)!.left).toBeCloseTo(0.25);
    expect(workBars(withSite(39)).find((b) => b.site)!.left).toBeCloseTo(0.975);
  });

  it('is gone once the building is finished', () => {
    expect(workBars(withSite(40, true)).filter((b) => b.site)).toEqual([]);
  });

  it('does not need the villager to be walking or working anywhere: shown with no gatherer at all', () => {
    const g = withSite(5);
    g.villagers.forEach((v) => (v.task = undefined));
    expect(workBars(g)).toHaveLength(1);
  });
});

describe('a worn boulder (#208)', () => {
  it('is measured against the boulder it was, not a small stone', () => {
    const { g } = gatherer(12, 'stone');
    g.nodes[0].full = balance.nodes.stone.boulder;
    expect(workBars(g)[0].left).toBeCloseTo(12 / balance.nodes.stone.boulder);
  });

  it('new stones know how big they were', () => {
    const g = createFullVillage(1);
    const stones = g.nodes.filter((n) => n.kind === 'stone');
    expect(stones.length).toBeGreaterThan(0);
    for (const n of stones) expect(n.full).toBe(n.amount);
  });

  it('falls back to a guess from what is left for stones from older saves', () => {
    expect(nodeFullAmount({ kind: 'stone', amount: balance.nodes.stone.small + 1 })).toBe(balance.nodes.stone.boulder);
    expect(nodeFullAmount({ kind: 'stone', amount: 3 })).toBe(balance.nodes.stone.small);
  });
});

describe('finding the worked nodes (#210)', () => {
  it('looks through the nodes once, however many villagers are at work', () => {
    const g = createFullVillage(1);
    const nodes = g.nodes.filter((n) => n.kind === 'tree').slice(0, 200);
    const workers = g.villagers.filter((v) => v.age >= 20).slice(0, 3);
    expect(workers).toHaveLength(3);
    workers.forEach((v, i) => {
      const n = nodes[nodes.length - 1 - i];
      v.task = { type: 'gather', nodeId: n.id, kind: 'tree', x: n.x, y: n.y, leg: 'work', legT: 0, previousJob: 'idle' };
    });
    let reads = 0;
    g.nodes = new Proxy(nodes, {
      get(target, key, recv) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, recv);
      },
    });
    expect(workBars(g)).toHaveLength(3);
    expect(reads).toBeLessThanOrEqual(nodes.length + 3);
  });
});
