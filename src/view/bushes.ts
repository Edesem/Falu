import * as THREE from 'three';
import balance from '../sim/balance.json';
import { calendarOf, type Season } from '../sim/calendar';
import { createRng } from '../sim/rng';
import { bushLeafTint, type BushLibrary } from './ezTreeLibrary';
import type { LeafLook } from './treeSpecies';
import { BUSH_FOLIAGE } from './looks';
import { bearsBerries, type GameNode } from '../sim/nodes';
import { geo, markShared, mat } from './materials';
import { hash2 } from './noise';
import { freeze } from './staticMatrix';

const FULL = balance.nodes.bush.amount;

/** Whether the bush shows berries now: in season and not picked clean. */
export function bushLaden(day: number, n: GameNode): boolean {
  return n.amount > 0 && bearsBerries(day);
}

/** The EZ-Tree bush models, once loaded; until then (and in Node tests) bushes keep the toy mound. */
let library: BushLibrary | null = null;
let librarySeed = 1;
const leafMaterials = new Map<string, THREE.MeshPhongMaterial>();

export function setBushLibrary(lib: BushLibrary | null, gameSeed: number): void {
  librarySeed = gameSeed;
  // Setting the same library again (a remounted view) keeps the tinted materials live bushes still use.
  if (lib === library) return;
  library = lib;
  // The tinted leaf materials are ours (clones), so no scene disposal reaches them.
  for (const m of leafMaterials.values()) m.dispose();
  leafMaterials.clear();
}

/** The invisible pick volume's material, one for every bush, so rebuilding bushes makes and leaks none. */
const PICK_MATERIAL = markShared(new THREE.MeshBasicMaterial({ visible: false }));

/** Which of Bush 1/2/3 a node is drawn as: fixed by the game seed and the node, so a game always grows the same bushes. */
export function bushVariant(gameSeed: number, id: number, count = 3): number {
  return Math.min(count - 1, Math.floor(createRng(Math.imul(gameSeed, 0x9e3779b1) ^ Math.imul(id, 0x85ebca6b))() * count));
}

/** Leaf colours of a bush by season: deep green against the pale meadow, red in autumn, bare in winter. */
export function bushLeafLook(season: Season, id: number): LeafLook {
  const colours = BUSH_FOLIAGE[season];
  if (!colours) return { visible: false, color: BUSH_FOLIAGE.summer![0] };
  return { visible: true, color: colours[Math.floor(hash2(id, 5) * colours.length) % colours.length] };
}

/** How many berries a bush shows: a few per quarter of its stock, so it only changes when `bushKey` does. */
export function berryCount(amount: number): number {
  return amount > 0 ? 3 * Math.min(4, Math.ceil((amount / FULL) * 4)) : 0;
}

/**
 * Changes whenever the bush should look different (berries come, go or thin out; with EZ-Tree, a new season's colour too).
 * It also depends on whether the EZ-Tree library has loaded, on purpose: the same node and day get a new key once it
 * loads, so every bush is rebuilt with the real model.
 */
export function bushKey(day: number, n: GameNode): string {
  const base = bushLaden(day, n) ? `${n.id}|laden|${Math.min(4, Math.ceil((n.amount / FULL) * 4))}` : `${n.id}|bare`;
  return library ? `${base}|ez|${calendarOf(day).season}` : base;
}

/** A berry bush is about 1.6 m high, so about a grown-up's head (a grown-up is 0.26 units): big enough to spot and click. */
export const BUSH_HEIGHT = 0.26;

/** How much wider than tall a bush grows on top of its model's shape: a broad, full shrub reads from the camera's height. */
export const BUSH_SPREAD = 1.3;

