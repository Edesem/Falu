// @vitest-environment jsdom
import * as THREE from 'three';
import { PASSING_PLACES, PLACES, placeMark } from '../sim/places';
import type { Place } from '../sim/state';
import { pick } from './picking';
import { placeKey, placeModel } from './places';

const at = (kind: string, more: Partial<Place> = {}): Place => ({ id: 7, kind, x: 10, y: 20, seenOn: 0, ...more });

describe('hidden places in the view', () => {
  it.each([...PLACES, ...PASSING_PLACES].map((d) => d.id))('%s has a model of its own, on the ground and no bigger than a small house', (kind) => {
    const g = placeModel(at(kind));
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(0.1);
    expect(size.y).toBeLessThan(3);
    expect(Math.max(size.x, size.z)).toBeLessThan(2.4);
    expect(box.min.y).toBeLessThan(0.05);
    expect([g.position.x, g.position.z]).toEqual([10, 20]);
    expect(g.userData.placeId).toBe(7);
  });

  it('no two look the same', () => {
    const shapes = [...PLACES, ...PASSING_PLACES].map((d) => {
      const g = placeModel(at(d.id));
      const box = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
      return `${box.toArray().map((n) => n.toFixed(2))}`;
    });
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('is marked "?" when only heard of, "!" when seen, and not at all once visited or unknown', () => {
    expect(placeMark(at('giant-oak', { seenOn: undefined, rumouredOn: 0 }))).toBe('?');
    expect(placeMark(at('giant-oak'))).toBe('!');
    expect(placeMark(at('giant-oak', { visitedOn: 1 }))).toBeNull();
    expect(placeMark(at('giant-oak', { seenOn: undefined }))).toBeNull();
  });

  it('is rebuilt when another place takes its id', () => {
    expect(placeKey(at('giant-oak'))).not.toBe(placeKey(at('giant-oak', { x: 11 })));
  });

  it('can be picked', () => {
    const o = new THREE.Object3D();
    o.userData.placeId = 7;
    expect(pick(() => [{ object: o } as unknown as THREE.Intersection], () => [], () => undefined)).toEqual({ placeId: 7 });
  });
});
