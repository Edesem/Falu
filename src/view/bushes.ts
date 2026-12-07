import * as THREE from 'three';
import balance from '../sim/balance.json';
import { bearsBerries, type GameNode } from '../sim/nodes';
import { geo, mat } from './materials';
import { hash2 } from './noise';
import { freeze } from './staticMatrix';

const FULL = balance.nodes.bush.amount;

/** Whether the bush shows berries now: in season and not picked clean. */
export function bushLaden(day: number, n: GameNode): boolean {
  return n.amount > 0 && bearsBerries(day);
}

/** Changes whenever the bush should look different (berries come, go or thin out). */
export function bushKey(day: number, n: GameNode): string {
  return bushLaden(day, n) ? `${n.id}|laden|${Math.min(4, Math.ceil((n.amount / FULL) * 4))}` : `${n.id}|bare`;
}

/** A procedural berry bush: a leafy mound, with red berries while it has some to pick. */
export function bushModel(n: GameNode, laden: boolean): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const leaf = new THREE.Mesh(
    geo('bush-leaves', () => new THREE.IcosahedronGeometry(0.5, 1)),
    mat(laden ? '#4f7f3a' : '#7d7a4a', { flat: true }),
  );
  leaf.scale.set(0.8, 0.55, 0.8);
  leaf.position.y = 0.2;
  leaf.rotation.y = hash2(n.x, n.y, 4) * Math.PI * 2;
  leaf.castShadow = leaf.receiveShadow = true;
  g.add(leaf);
  if (laden) {
    const berries = new THREE.Group();
    berries.name = 'berries';
    const count = Math.max(3, Math.min(14, Math.round(n.amount)));
    for (let i = 0; i < count; i++) {
      const a = hash2(n.x, n.y, 20 + i) * Math.PI * 2;
      const r = 0.2 + hash2(n.x, n.y, 40 + i) * 0.16;
      const b = new THREE.Mesh(geo('bush-berry', () => new THREE.SphereGeometry(0.045, 6, 5)), mat('#b3213b', { rough: 0.4 }));
      b.position.set(Math.cos(a) * r, 0.2 + hash2(n.x, n.y, 60 + i) * 0.22, Math.sin(a) * r);
      b.receiveShadow = true;
      berries.add(b);
    }
    g.add(berries);
  }
  g.position.set(n.x, 0, n.y);
  return freeze(g);
}
