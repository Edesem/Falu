// @vitest-environment jsdom
import * as THREE from 'three';
import { loft, polygon, square } from './loft';

const middle = new THREE.Vector3(0, 0.5, 0);
/** Whether every facet of the skin faces away from the middle. */
function facesOut(g: THREE.BufferGeometry): boolean {
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  for (let i = 0; i < p.count; i++) {
    const at = new THREE.Vector3().fromBufferAttribute(p, i);
    if (new THREE.Vector3().fromBufferAttribute(n, i).dot(at.sub(middle)) <= 0) return false;
  }
  return true;
}

describe('loft', () => {
  it('makes a box of outward facets from two squares, and an eight-sided one', () => {
    const box = loft('t-box', [square(0.5, 0), square(0.5, 1)]);
    expect(box.getAttribute('position').count).toBe(4 * 6);
    expect(facesOut(box)).toBe(true);
    expect(facesOut(loft('t-oct', [polygon(8, 0.5, 0), polygon(8, 0.5, 1)]))).toBe(true);
  });

  it('closes to a point without empty facets', () => {
    const spire = loft('t-spire', [square(0.5, 0), square(0, 2)]);
    expect(spire.getAttribute('position').count).toBe(4 * 3);
    expect(facesOut(spire)).toBe(true);
  });

  it('leaves the last facet out when open', () => {
    expect(loft('t-open', [square(0.5, 0), square(0.5, 1)], 'wall', true).getAttribute('position').count).toBe(3 * 6);
  });
});

describe('the loft cache', () => {
  it('does not hand one height’s shape to another of the same name', () => {
    const top = (y: number) => {
      const g = loft('sameName', [square(0.2, y), square(0.1, y + 1)]);
      g.computeBoundingBox();
      return g.boundingBox!.max.y;
    };
    expect(top(1)).toBeCloseTo(2);
    expect(top(3)).toBeCloseTo(4);
  });
});