/** A berry bush from EZ-Tree: bare twigs in winter, leaves in the season's colour, red berries on the crown's outside. */
function ezBush(g: THREE.Group, day: number, n: GameNode, laden: boolean, lib: BushLibrary): THREE.Group {
  const model = lib[bushVariant(librarySeed, n.id, lib.length)];
  const look = bushLeafLook(calendarOf(day).season, n.id);
  const holder = new THREE.Group();
  holder.name = 'bush-ez';
  const k = BUSH_HEIGHT * (0.9 + 0.3 * hash2(n.x, n.y, 7));
  holder.scale.set(k * BUSH_SPREAD, k, k * BUSH_SPREAD);
  holder.rotation.y = hash2(n.x, n.y, 4) * Math.PI * 2;
  const branches = new THREE.Mesh(model.branches, model.bark);
  branches.name = 'bush-branches';
  branches.castShadow = branches.receiveShadow = true;
  holder.add(branches);
  if (look.visible) {
    let leafMat = leafMaterials.get(look.color);
    if (!leafMat) {
      leafMat = model.leaf.clone();
      leafMat.color.copy(bushLeafTint(new THREE.Color(look.color)));
      leafMaterials.set(look.color, leafMat);
    }
    const leaves = new THREE.Mesh(model.leaves, leafMat);
    leaves.name = 'bush-leaves';
    leaves.castShadow = leaves.receiveShadow = true;
    holder.add(leaves);
  }
  // An invisible volume, so a click between the alpha-tested leaf cards still picks the bush.
  const pick = new THREE.Mesh(geo('bush-pick', () => new THREE.SphereGeometry(0.5, 8, 6)), PICK_MATERIAL);
  pick.name = 'bush-pick';
  pick.position.y = 0.45;
  pick.scale.set(0.9, 0.8, 0.9);
  holder.add(pick);
  g.add(holder);
  if (laden) {
    // Berries sit on the outermost leaf corners, so they show on the outside of the crown whatever the variant's shape.
    const pos = model.leaves.attributes.position;
    const box = (model.leaves.boundingBox ??= new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute));
    const centre = box.getCenter(new THREE.Vector3());
    const berries = new THREE.Group();
    berries.name = 'berries';
    // A thinned model can have fewer leaf corners than berries wanted: each corner holds one berry at most.
    const count = Math.min(berryCount(n.amount), pos.count);
    const v = new THREE.Vector3();
    // The outer half of the leaf corners (by distance from the crown's centre), each used once, so berries sit on the surface.
    const outer = Array.from({ length: pos.count }, (_, i) => i)
      .map((i) => ({ i, d: v.fromBufferAttribute(pos, i).sub(centre).setY(0).lengthSq() }))
      .sort((a, b) => b.d - a.d || a.i - b.i)
      .slice(0, Math.max(count, Math.floor(pos.count / 2)))
      .map((e) => e.i);
    for (let i = 0; i < count; i++) {
      const pick = Math.floor(hash2(n.x, n.y, 20 + i) * outer.length);
      const at = outer.splice(pick, 1)[0];
      v.fromBufferAttribute(pos, at);
      v.sub(centre).multiplyScalar(1.02).add(centre);
      v.y = Math.max(v.y, 0.1);
      const b = new THREE.Mesh(geo('bush-berry', () => new THREE.SphereGeometry(0.045, 6, 5)), mat('#b3213b', { rough: 0.4 }));
      b.position.copy(v).multiply(new THREE.Vector3(BUSH_SPREAD, 1, BUSH_SPREAD)).multiplyScalar(k).applyAxisAngle(new THREE.Vector3(0, 1, 0), holder.rotation.y);
      b.receiveShadow = true;
      berries.add(b);
    }
    g.add(berries);
  }
  g.position.set(n.x, 0, n.y);
  return freeze(g);
}

/** A procedural berry bush: a leafy mound, with red berries while it has some to pick. */
export function bushModel(n: GameNode, laden: boolean, day = 0): THREE.Group {
  const g = new THREE.Group();
  g.userData.nodeId = n.id;
  if (library) return ezBush(g, day, n, laden, library);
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
