import balance from './balance.json';
import { placementProblem } from './building';
import { applyCommand } from './commands';
import type { GameNode } from './nodes';
import { stepWork } from './orders';
import type { GameState } from './state';
import { createOpenFullVillage } from './testing/openMap';
import { unlockAll } from './unlocks';

const COST = balance.nodes.bush.clearCost.wood;

/** A village on open meadow with only the given bushes growing. */
function village(...at: [number, number][]): { s: GameState; bushes: GameNode[] } {
  const s = createOpenFullVillage(1, 'T');
  unlockAll(s);
  s.day = balance.daysPerSeason; // summer: bushes bear
  const bushes = at.map(([x, y], i): GameNode => ({ id: 9000 + i, kind: 'bush', x, y, amount: balance.nodes.bush.amount }));
  s.nodes = [...bushes];
  Object.assign(s.resources, { wood: 100, stone: 100, food: 10 });
  return { s, bushes };
}

describe('clearing a berry bush', () => {
  it('takes the bush away for wood', () => {
    const { s, bushes } = village([10, 24], [14, 24]);
    expect(applyCommand(s, { type: 'clearBush', id: bushes[0].id })).toBeNull();
    expect(s.nodes.map((n) => n.id)).toEqual([bushes[1].id]);
    expect(s.resources.wood).toBe(100 - COST);
  });

  it('frees the ground for building', () => {
    const { s, bushes } = village([10, 24]);
    const pose = { x: 10, y: 24, rot: 0 };
    expect(placementProblem(s, 'bench', pose)).toBe('A bush is in the way');
    applyCommand(s, { type: 'clearBush', id: bushes[0].id });
    expect(placementProblem(s, 'bench', pose)).toBeNull();
  });

  it('is refused without enough wood', () => {
    const { s, bushes } = village([10, 24]);
    s.resources.wood = COST - 1;
    expect(applyCommand(s, { type: 'clearBush', id: bushes[0].id })).toMatch(/wood/);
    expect(s.nodes).toHaveLength(1);
    expect(s.resources.wood).toBe(COST - 1);
  });

  it('is refused for anything that is not a bush, and for one under the fog', () => {
    const { s, bushes } = village([10, 24]);
    s.nodes = [...s.nodes, { id: 9100, kind: 'stone', x: 14, y: 24, amount: 10 }];
    expect(applyCommand(s, { type: 'clearBush', id: 9100 })).not.toBeNull();
    s.explored = s.explored.map(() => 0);
    expect(applyCommand(s, { type: 'clearBush', id: bushes[0].id })).toMatch(/unexplored/);
    expect(s.nodes).toHaveLength(2);
    expect(s.resources.wood).toBe(100);
  });

  it('sends whoever was picking it on to the next bush', () => {
    const { s, bushes } = village([10, 24], [12, 24]);
    const v = s.villagers.find((x) => x.age >= 20)!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'node', id: bushes[0].id } })).toBeNull();
    applyCommand(s, { type: 'clearBush', id: bushes[0].id });
    stepWork(s, 0.001); // far too short to pick the first one clean
    expect(v.task).toMatchObject({ type: 'gather', nodeId: bushes[1].id });
  });
});
