import * as THREE from 'three';
import { calendarOf, YEAR_DAYS, type Season } from '../sim/calendar';
import type { GameMap } from '../sim/map';
import type { GameNode } from '../sim/nodes';
import { geo, markShared, mat, part } from './materials';
import { FOLIAGE, LINDEN_LEAVES } from './looks';
import { leafTint, type TreeLibrary, type TreeModel } from './ezTreeLibrary';
import { leafLook, treeHeight, treeSpeciesAt, type Species } from './treeSpecies';
import { freeze } from './staticMatrix';
import { treeTraits } from '../sim/treeSpecies';
import { footingHeight } from './terrain';

const STEPS = 6;

/** How grown a planted tree looks, 0 (just planted) to 1 (cuttable age), in `STEPS` steps so it is only rebuilt when it visibly changes. */
export function plantedGrowth(day: number, n: GameNode, map: GameMap): number {
  const age = Math.max(0, day - (n.plantedOn ?? day));
  return Math.min(STEPS, Math.floor((age / (treeTraits(map, n).cuttableYears * YEAR_DAYS)) * STEPS)) / STEPS;
}

/** The EZ-Tree models, once loaded; until then planted trees keep the toy cone. */
let library: TreeLibrary | null = null;
const leafMaterials = new Map<string, THREE.MeshPhongMaterial>();

export function setPlantedTreeLibrary(lib: TreeLibrary | null): void {
  // Setting the same library again (a remounted view) keeps the tinted materials live trees still use.
  if (lib === library) return;
  library = lib;
  // The tinted leaf materials are ours (clones, marked shared), so no scene disposal reaches them.
  for (const m of leafMaterials.values()) m.dispose();
  leafMaterials.clear();
}

/** The tinted leaf materials made so far, for tests. */
export function leafMaterialsMade(): THREE.MeshPhongMaterial[] {
  return [...leafMaterials.values()];
}

/** A planted tree is whatever grows at its spot: oak on low ground, spruce above the tree line. */
export function plantedSpecies(map: GameMap, n: GameNode): Species {
  return treeSpeciesAt(map, n.x, n.y);
}

/** What stage a planted tree shows: still growing (by growth step), or a cuttable tree (by how much wood it holds). */
function stage(day: number, n: GameNode, map: GameMap): string {
  const g = plantedGrowth(day, n, map);
  if (g < 1) return `grow${g}`;
  return `tree${Math.ceil((n.amount / treeTraits(map, n).amount) * 4)}`;
}

/** Changes whenever a planted tree should look different: a new stage, or a new season's colour. */
export function plantedKey(day: number, n: GameNode, map: GameMap): string {
  return `${n.id}|planted|${stage(day, n, map)}|${calendarOf(day).season}${library ? '|ez' : ''}`;
}

/** A planted tree: a trunk and a cone of needles. It grows from a sapling to a young tree, then fills out with its stock. */
export function plantedModel(day: number, n: GameNode, map: GameMap): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  g.userData.planted = true;
  if (library) return ezPlanted(g, day, n, library, map);
  const growth = plantedGrowth(day, n, map);
  const scale = growth < 1 ? 0.3 + 0.7 * growth : 1 + 0.6 * Math.min(1, n.amount / treeTraits(map, n).amount);
  const trunk = new THREE.Mesh(geo('planted-trunk', () => new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6)), mat('#6b4a2b', { flat: true }));
  trunk.position.y = 0.25 * scale;
  trunk.scale.setScalar(scale);
  g.add(trunk);
  // The toy cone follows the same rule: a spruce cone above the tree line, a round oak crown below it.
  const spruce = plantedSpecies(map, n) === 'spruce';
  const crown = spruce
    ? new THREE.Mesh(geo('planted-crown', () => new THREE.ConeGeometry(0.28, 0.9, 7)), mat(FOLIAGE[calendarOf(day).season].conifer, { flat: true }))
    : new THREE.Mesh(
        geo('planted-crown-oak', () => new THREE.IcosahedronGeometry(0.34, 0)),
        mat(FOLIAGE[calendarOf(day).season].broad?.[0] ?? FOLIAGE.summer.broad![0], { flat: true }),
      );
  // Oaks are bare in winter, like the EZ-Tree ones.
  crown.visible = spruce || FOLIAGE[calendarOf(day).season].broad !== null;
  crown.position.y = 0.8 * scale;
  crown.scale.setScalar(scale);
  crown.castShadow = crown.receiveShadow = true;
  g.add(crown);
  trunk.castShadow = trunk.receiveShadow = true;
  g.position.set(n.x, footingHeight(map, n.x, n.y) - 0.02, n.y);
  return freeze(g);
}

/** A planted tree as a small EZ-Tree: a sapling-sized small model while it grows, a medium one once cuttable, in the season's leaf colour. */
function ezPlanted(g: THREE.Group, day: number, n: GameNode, lib: TreeLibrary, map: GameMap): THREE.Group {
  const species = plantedSpecies(map, n);
  const growth = plantedGrowth(day, n, map);
  const tier = growth < 1 ? 'small' : 'medium';
  const k = growth < 1 ? 0.3 + 0.7 * growth : 0.65 + 0.35 * Math.min(1, n.amount / treeTraits(map, n).amount);
  g.add(ezTree(lib, species, tier, n.id, calendarOf(day).season, k));
  g.position.set(n.x, footingHeight(map, n.x, n.y) - 0.02, n.y);
  return freeze(g);
}

