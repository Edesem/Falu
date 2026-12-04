import * as THREE from 'three';
import balance from '../sim/balance.json';
import type { GameNode } from '../sim/nodes';
import { geo, mat } from './materials';
import { hash2 } from './noise';

/** Visual size of a stone with `amount` left: boulders are big, and every stone shrinks as it is worked. */
export function stoneScale(amount: number): number {
  const full = balance.nodes.stone.boulder;
  return 0.18 + 0.5 * Math.sqrt(Math.max(0, Math.min(amount, full)) / full);
}

/** Changes whenever the stone should look different. */
export function stoneKey(n: GameNode): string {
  return `${n.id}|${Math.round(stoneScale(n.amount) * 50)}`;
}

/** A procedural rock or boulder standing on the node's tile. */
export function stoneModel(n: GameNode): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const k = stoneScale(n.amount);
  const rock = new THREE.Mesh(
    geo('stone-rock', () => new THREE.DodecahedronGeometry(0.5, 0)),
    mat(hash2(n.x, n.y, 5) < 0.5 ? '#8f8a80' : '#9b958a', { flat: true }),
  );
  rock.scale.set(k * 1.3, k * 0.8, k);
  rock.position.y = k * 0.3;
  rock.rotation.y = hash2(n.x, n.y, 9) * Math.PI * 2;
  rock.castShadow = rock.receiveShadow = true;
  g.add(rock);
  g.position.set(n.x + 0.3 + hash2(n.x, n.y, 1) * 0.4, 0, n.y + 0.3 + hash2(n.x, n.y, 2) * 0.4);
  return g;
}
