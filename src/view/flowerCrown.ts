/** The crown of flowers worn on the Midsummer evening. */
import * as THREE from 'three';
import { geo, mat, part, vertexColoured } from './materials';
import { mergeStatic } from './mergeStatic';
import { HEAD_MIDDLE } from './people';
import { HEAD } from './figureParts';

const STEM = '#4f8a35';
/** Lady's bedstraw is yellow; white flowers between. */
const FLOWERS = ['#f2c530', '#f7f3e8'];
const RADIUS = 0.025;
/** The head, and the hats on it, are longer front to back than side to side. */
const DEPTH = 1.16;

/** A ring of ten flowers on a twist of stems, about the origin. */
function weave(): THREE.BufferGeometry {
  const g = new THREE.Group();
  const stem = part(g, geo('crownStem', () => new THREE.TorusGeometry(RADIUS, 0.004, 5, 20)), mat(STEM), 0, 0, 0, [Math.PI / 2, 0, 0]);
  stem.scale.y = DEPTH; // the ring lies flat, so its own y runs front to back
  const flower = geo('crownFlower', () => new THREE.SphereGeometry(0.0062, 6, 5));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    part(g, flower, mat(FLOWERS[i % FLOWERS.length]), Math.cos(a) * RADIUS, 0.0025, Math.sin(a) * RADIUS * DEPTH);
  }
  mergeStatic(g);
  return (g.children[0] as THREE.Mesh).geometry;
}

/** Puts a flower crown round a villager's head, over whatever they wear there, and takes it off after. It turns with the head. */
export function wearFlowerCrown(villager: THREE.Object3D, on: boolean): void {
  const head = villager.userData.head as THREE.Object3D | undefined;
  if (!head) return;
  const worn = head.children.find((c) => c.userData.flowerCrown);
  if (worn && !on) head.remove(worn);
  else if (!worn && on) {
    const crown = new THREE.Mesh(geo('flowerCrown', weave), vertexColoured(mat(STEM)));
    crown.userData.flowerCrown = true;
    // Round the upper head; on a maiden's beaded párta, which stands tall, round its top instead.
    crown.position.set(0, HEAD_MIDDLE + HEAD.y * (villager.userData.hat === 'parta' ? 1.1 : 0.55), 0);
    head.add(crown);
  }
}
