// @vitest-environment jsdom
import * as THREE from 'three';
import { TIERS } from '../sim/progression';
import { buildNameBoard, buildVillageSign } from './villageSign';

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

  it('letters a gate name board, facing the street', () => {
    const written: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) =>
        k in t ? t[k] : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : k === 'fillText' ? (text: string) => written.push(text) : () => {},
      set: (t, k: string, v) => ((t[k] = v), true),
    });
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
    try {
      const board = buildNameBoard('Áldás a házra', 0.22, 0.055);
      expect(written).toContain('Áldás a házra');
      expect((board.material as THREE.MeshStandardMaterial).map).toBeTruthy();
      expect(new THREE.Vector3(0, 0, 1).applyEuler(board.rotation).z).toBeCloseTo(-1);
    } finally {
      HTMLCanvasElement.prototype.getContext = real;
    }
  });

  it('has a look for every tier', () => {
    for (const t of TIERS) expect(buildVillageSign('Falu', t.sign).children.length).toBeGreaterThan(0);
  });

});
