import balance from './balance.json';
import { MinHeap } from './heap';
import { routeBetween, type Pt } from './pathfinding';
import { drawPath } from './paths';
import { villagerPosition } from './positions';
import { createFullVillage } from './state';
import { bareWorld } from './testing/testPose';

const { rerouteSections } = balance.paths;

describe('the work of laying a road', () => {
  it('does not search again for a walk that the new paving does not change', () => {
    const s = bareWorld();
    s.nodes = [{ ...createFullVillage().nodes.find((n) => n.kind === 'tree')!, x: 15, y: 10 }];
    expect(drawPath(s, [[12, 25], [20, 25]], { planned: true })).toBeNull();
    const from: Pt = [10, 10];
    const to: Pt = [20, 10];
    const before = routeBetween(s, from, to);
    expect(before.length).toBeGreaterThan(2); // round the tree
    s.map.paths.at(-1)!.built = rerouteSections;
    expect(routeBetween(s, from, to)).toBe(before);
  });

  it('does not search again for a walk asked backwards after paving', () => {
    const s = bareWorld();
    s.nodes = [{ ...createFullVillage().nodes.find((n) => n.kind === 'tree')!, x: 15, y: 10 }];
    expect(drawPath(s, [[12, 25], [20, 25]], { planned: true })).toBeNull();
    const out = routeBetween(s, [10, 10], [20, 10]);
    s.map.paths.at(-1)!.built = rerouteSections;
    const searched = vi.spyOn(MinHeap.prototype, 'push');
    expect(routeBetween(s, [20, 10], [10, 10])).toEqual([...out].reverse());
    expect(searched).not.toHaveBeenCalled();
    searched.mockRestore();
  });

  it('does not lay an idle day out again for a single new section', () => {
    const stroll = (extra: number) => {
      const s = createFullVillage(1);
      s.explored.fill(1);
      s.nodes = [];
      expect(drawPath(s, [[30, 30], [34, 30]], { planned: true })).toBeNull();
      const v = s.villagers.find((x) => x.name === 'Zsófia')!;
      villagerPosition(s, v, 0.3, true);
      s.map.paths.at(-1)!.built! += extra;
      return [0.4, 0.5, 0.6].map((f) => villagerPosition(s, v, f, true));
    };
    expect(stroll(1)).toEqual(stroll(0));
  });
});