/** A model's leaves in one colour, made once for each `kind` of tree. */
function tintedLeaf(kind: string, model: TreeModel, species: Species, color: string): THREE.MeshPhongMaterial {
  const key = `${kind}|${color}`;
  let leaf = leafMaterials.get(key);
  if (!leaf) {
    // Kept until the library changes, whichever scene is freed: live trees wear it.
    leaf = markShared(model.leaf.clone());
    // A clone does not keep the shader patch.
    leaf.onBeforeCompile = model.leaf.onBeforeCompile;
    leaf.customProgramCacheKey = model.leaf.customProgramCacheKey;
    leaf.color.copy(leafTint(species, new THREE.Color(color)));
    leafMaterials.set(key, leaf);
  }
  return leaf;
}

/** One EZ-Tree in a season's leaves; which variant it is and how it is turned come from its `id` (not negative). */
function ezTree(lib: TreeLibrary, species: Species, tier: 'small' | 'medium', id: number, season: Season, k: number): THREE.Group {
  const model = lib[species][tier][id % lib[species][tier].length];
  const look = leafLook(species, season, (id * 0.381966) % 1, id);
  const holder = new THREE.Group();
  const branches = new THREE.Mesh(model.branches, model.bark);
  branches.castShadow = branches.receiveShadow = true;
  holder.add(branches);
  if (look.visible) {
    const leaves = new THREE.Mesh(model.leaves, tintedLeaf(species, model, species, look.color));
    leaves.castShadow = leaves.receiveShadow = true;
    holder.add(leaves);
  }
  holder.scale.setScalar(treeHeight(species, tier) * k);
  holder.rotation.y = id * 2.399963;
  return holder;
}

/** Whether the EZ-Tree models have loaded, for things that must be redrawn when they do. */
export const treeLibraryLoaded = (): boolean => library !== null;

/** A village's own broadleaf tree at the origin, `k` of a grown tree's height: an EZ-Tree, or a toy one until those load. */
export function villageTree(id: number, season: Season, k: number): THREE.Group {
  const g = new THREE.Group();
  // It shares its shapes with the other trees, so it is not merged into the village around it.
  g.userData.mergeUnit = true;
  if (library) {
    g.add(ezTree(library, 'oak', 'medium', id, season, k));
    return g;
  }
  const leaves = FOLIAGE[season].broad;
  const trunk = part(g, geo('villageTrunk', () => new THREE.CylinderGeometry(0.03, 0.06, 0.8, 6)), mat('#6b4a2b', { flat: true }), 0, 0.4 * k, 0);
  trunk.scale.setScalar(k);
  if (leaves) part(g, geo('villageCrown', () => new THREE.IcosahedronGeometry(0.45, 1)), mat(leaves[id % leaves.length], { flat: true }), 0, 1.1 * k, 0).scale.setScalar(k);
  return g;
}

/** How tall the green's old linden stands: some eight metres, over everything else on the green. */
const LINDEN_HEIGHT = 1.6;

/** The village green's old linden at the origin: an EZ-Tree model, or a toy one until those load. */
export function lindenTree(season: Season): THREE.Group {
  const g = new THREE.Group();
  // Its shapes are shared with every other view of it, so they are not merged into the green.
  g.userData.mergeUnit = true;
  const color = LINDEN_LEAVES[season];
  const model = library?.linden;
  if (model) {
    part(g, model.branches, model.bark).scale.setScalar(LINDEN_HEIGHT);
    if (color) part(g, model.leaves, tintedLeaf('linden', model, 'oak', color)).scale.setScalar(LINDEN_HEIGHT);
    return g;
  }
  part(g, geo('lindenTrunk', () => new THREE.CylinderGeometry(0.07, 0.12, 0.8, 8)), mat('#6b4a2b', { flat: true }), 0, 0.4, 0);
  if (color) for (const [x, y, z, r] of [[0, 1.12, 0, 0.45], [0.3, 0.92, 0.1, 0.32], [-0.28, 0.9, 0.16, 0.32], [0.02, 0.92, -0.3, 0.32]]) part(g, geo(`lindenCrown${r}`, () => new THREE.IcosahedronGeometry(r, 1)), mat(color, { flat: true }), x, y, z);
  return g;
}

/** The May tree's birch at the origin, `tall` high: an EZ-Tree model, or a toy one until those load. */
export function mayBirch(tall: number): THREE.Group {
  const g = new THREE.Group();
  g.userData.mergeUnit = true; // its shapes are the library's
  const model = library?.mayBirch;
  if (model) {
    part(g, model.branches, model.bark).scale.setScalar(tall);
    part(g, model.leaves, model.leaf).scale.setScalar(tall);
    return g;
  }
  part(g, geo('birchTrunk', () => new THREE.CylinderGeometry(0.008, 0.016, 1, 8)), mat('#e6e2d8'), 0, tall / 2, 0).scale.set(tall, tall, tall);
  for (const [x, y, z, r] of [[0, 0.93, 0, 0.07], [0.05, 0.84, 0.03, 0.075], [-0.05, 0.8, -0.03, 0.07]]) part(g, geo(`birchCrown${r}`, () => new THREE.IcosahedronGeometry(r, 1)), mat('#86b04a', { flat: true }), x * tall, y * tall, z * tall).scale.setScalar(tall);
  return g;
}
