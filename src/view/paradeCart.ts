import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import { buildCart, WHEEL_RADIUS } from './departingCarts';
import { cyl, geo, mat, part } from './materials';
import { seat } from './terrain';

/** How much of the way to its new heading the cart turns in a frame. */
const TURN_PER_FRAME = 0.15;

const LEAF = '#4f8a35';
const STRAW = '#b89a5a';
const ball = (r: number) => geo(`propBall${r}`, () => new THREE.SphereGeometry(r, 7, 5));
const ring = (r: number, tube: number) => geo(`propRing${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 5, 14));

/** The cart dressed with garlands and grape baskets, parked at the edge of the green. */
export function buildParadeCart(): THREE.Group {
  return buildCart('#b3213b', (load) => {
    for (const z of [-0.14, 0.14]) for (let i = 0; i < 6; i++) part(load, ball(0.03), mat(LEAF), -0.22 + i * 0.09, 0.27 + 0.015 * (i % 2), z);
    for (const x of [-0.19, 0.02]) {
      part(load, cyl(0.07, 0.055, 0.07, 9), mat(STRAW), x, 0.37, -0.04);
      for (let i = 0; i < 4; i++) part(load, ball(0.028), mat('#5b2a6e'), x + Math.cos(i * 1.6) * 0.032, 0.42, -0.04 + Math.sin(i * 1.6) * 0.032);
    }
    part(load, ring(0.07, 0.014), mat(LEAF), 0.81, 0.27, 0, [0, Math.PI / 2, 0]); // a wreath for the ox
  });
}

/** The dressed cart while it leads the parade (`sim/parade.ts`): the one parked by the green, out on the road. */
export class ParadeCart {
  private cart: THREE.Group | undefined;
  private rolled = 0;

  constructor(private readonly scene: THREE.Object3D) {}

  /** Call once a frame: `head` while the parade is out, and the parked cart of the decorations, which is hidden then. */
  update(map: GameMap, head: { x: number; y: number; angle: number } | undefined, parked?: THREE.Object3D): void {
    if (parked) parked.visible = !head;
    if (!head) {
      if (this.cart) this.cart.visible = false;
      return;
    }
    if (!this.cart) {
      this.cart = buildParadeCart();
      this.cart.name = 'paradeCartMoving';
      this.cart.visible = false;
      this.scene.add(this.cart);
    }
    const { position } = this.cart;
    // The wheels turn with the ground covered since the last frame it was out.
    // And it swings round to a new heading rather than flipping where the street turns back.
    let turn = -head.angle - this.cart.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (this.cart.visible) {
      this.rolled += Math.hypot(head.x - position.x, head.y - position.z);
      turn *= TURN_PER_FRAME;
    }
    this.cart.rotation.y += turn;
    this.cart.visible = true;
    [position.x, position.z] = [head.x, head.y];
    seat(map, this.cart);
    for (const o of this.cart.children) if (o.name === 'wheel') o.rotation.z = -this.rolled / WHEEL_RADIUS;
  }
}
