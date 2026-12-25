import type { Pt } from '../sim/geom';
import { outlineGeometry } from './fieldOutline';

describe('outlineGeometry', () => {
  const square: Pt[][] = [[[0, 0], [2, 0], [2, 2], [0, 2]]];

  it('is a band along every edge, laid on the ground', () => {
    const g = outlineGeometry(square, 0.1, (x) => x / 10);
    const p = g.getAttribute('position');
    expect(p.count).toBeGreaterThan(30);
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      expect(y).toBeCloseTo(x / 10, 5);
      // Within half its width of the square's edge.
      const off = Math.min(Math.abs(x), Math.abs(x - 2), Math.abs(z), Math.abs(z - 2));
      expect(off).toBeLessThanOrEqual(0.05 + 1e-6);
    }
  });

  it('goes round holes too', () => {
    const plain = outlineGeometry(square, 0.1, () => 0).getAttribute('position').count;
    const holed = outlineGeometry([...square, [[0.5, 0.5], [0.5, 1.5], [1.5, 1.5], [1.5, 0.5]]], 0.1, () => 0);
    expect(holed.getAttribute('position').count).toBeGreaterThan(plain);
  });
});
