import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildTrees } from './nature';
import { pick, selectionFor } from './picking';

/** A forest tree from the view, and a ray straight down onto it. */
function forestTree() {
  const s = createInitialState(1);
  const trees = buildTrees(s);
  trees.group.updateMatrixWorld(true);
  const trunks = trees.group.children[0] as THREE.InstancedMesh;
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, m);
    at.setFromMatrixPosition(m);
    if (at.x > 0 && at.z > 0 && at.x < s.map.width && at.z < s.map.height) break;
  }
  const raycaster = new THREE.Raycaster(new THREE.Vector3(at.x, 10, at.z), new THREE.Vector3(0, -1, 0));
  return { s, trees, at, raycaster };
}

/** A small box tagged like a villager mesh, at ground level under the tree's crown. */
function villagerAt(at: THREE.Vector3, id: number) {
  const g = new THREE.Group();
  g.userData.villagerId = id;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2));
  body.position.set(at.x, 0.1, at.z);
  g.add(body);
  g.updateMatrixWorld(true);
  return g;
}

describe('what a click picks', () => {
  it('picks the tree node when only a forest tree is under the pointer', () => {
    const { s, trees, raycaster } = forestTree();
    const picked = pick(
      () => [],
      () => raycaster.intersectObject(trees.group, true),
      (hit) => trees.treeNodeAt(hit),
    );
    expect(s.nodes.find((n) => n.id === picked?.nodeId)?.kind).toBe('tree');
  });

  it('picks a villager standing under a tree crown, not the tree in front of them', () => {
    const { trees, at, raycaster } = forestTree();
    const villager = villagerAt(at, 77);
    const picked = pick(
      () => raycaster.intersectObject(villager, true),
      () => raycaster.intersectObject(trees.group, true),
      (hit) => trees.treeNodeAt(hit),
    );
    expect(picked).toEqual({ villagerId: 77, buildingId: undefined, nodeId: undefined });
  });

  it('does not test the forest at all when something else was hit, to keep hovering cheap', () => {
    const { at, raycaster } = forestTree();
    const villager = villagerAt(at, 77);
    let forestRays = 0;
    pick(
      () => raycaster.intersectObject(villager, true),
      () => {
        forestRays++;
        return [];
      },
      () => undefined,
    );
    expect(forestRays).toBe(0);
  });

  it('picks nothing when the ray meets only untagged things', () => {
    const { raycaster } = forestTree();
    const plain = new THREE.Mesh(new THREE.BoxGeometry(100, 0.1, 100));
    plain.updateMatrixWorld(true);
    expect(pick(() => raycaster.intersectObject(plain), () => [], () => undefined)).toBeNull();
  });
});

describe('what a left click selects', () => {
  it('selects the thing clicked, so a selected villager is let go of', () => {
    expect(selectionFor({ villagerId: 3 })).toEqual({ type: 'villager', id: 3 });
    expect(selectionFor({ buildingId: 4 })).toEqual({ type: 'building', id: 4 });
    expect(selectionFor({ nodeId: 5 })).toEqual({ type: 'node', id: 5 });
    expect(selectionFor({ placeId: 6 })).toEqual({ type: 'place', id: 6 });
  });

  it('selects nothing on empty ground', () => {
    expect(selectionFor(null)).toBeNull();
  });
});
