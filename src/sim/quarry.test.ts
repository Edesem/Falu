import balance from './balance.json';
import { addBuilding, placementProblem } from './building';
import { BUILDING_SPECS } from './map';
import { drawFromNodes, nodesInReach, stoneInCircle } from './nodeWork';
import { roundSpot } from './orders';
import { stepRounds } from './rounds';
import { inSolid } from './solid';
import type { GameNode } from './nodes';
import { bareWorld } from './testing/testPose';
import { unlockBuilding } from './unlocks';

const node = (id: number, kind: GameNode['kind'], x: number, y: number, amount = 20): GameNode => ({ id, kind, x, y, amount });
const AT = { x: 15, y: 10, rot: 0 };
const R = BUILDING_SPECS.quarry.radius!;

function world(nodes: GameNode[] = []) {
  const s = bareWorld();
  unlockBuilding(s, 'quarry');
  s.nodes = nodes;
  return s;
}

describe('where a quarry may stand', () => {
  it('stands anywhere open, with no rock near', () => {
    expect(placementProblem(world(), 'quarry', AT)).toBeNull();
  });

  it('stands on top of loose stones and outcrops', () => {
    const s = world([node(1, 'stone', 15, 10), node(2, 'stone', 15.5, 10.3), node(3, 'outcrop', 14.3, 9.6)]);
    expect(placementProblem(s, 'quarry', AT)).toBeNull();
  });

  it('is still stopped by a tree', () => {
    expect(placementProblem(world([node(1, 'tree', 15, 10)]), 'quarry', AT)).toBe('A tree is in the way');
  });

  it('leaves stones in the way of everything else', () => {
    const s = world([node(1, 'stone', 15, 10)]);
    expect(placementProblem(s, 'storehouse', AT)).toMatch(/in the way|locked/);
  });
});

describe('what a quarry mines', () => {
  it('has a circle wide enough for an outcrop and the stones around it', () => {
    expect(R).toBeGreaterThanOrEqual(5);
  });

  it('takes loose stones and outcrops alike, and nothing else', () => {
    const s = world([node(1, 'stone', 17, 10), node(2, 'outcrop', 15, 13), node(3, 'tree', 16, 10), node(4, 'bush', 14, 10)]);
    addBuilding(s, 'quarry', AT, { done: true });
    expect(nodesInReach(s, 'miner').map((n) => n.id).sort()).toEqual([1, 2]);
  });

  it('takes every stone the circle touches and none outside it', () => {
    const edge = R + balance.placement.nodeRadius.outcrop;
    const s = world([node(1, 'outcrop', AT.x + edge - 0.05, AT.y), node(2, 'outcrop', AT.x, AT.y + edge + 0.05)]);
    addBuilding(s, 'quarry', AT, { done: true });
    expect(nodesInReach(s, 'miner').map((n) => n.id)).toEqual([1]);
    expect(stoneInCircle(s, AT).map((n) => n.id)).toEqual([1]);
  });

  it('produces nothing once the stone in its circle is used up', () => {
    const s = world([node(1, 'stone', 17, 10, 3)]);
    addBuilding(s, 'quarry', AT, { done: true });
    expect(drawFromNodes(s, 'miner', 10, true)).toBeCloseTo(3);
    expect(drawFromNodes(s, 'miner', 10, true)).toBe(0);
    expect(stoneInCircle(s, AT)).toEqual([]);
  });

  it('keeps a miner outside its walls when the stone lies under it', () => {
    const s = world([node(1, 'stone', AT.x, AT.y)]);
    const b = addBuilding(s, 'quarry', AT, { done: true });
    const v = s.villagers[0];
    v.job = 'miner';
    v.task = undefined;
    for (let t = 0.1; t < 0.5 && v.round?.leg !== 'work'; t += 0.02) stepRounds(s, t, t + 0.02);
    expect(v.round?.leg).toBe('work');
    const [x, y] = roundSpot(s, v.round!);
    expect(inSolid([b], x, y, balance.orders.collision.bodyRadius)).toBe(false);
    expect(Math.hypot(x - AT.x, y - AT.y)).toBeLessThan(3);
  });
});
