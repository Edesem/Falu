import * as THREE from 'three';
import balance from '../sim/balance.json';
import { calendarOf, YEAR_DAYS } from '../sim/calendar';
import type { GameNode } from '../sim/nodes';
import { geo, mat } from './materials';
import { FOLIAGE } from './nature';
import { freeze } from './staticMatrix';

const GROW_DAYS = balance.nodes.plant.cuttableYears * YEAR_DAYS;
const STEPS = 6;

/** How grown a planted tree looks, 0 (just planted) to 1 (cuttable age), in `STEPS` steps so it is only rebuilt when it visibly changes. */
export function plantedGrowth(day: number, n: GameNode): number {
  const age = Math.max(0, day - (n.plantedOn ?? day));
  return Math.min(STEPS, Math.floor((age / GROW_DAYS) * STEPS)) / STEPS;
}

const TREE = balance.nodes.tree;

/** What stage a planted tree shows: still growing (by growth step), a cuttable tree (by how much wood it holds), or a stump after cutting. */
function stage(day: number, n: GameNode): string {
  const g = plantedGrowth(day, n);
  if (g < 1) return `grow${g}`;
  if (n.amount < TREE.minHarvest) return 'stump';
  return `tree${Math.ceil((n.amount / TREE.amount) * 4)}`;
}

/** Changes whenever a planted tree should look different: a new stage, or a new season's colour. */
export function plantedKey(day: number, n: GameNode): string {
  return `${n.id}|planted|${stage(day, n)}|${calendarOf(day).season}`;
}

/** A planted tree: a trunk and a cone of needles. It grows from a sapling to a young tree, then fills out with its stock; a cut one is a stump. */
export function plantedModel(day: number, n: GameNode): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  const growth = plantedGrowth(day, n);
  const stump = growth >= 1 && n.amount < TREE.minHarvest;
  const scale = growth < 1 ? 0.3 + 0.7 * growth : 1 + 0.6 * Math.min(1, n.amount / TREE.amount);
  const trunk = new THREE.Mesh(geo('planted-trunk', () => new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6)), mat('#6b4a2b', { flat: true }));
  trunk.position.y = (stump ? 0.06 : 0.25) * scale;
  trunk.scale.set(scale, stump ? 0.25 : scale, scale);
  g.add(trunk);
  if (!stump) {
    const crown = new THREE.Mesh(geo('planted-crown', () => new THREE.ConeGeometry(0.28, 0.9, 7)), mat(FOLIAGE[calendarOf(day).season].conifer, { flat: true }));
    crown.position.y = 0.8 * scale;
    crown.scale.setScalar(scale);
    crown.castShadow = crown.receiveShadow = true;
    g.add(crown);
  }
  trunk.castShadow = trunk.receiveShadow = true;
  g.position.set(n.x, 0, n.y);
  return freeze(g);
}
