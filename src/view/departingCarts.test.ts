import * as THREE from 'three';
import { departingCarts } from '../sim/departures';
import { activeFamilies, createInitialState } from '../sim/state';
import { leave } from '../sim/winter';
import { DepartingCarts } from './departingCarts';

function morningAfter() {
  const s = createInitialState(3, 'Test');
  leave(s, activeFamilies(s)[0]);
  s.day += 1;
  return s;
}

describe('DepartingCarts', () => {
  it('draws a cart where the family is driving, facing the way it goes', () => {
    const s = morningAfter();
    const carts = new DepartingCarts();
    carts.update(s, 0.05);
    const [model] = carts.group.children;
    const [cart] = departingCarts(s, 0.05);
    expect([model.position.x, model.position.z]).toEqual(cart.at);
    const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(model.quaternion);
    expect(forward.x).toBeCloseTo(cart.heading[0]);
    expect(forward.z).toBeCloseTo(cart.heading[1]);
  });

  it('turns the wheels as it goes', () => {
    const s = morningAfter();
    const carts = new DepartingCarts();
    carts.update(s, 0.02);
    const wheel = () => carts.group.children[0].getObjectByName('wheel')!.rotation.z;
    const before = wheel();
    carts.update(s, 0.03);
    expect(wheel()).not.toBeCloseTo(before);
  });

  it('takes the cart away once it has gone', () => {
    const s = morningAfter();
    const carts = new DepartingCarts();
    carts.update(s, 0.05);
    carts.update(s, 0.9);
    expect(carts.group.children).toHaveLength(0);
  });
});
