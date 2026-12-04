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

/** A big outcrop of bare rock: a heap of boulders that thins out as it is quarried. */
export function outcropModel(n: GameNode): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const left = Math.max(0.25, Math.min(1, n.amount / balance.nodes.outcrop.amount));
  const rocks: [number, number, number, number][] = [
    [0, 0, 0.5, 0.9],
    [0.3, 0.12, 0.34, 0.75],
    [-0.28, 0.14, 0.3, 0.7],
    [0.05, -0.3, 0.28, 0.65],
    [-0.15, 0.32, 0.22, 0.6],
  ];
  rocks.forEach(([dx, dz, size, h], i) => {
    const rock = new THREE.Mesh(
      geo('outcrop-rock', () => new THREE.DodecahedronGeometry(0.5, 0)),
      mat(i % 2 ? '#7f7a70' : '#8c877c', { flat: true }),
    );
    const k = size * (0.55 + 0.45 * left);
    rock.scale.set(k * 1.4, k * h * 1.6, k * 1.2);
    rock.position.set(dx, k * h * 0.5, dz);
    rock.rotation.y = hash2(n.x, n.y, 30 + i) * Math.PI * 2;
    rock.castShadow = rock.receiveShadow = true;
    g.add(rock);
  });
  g.position.set(n.x + 0.5, 0, n.y + 0.5);
  return g;
}

/** Changes whenever the outcrop should look different. */
export function outcropKey(n: GameNode): string {
  return `${n.id}|${Math.round(Math.min(1, n.amount / balance.nodes.outcrop.amount) * 8)}`;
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
