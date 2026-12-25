import { addBuilding } from './building';
import { inShape, ringsOf, shapeDistance } from './fieldShape';
import type { Pt } from './geom';
import { turnKey, type Building } from './map';
import { edgeSpot, slotPoint } from './slots';
import { bareWorld } from './testing/testPose';

/** An L: a 9 by 9 square with the upper right 6 by 6 taken out. */
const L: Pt[][] = [[[8, 8], [11, 8], [11, 14], [17, 14], [17, 17], [8, 17]]];

function lField() {
  const s = bareWorld();
  const b = addBuilding(s, 'field', { x: 12.5, y: 12.5, rot: 0 }, { done: true });
  Object.assign(b, { w: 9, h: 9, shape: L });
  return { s, b };
}

describe('standing places on a drawn field', () => {
  it('are inside the shape, clear of its edge, apart from one another and always the same', () => {
    const { b } = lField();
    const spots = Array.from({ length: 12 }, (_, i) => slotPoint(b, i));
    for (const p of spots) {
      expect(inShape(p, b.shape!)).toBe(true);
      expect(shapeDistance(p, b.shape!)).toBeLessThan(-0.3);
    }
    for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1])).toBeGreaterThan(0.8);
    expect(Array.from({ length: 12 }, (_, i) => slotPoint(b, i))).toEqual(spots);
  });

  it('stay inside even a thin sliver', () => {
    const b = { ...lField().b, shape: [[[8, 8], [14, 8], [14, 8.4], [8, 8.4]] as Pt[]] };
    for (let i = 0; i < 3; i++) expect(inShape(slotPoint(b, i), b.shape)).toBe(true);
  });

  it('leave a placed square field as it was', () => {
    const b = { x: 10, y: 10, rot: 0, w: 3, h: 3 } as Building;
    expect(slotPoint(b, 0)).toEqual([9, 9]);
    expect(slotPoint(b, 4)).toEqual([10, 10]);
  });

  it('for building work are just outside the outline, not the box round it', () => {
    const { s, b } = lField();
    b.done = false;
    const spots = Array.from({ length: 30 }, (_, i) => edgeSpot(s, b, i));
    for (const p of spots) {
      expect(shapeDistance(p, b.shape!)).toBeGreaterThan(0.15);
      expect(shapeDistance(p, b.shape!)).toBeLessThan(0.45);
    }
    // Some of them are in the corner of the L.
    expect(spots.some(([x, y]) => x > 11 && y < 14)).toBe(true);
  });

  it('for a part drawn inside a field are still just outside the part', () => {
    const s = bareWorld();
    const around = addBuilding(s, 'field', { x: 12, y: 12, rot: 0 }, { done: true });
    Object.assign(around, { w: 8, h: 8, shape: [ringsOf({ ...around, w: 8, h: 8 })[0], ringsOf({ ...around, w: 2, h: 2 })[0].slice().reverse()] });
    const patch = addBuilding(s, 'field', { x: 12, y: 12, rot: 0 }, { done: false });
    Object.assign(patch, { w: 2, h: 2, shape: ringsOf({ x: 12, y: 12, rot: 0, w: 2, h: 2 }) });
    const p = edgeSpot(s, patch, 1);
    expect(shapeDistance(p, patch.shape!)).toBeGreaterThan(0.15);
  });
});

describe('a redrawn field', () => {
  it('changes the key caches are kept by', () => {
    const { s, b } = lField();
    const before = turnKey(s.buildings);
    b.shape = [L[0].map(([x, y]): Pt => [x, y === 17 ? 16 : y])];
    expect(turnKey(s.buildings)).not.toBe(before);
  });
});
