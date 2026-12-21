import * as THREE from 'three';
import { sheepKey, sheepModel, sheepPose, SHEEP_SCALE } from './sheep';
import { figureScale } from './people';
import type { GameNode } from '../sim/nodes';

const sheep: GameNode = { id: 7, kind: 'sheep', x: 4, y: 9, amount: 20, full: 20 };

describe('sheep model', () => {
  it('is tagged with its node and stands where the sheep does', () => {
    const g = sheepModel(sheep);
    expect(g.userData.nodeId).toBe(7);
    expect([g.position.x, g.position.z]).toEqual([4, 9]);
    expect(g.children.length).toBeGreaterThan(3);
  });

  it('is not rebuilt when the sheep walks, because the view moves it', () => {
    expect(sheepKey(sheep)).toBe(sheepKey({ ...sheep, amount: 5 }));
    expect(sheepKey(sheep)).toBe(sheepKey({ ...sheep, x: 5 }));
  });

  it('is sized for a villager: shoulder height about 0.4 of a grown-up, not taller', () => {
    const box = new THREE.Box3().setFromObject(sheepModel(sheep));
    const grownUp = 0.345 * figureScale(30);
    expect(box.max.y).toBeLessThan(grownUp * 0.6);
    expect(box.max.y).toBeGreaterThan(grownUp * 0.3);
    expect(SHEEP_SCALE).toBeLessThan(0.5);
  });
});

describe('sheep pose', () => {
  const walker: GameNode = { ...sheep, x: 10, y: 4, fromX: 8, fromY: 4, heading: 0 };
  it('glides from yesterday\'s spot to today\'s over the morning', () => {
    expect(sheepPose(walker, 0).x).toBeCloseTo(8);
    expect(sheepPose(walker, 1).x).toBeCloseTo(10);
    const mid = sheepPose(walker, 0.3).x;
    expect(mid).toBeGreaterThan(8);
    expect(mid).toBeLessThan(10);
    expect(sheepPose(walker, 0.3).walking).toBe(true);
    expect(sheepPose(walker, 0.9).walking).toBe(false);
  });
  it('stands where it is when it has never walked, and faces its heading', () => {
    expect(sheepPose(sheep, 0.2)).toMatchObject({ x: 4, y: 9, walking: false });
    expect(sheepPose(walker, 0.5).turn).toBeCloseTo(0);
    expect(sheepPose({ ...walker, heading: Math.PI / 2 }, 0.5).turn).toBeCloseTo(-Math.PI / 2);
  });
});
