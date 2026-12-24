import * as THREE from 'three';
import { createFullVillage } from '../sim/state';
import { ParadeCart } from './paradeCart';

const { map } = createFullVillage();
const carts = (scene: THREE.Scene) => scene.children.filter((c) => c.name === 'paradeCartMoving');

describe('the cart at the head of the parade', () => {
  it('is drawn once, where the head is, turned the way it goes, in place of the parked one', () => {
    const scene = new THREE.Scene();
    const cart = new ParadeCart(scene);
    const parked = new THREE.Group();
    cart.update(map, undefined, parked);
    expect(carts(scene)).toHaveLength(0);
    expect(parked.visible).toBe(true);
    cart.update(map, { x: 10, y: 12, angle: 0 }, parked);
    for (let i = 0; i < 60; i++) cart.update(map, { x: 10, y: 13, angle: Math.PI / 2 }, parked);
    const [moving] = carts(scene);
    expect(carts(scene)).toHaveLength(1);
    expect([moving.position.x, moving.position.z]).toEqual([10, 13]);
    // The cart drives along its own +x: a quarter turn of the head points it down the map.
    const ahead = new THREE.Vector3(1, 0, 0).applyEuler(moving.rotation);
    expect(ahead.z).toBeCloseTo(1);
    expect(moving.children.find((c) => c.name === 'wheel')!.rotation.z).not.toBe(0);
    expect(parked.visible).toBe(false);
    cart.update(map, { x: 10, y: 13, angle: -Math.PI / 2 }, parked);
    // Where the street turns back the cart swings round, it does not flip.
    expect(new THREE.Vector3(1, 0, 0).applyEuler(moving.rotation).z).toBeGreaterThan(0);
    cart.update(map, undefined, parked);
    expect(moving.visible).toBe(false);
    expect(parked.visible).toBe(true);
  });
});
