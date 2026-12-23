import type * as THREE from 'three';

export interface Picked {
  villagerId?: number;
  buildingId?: number;
  nodeId?: number;
  /** A hidden place, or the mark over it. */
  placeId?: number;
}

/** The nearest hit on an object tagged (on itself or a parent) as a villager, building or node. */
function firstTagged(hits: THREE.Intersection[]): Picked | null {
  for (const h of hits) {
    let o: THREE.Object3D | null = h.object;
    while (o && o.userData.villagerId === undefined && o.userData.buildingId === undefined && o.userData.nodeId === undefined && o.userData.placeId === undefined)
      o = o.parent;
    if (!o) continue;
    if (o.userData.placeId !== undefined) return { placeId: o.userData.placeId as number };
    const { villagerId, buildingId, nodeId } = o.userData as Picked;
    return { villagerId, buildingId, nodeId };
  }
  return null;
}

/**
 * What a click picks. Villagers, buildings, stones and bushes win even behind a tree crown: people work among the trees.
 * Only when none of them is hit is the forest raycast, so hovering stays cheap, and a tree stands for the tree node it was grown from.
 */
export function pick(
  tagged: () => THREE.Intersection[],
  forest: () => THREE.Intersection[],
  treeNodeAt: (hit: THREE.Intersection) => number | undefined,
): Picked | null {
  const found = firstTagged(tagged());
  if (found) return found;
  for (const h of forest()) {
    const nodeId = treeNodeAt(h);
    if (nodeId !== undefined) return { nodeId };
  }
  return null;
}
