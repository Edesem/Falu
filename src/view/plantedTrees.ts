import * as THREE from 'three';
import balance from '../sim/balance.json';
import type { GameNode } from '../sim/nodes';
import { geo, mat } from './materials';

const GROW_DAYS = balance.nodes.plant.cuttableYears * 4 * balance.daysPerSeason;
const STEPS = 6;

/** How grown a planted tree looks, 0 (just planted) to 1 (cuttable age), in `STEPS` steps so it is only rebuilt when it visibly changes. */
export function plantedGrowth(day: number, n: GameNode): number {
  const age = Math.max(0, day - (n.plantedOn ?? day));
  return Math.min(STEPS, Math.floor((age / GROW_DAYS) * STEPS)) / STEPS;
}

/** Changes whenever a planted tree should look different. */
export function plantedKey(day: number, n: GameNode): string {
  return `${n.id}|planted|${plantedGrowth(day, n)}`;
}

/** A planted tree: a thin trunk and a cone of needles that grow from a sapling to a young tree over the growing years. */
export function plantedModel(day: number, n: GameNode): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const scale = 0.3 + 0.7 * plantedGrowth(day, n);
  const trunk = new THREE.Mesh(geo('planted-trunk', () => new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6)), mat('#6b4a2b', { flat: true }));
  trunk.position.y = 0.25 * scale;
  trunk.scale.setScalar(scale);
  const crown = new THREE.Mesh(geo('planted-crown', () => new THREE.ConeGeometry(0.28, 0.9, 7)), mat('#3f6b34', { flat: true }));
  crown.position.y = (0.5 + 0.3) * scale;
  crown.scale.setScalar(scale);
  for (const m of [trunk, crown]) m.castShadow = m.receiveShadow = true;
  g.add(trunk, crown);
  g.position.set(n.x, 0, n.y);
  return g;
}
