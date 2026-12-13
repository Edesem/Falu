import * as THREE from 'three';
import type { GameNode } from '../sim/nodes';
import { geo, mat } from './materials';
import { hash2 } from './noise';
import { freeze } from './staticMatrix';

/** Changes whenever the sheep should be redrawn: it only ever changes by being dragged. */
export function sheepKey(n: GameNode): string {
  return `${n.id}|${n.x.toFixed(3)}|${n.y.toFixed(3)}`;
}

/** A placeholder sheep: a woolly body, a dark head and four stubby legs, turned a fixed way by its position. */
export function sheepModel(n: GameNode): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const body = new THREE.Mesh(geo('sheep-wool', () => new THREE.IcosahedronGeometry(0.5, 1)), mat('#ece8dc', { flat: true }));
  body.scale.set(0.5, 0.36, 0.34);
  body.position.y = 0.3;
  const head = new THREE.Mesh(geo('sheep-head', () => new THREE.BoxGeometry(0.16, 0.16, 0.14)), mat('#3a332e', { flat: true }));
  head.position.set(0.28, 0.36, 0);
  g.add(body, head);
  for (const [lx, lz] of [[0.15, 0.1], [0.15, -0.1], [-0.15, 0.1], [-0.15, -0.1]]) {
    const leg = new THREE.Mesh(geo('sheep-leg', () => new THREE.BoxGeometry(0.05, 0.16, 0.05)), mat('#3a332e', { flat: true }));
    leg.position.set(lx, 0.08, lz);
    g.add(leg);
  }
  for (const m of g.children) (m as THREE.Mesh).castShadow = (m as THREE.Mesh).receiveShadow = true;
  g.rotation.y = hash2(n.x, n.y, 7) * Math.PI * 2;
  g.position.set(n.x, 0, n.y);
  return freeze(g);
}
