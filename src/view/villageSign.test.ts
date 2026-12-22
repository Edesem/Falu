// @vitest-environment jsdom
import * as THREE from 'three';
import { TIERS } from '../sim/progression';
import { buildVillageSign } from './villageSign';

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

});
