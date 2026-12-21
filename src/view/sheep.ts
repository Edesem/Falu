import * as THREE from 'three';
import type { GameNode } from '../sim/nodes';
import { geo, mat } from './materials';
import { hash2 } from './noise';
import { freeze } from './staticMatrix';

/**
 * How big a sheep is drawn. The model below was made about 0.5 tall and 0.9 long; a villager is 0.26 (1.7 m), so a sheep
 * about 0.7 m at the shoulder and 1 m long is about 0.13 high.
 */
export const SHEEP_SCALE = 0.28;

/** The share of the day a sheep takes to walk to where the night's wander left it. */
const GLIDE_UNTIL = 0.5;

/** Changes whenever the sheep should be rebuilt. Walking does not: the view moves the same model with `sheepPose`. */
export function sheepKey(n: GameNode): string {
  return `${n.id}`;
}

export interface SheepPose {
  x: number;
  y: number;
  /** Rotation about the vertical axis. */
  turn: number;
  /** Whether it is on the move at this time of day. */
  walking: boolean;
}

/** Where a sheep stands and which way it faces at a fraction of the day: it eases from yesterday's spot to today's. */
export function sheepPose(n: GameNode, frac: number): SheepPose {
  const turn = n.heading !== undefined ? -n.heading : hash2(n.x, n.y, 7) * Math.PI * 2;
  if (n.fromX === undefined || n.fromY === undefined || (n.fromX === n.x && n.fromY === n.y)) return { x: n.x, y: n.y, turn, walking: false };
  const t = Math.min(1, Math.max(0, frac / GLIDE_UNTIL));
  const e = t * t * (3 - 2 * t);
  return { x: n.fromX + (n.x - n.fromX) * e, y: n.fromY + (n.y - n.fromY) * e, turn, walking: t < 1 };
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
  // A small sheep is hard to hit: an unseen box around it gives clicks and drags more to land on.
  const hit = new THREE.Mesh(geo('sheep-hit', () => new THREE.BoxGeometry(0.8, 0.5, 0.5)), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.25;
  g.add(hit);
  g.scale.setScalar(SHEEP_SCALE);
  const pose = sheepPose(n, 0);
  g.rotation.y = pose.turn;
  g.position.set(pose.x, 0, pose.y);
  return freeze(g);
}
