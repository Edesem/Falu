import { terrainHeight } from '../sim/terrain';
import { bareWorld } from '../sim/testing/testPose';
import { createReachRing } from './reachRing';

const points = (ring: ReturnType<typeof createReachRing>) => {
  const p = ring.group.children.flatMap((c) => {
    const a = (c as unknown as { geometry: { getAttribute(n: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } }).geometry.getAttribute('position');
    return Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)]);
  });
  return p;
};

describe('createReachRing', () => {
  it('is hidden until shown, then draws a circle of the given radius on the ground round the spot', () => {
    const s = bareWorld();
    const ring = createReachRing();
    expect(ring.group.visible).toBe(false);
    ring.show(s.map, { x: 15, y: 10 }, 5);
    expect(ring.group.visible).toBe(true);
    const all = points(ring);
    expect(Math.max(...all.map(([x, , z]) => Math.hypot(x - 15, z - 10)))).toBeCloseTo(5);
    for (const [x, y, z] of all) expect(y).toBeCloseTo(terrainHeight(s.map, x, z) + 0.06);
  });

  it('follows the pointer, and hides', () => {
    const s = bareWorld();
    const ring = createReachRing();
    ring.show(s.map, { x: 15, y: 10 }, 5);
    ring.show(s.map, { x: 20, y: 12 }, 5);
    expect(Math.max(...points(ring).map(([x, , z]) => Math.hypot(x - 20, z - 12)))).toBeCloseTo(5);
    ring.hide();
    expect(ring.group.visible).toBe(false);
  });
});
