import * as THREE from 'three';
import { departingCarts } from '../sim/departures';
import type { GameState } from '../sim/state';
import { box, cyl, geo, markShared, mat, part } from './materials';
import { mergeStatic } from './mergeStatic';
import { seat } from './terrain';

/** The loaded ox carts of families moving away (see `sim/departures.ts`). The cart drives along its own +x. */

const WOOD = '#7a5533';
const DARK = '#3f2a18';
const HIDE = '#d8d0c0';
export const WHEEL_RADIUS = 0.11;

function wheel(z: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'wheel';
  part(g, geo('cartRim', () => new THREE.TorusGeometry(WHEEL_RADIUS, 0.014, 5, 14)), mat(DARK));
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) part(g, box(WHEEL_RADIUS * 2, 0.014, 0.012), mat(WOOD), 0, 0, 0, [0, 0, a]);
  mergeStatic(g);
  g.position.set(0, WHEEL_RADIUS, z);
  return g;
}

/**
 * The cart, its load tied under a cloth in the family's colour, and the ox in the shafts. `dress` adds to the load before
 * it is merged into as few meshes as can be.
 */
export function buildCart(color: string, dress?: (load: THREE.Group) => void): THREE.Group {
  const g = new THREE.Group();
  const load = new THREE.Group();
  part(load, box(0.5, 0.04, 0.26), mat(WOOD), 0, 0.16, 0);
  for (const z of [-0.13, 0.13]) part(load, box(0.5, 0.09, 0.02), mat(WOOD), 0, 0.22, z);
  // Bundles, a chest and a barrel.
  part(load, box(0.24, 0.13, 0.22), mat(color, { flat: true }), -0.1, 0.27, 0);
  part(load, box(0.14, 0.09, 0.16), mat(DARK), 0.12, 0.23, -0.03);
  part(load, cyl(0.05, 0.05, 0.12), mat(WOOD, { flat: true }), 0.11, 0.33, 0.04);
  part(load, geo('cartSack', () => new THREE.IcosahedronGeometry(0.075, 1)), mat('#bfa87a', { flat: true }), -0.17, 0.37, 0.03);
  for (const z of [-0.09, 0.09]) part(load, box(0.34, 0.018, 0.018), mat(DARK), 0.41, 0.18, z);
  // The ox.
  part(load, box(0.3, 0.16, 0.15), mat(HIDE, { flat: true }), 0.62, 0.22, 0);
  part(load, box(0.1, 0.11, 0.11), mat(HIDE, { flat: true }), 0.81, 0.27, 0);
  for (const z of [-0.06, 0.06]) part(load, cyl(0.004, 0.012, 0.09, 5), mat('#efe6cf'), 0.82, 0.35, z, [z * 8, 0, 0]);
  for (const x of [0.52, 0.72]) for (const z of [-0.05, 0.05]) part(load, box(0.04, 0.15, 0.04), mat(DARK), x, 0.075, z);
  dress?.(load);
  mergeStatic(load);
  g.add(load, wheel(-0.16), wheel(0.16));
  return g;
}

/** One model for each family colour, its shapes kept for the next family that leaves. */
const models = new Map<string, THREE.Group>();

function cartModel(color: string): THREE.Group {
  let model = models.get(color);
  if (!model) {
    model = buildCart(color);
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) markShared(o.geometry as THREE.BufferGeometry);
    });
    models.set(color, model);
  }
  return model.clone();
}

/** Draws the carts on the road: call `update` once a frame. */
export class DepartingCarts {
  readonly group = new THREE.Group();
  private models = new Map<number, THREE.Group>();

  constructor() {
    this.group.name = 'departingCarts';
  }

  update(state: GameState, dayFraction: number): void {
    const carts = departingCarts(state, dayFraction);
    for (const [id, model] of this.models)
      if (!carts.some((c) => c.familyId === id)) {
        this.group.remove(model); // its shapes and materials are shared
        this.models.delete(id);
      }
    for (const cart of carts) {
      let model = this.models.get(cart.familyId);
      if (!model) {
        model = cartModel(state.families.find((f) => f.id === cart.familyId)!.color);
        this.models.set(cart.familyId, model);
        this.group.add(model);
      }
      [model.position.x, model.position.z] = cart.at;
      model.rotation.y = Math.atan2(-cart.heading[1], cart.heading[0]);
      seat(state.map, model);
      for (const o of model.children) if (o.name === 'wheel') o.rotation.z = -cart.travelled / WHEEL_RADIUS;
    }
  }
}
