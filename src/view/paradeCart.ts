import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import { WHEEL_RADIUS } from './departingCarts';
import { buildParadeCart } from './festivalProps';
import { seat } from './terrain';

/** How much of the way to its new heading the cart turns in a frame. */
const TURN_PER_FRAME = 0.15;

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
