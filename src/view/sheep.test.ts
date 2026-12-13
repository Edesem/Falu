import { sheepKey, sheepModel } from './sheep';
import type { GameNode } from '../sim/nodes';

const sheep: GameNode = { id: 7, kind: 'sheep', x: 4, y: 9, amount: 20, full: 20 };

describe('sheep model', () => {
  it('is tagged with its node and stands where the sheep does', () => {
    const g = sheepModel(sheep);
    expect(g.userData.nodeId).toBe(7);
    expect([g.position.x, g.position.z]).toEqual([4, 9]);
    expect(g.children.length).toBeGreaterThan(3);
  });

  it('is rebuilt when the sheep is dragged elsewhere, but not otherwise', () => {
    expect(sheepKey(sheep)).toBe(sheepKey({ ...sheep, amount: 5 }));
    expect(sheepKey(sheep)).not.toBe(sheepKey({ ...sheep, x: 5 }));
  });
});
