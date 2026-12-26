import balance from './balance.json';
import { addBuilding, hasSpot, moveProblem, placementProblem } from './building';
import { nodesInReach } from './nodeWork';
import type { GameNode } from './nodes';
import { bareWorld } from './testing/testPose';
import { unlockBuilding } from './unlocks';

const node = (id: number, kind: GameNode['kind'], x: number, y: number, amount = 20): GameNode => ({ id, kind, x, y, amount });
const AT = { x: 15, y: 10, rot: 0 };

function world(nodes: GameNode[] = []) {
  const s = bareWorld();
  unlockBuilding(s, 'woodcutterHut');
  s.nodes = nodes;
  return s;
}

describe('where a woodcutter’s hut may stand', () => {
  it('stands anywhere open, with no forest near', () => {
    expect(placementProblem(world(), 'woodcutterHut', AT)).toBeNull();
    expect(hasSpot(world(), 'woodcutterHut')).toBe(true);
  });

  // The cabin's walls are about 0.66 by 0.75, inside a footprint of 1.5 square.
  it('fits a gap among the trees that its walls fit, though its yard does not', () => {
    const ring: GameNode[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ring.push(node(i + 1, 'tree', AT.x + Math.cos(a) * 0.7, AT.y + Math.sin(a) * 0.7));
    }
    expect(placementProblem(world(ring), 'woodcutterHut', AT)).toBeNull();
  });

  it('is stopped by a trunk where its walls would be', () => {
    expect(placementProblem(world([node(1, 'tree', AT.x, AT.y)]), 'woodcutterHut', AT)).toBe('A tree is in the way');
    expect(placementProblem(world([node(1, 'tree', AT.x + 0.4, AT.y)]), 'woodcutterHut', AT)).toBe('A tree is in the way');
  });

  it('turns its walls with the hut', () => {
    const s = world([node(1, 'tree', AT.x, AT.y + 0.47)]);
    expect(placementProblem(s, 'woodcutterHut', AT)).toBe('A tree is in the way');
    expect(placementProblem(s, 'woodcutterHut', { ...AT, rot: Math.PI / 2 })).toBeNull();
  });

  it('is still stopped by a stone in its yard', () => {
    expect(placementProblem(world([node(1, 'stone', AT.x + 0.9, AT.y)]), 'woodcutterHut', AT)).toBe('A stone is in the way');
  });

  it('can be moved into a gap too', () => {
    const s = world([node(1, 'tree', AT.x + 0.7, AT.y)]);
    const b = addBuilding(s, 'woodcutterHut', { x: 25, y: 10, rot: 0 }, { done: true });
    s.resources.wood = 100;
    expect(moveProblem(s, b.id, AT)).toBeNull();
    s.nodes.push(node(2, 'tree', AT.x, AT.y));
    expect(moveProblem(s, b.id, AT)).toBe('A tree is in the way');
  });

  it('leaves trees in the way of everything else', () => {
    const s = world([node(1, 'tree', AT.x + 0.9, AT.y)]);
    unlockBuilding(s, 'quarry');
    expect(placementProblem(s, 'quarry', AT)).toBe('A tree is in the way');
  });

  it('cuts the trees crowding it before those further off', () => {
    const far = AT.x + 8;
    const s = world([node(1, 'tree', far, AT.y), node(2, 'tree', AT.x + 0.6, AT.y)]);
    addBuilding(s, 'woodcutterHut', AT, { done: true });
    expect(nodesInReach(s, 'woodcutter').map((n) => n.id)).toEqual([2, 1]);
    expect(balance.buildings.woodcutterHut.radius).toBeGreaterThan(balance.buildings.quarry.radius);
  });
});
