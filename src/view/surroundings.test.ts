// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildSurroundings, surroundScale } from './ground';

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

const sized = (mapSize: 'small' | 'medium' | 'large') => createInitialState(3, 'X', 'bare', { mapSize }).map;

/** How far the far ridges stand from the map's middle, as a fraction of the map's half-diagonal. */
function ridgeRatio(map: ReturnType<typeof sized>): number {
  const { mountains } = buildSurroundings(map);
  mountains.geometry.computeBoundingBox();
  const box = mountains.geometry.boundingBox!;
  return (box.max.x - box.min.x) / 2 / (Math.hypot(map.width, map.height) / 2);
}

describe('the land around the map scales with the map', () => {
  it('is 1 for the small map and grows with the larger ones', () => {
    expect(surroundScale(sized('small'))).toBeCloseTo(1, 5);
    expect(surroundScale(sized('medium'))).toBeGreaterThan(1.3);
    expect(surroundScale(sized('large'))).toBeGreaterThan(surroundScale(sized('medium')));
  });

  it('keeps the far ridges at the same distance in proportion to the map, whatever its size', () => {
    const small = ridgeRatio(sized('small'));
    expect(ridgeRatio(sized('medium'))).toBeCloseTo(small, 1);
    expect(ridgeRatio(sized('large'))).toBeCloseTo(small, 1);
  });
});

describe('the hills wear the ground material', () => {
  it('uses the material it is given instead of its own grain', () => {
    const material = new THREE.MeshStandardMaterial();
    const { hills } = buildSurroundings(sized('small'), material);
    expect(hills.material).toBe(material);
  });
});

describe('the far ridges stay low enough to leave the sky showing', () => {
  it('peaks no higher than 28 world units on the small map, scaling with larger maps', () => {
    for (const size of ['small', 'medium', 'large'] as const) {
      const map = sized(size);
      const { mountains } = buildSurroundings(map);
      mountains.geometry.computeBoundingBox();
      expect(mountains.geometry.boundingBox!.max.y).toBeLessThanOrEqual(28 * surroundScale(map));
    }
  });
});
