// @vitest-environment jsdom
import * as THREE from 'three';
import { TIERS } from '../sim/progression';
import { buildVillageSign, signPose } from './villageSign';

const count = (g: THREE.Object3D) => {
  let n = 0;
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
  return n;
};

describe('village name sign', () => {
  it('grows richer with each look: board, carved, painted with a roof, market town', () => {
    const [board, carved, painted, market] = (['board', 'carved', 'painted', 'market'] as const).map((s) => buildVillageSign('Újfalu', s));
    expect(count(carved)).toBeGreaterThan(count(board));
    expect(count(painted)).toBeGreaterThan(count(carved));
    expect(count(market)).toBeGreaterThan(count(painted));
    expect(painted.getObjectByName('sign-roof')).toBeTruthy();
    expect(carved.getObjectByName('sign-roof')).toBeUndefined();
  });

  it('has a look for every tier', () => {
    for (const t of TIERS) expect(buildVillageSign('Falu', t.sign).children.length).toBeGreaterThan(0);
  });

  it('stands beside the first end of the street, facing whoever walks in along it', () => {
    const pose = signPose({ id: 1, width: 1.1, points: [[10, 10], [14, 10]] });
    expect(pose.x).toBeLessThan(10);
    expect(Math.abs(pose.y - 10)).toBeGreaterThan(0.55); // clear of the road
    // Facing -x (towards the arrivals): local +z points to world -x.
    expect(Math.sin(pose.rot)).toBeCloseTo(-1);
  });
});
