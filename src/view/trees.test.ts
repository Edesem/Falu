import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildTrees } from './nature';
import { footingHeight } from './terrain';
import { addBuilding } from '../sim/building';
import { findPose } from '../sim/testing/testPose';
import { unlockAll } from '../sim/unlocks';

/** Shoots a ray straight down onto every forest tree the view drew, and returns where each hit tree stands and what it picks. */
function clickEveryTree() {
  const s = createInitialState(1);
  const { group, treeNodeAt } = buildTrees(s);
  group.updateMatrixWorld(true);
  const trunks = group.children[0] as THREE.InstancedMesh;
  const raycaster = new THREE.Raycaster();
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const picks: { x: number; z: number; nodeId: number | undefined }[] = [];
  const hitAt = new THREE.Vector3();
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, m);
    at.setFromMatrixPosition(m);
    if (at.x < 0 || at.z < 0 || at.x > s.map.width || at.z > s.map.height) continue; // woods on the hills
    raycaster.set(new THREE.Vector3(at.x, 10, at.z), new THREE.Vector3(0, -1, 0));
    const hit = raycaster.intersectObject(group, true)[0];
    if (!hit || hit.instanceId === undefined) continue;
    // The ray can meet a neighbour's crown first: what counts is the tree it hit.
    (hit.object as THREE.InstancedMesh).getMatrixAt(hit.instanceId, m);
    hitAt.setFromMatrixPosition(m);
    picks.push({ x: hitAt.x, z: hitAt.z, nodeId: treeNodeAt(hit) });
  }
  return { s, picks };
}

describe('the forest is made of individual trees', () => {
  it('draws exactly one tree for every wild tree node, so one cut leaves one stump', () => {
    const s = createInitialState(1);
    const { group, treeNodeAt } = buildTrees(s);
    group.updateMatrixWorld(true);
    const trunks = group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const perNode = new Map<number, number>();
    const raycaster = new THREE.Raycaster();
    for (let i = 0; i < trunks.count; i++) {
      trunks.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      if (at.x < 0 || at.z < 0 || at.x > s.map.width || at.z > s.map.height) continue;
      raycaster.set(new THREE.Vector3(at.x, 10, at.z), new THREE.Vector3(0, -1, 0));
      const hit = raycaster.intersectObject(trunks)[0];
      const id = hit && treeNodeAt(hit);
      if (id !== undefined) perNode.set(id, (perNode.get(id) ?? 0) + 1);
    }
    const wild = s.nodes.filter((n) => n.kind === 'tree' && n.plantedOn === undefined);
    expect(wild.length).toBeGreaterThan(0);
    const inMap = wild.filter((n) => n.x >= 0 && n.y >= 0 && n.x <= s.map.width && n.y <= s.map.height);
    expect(perNode.size).toBeGreaterThan(inMap.length * 0.9); // nearly every node has its tree (a neighbour's crown can cover one)
    for (const n of inMap) expect(perNode.get(n.id) ?? 1).toBe(1);
    // No drawn tree is shared: every in-map trunk belongs to its own node.
    expect([...perNode.values()].every((c) => c === 1)).toBe(true);
  }, 30_000);
});

describe('clicking a tree in the forest', () => {
  it('picks the tree node the tree stands around, so a villager can be sent to chop it', () => {
    const { s, picks } = clickEveryTree();
    expect(picks.length).toBeGreaterThan(0);
    for (const p of picks) {
      const node = s.nodes.find((n) => n.id === p.nodeId);
      expect(node?.kind).toBe('tree');
      // Each forest tree stands within the cluster radius of its node's centre.
      expect(Math.abs(p.x - node!.x)).toBeLessThanOrEqual(0.35 + 1e-9);
      expect(Math.abs(p.z - node!.y)).toBeLessThanOrEqual(0.35 + 1e-9);
    }
  }, 30_000);

  it('picks nothing for the woods on the hills outside the map', () => {
    const s = createInitialState(1);
    const { group, treeNodeAt } = buildTrees(s);
    group.updateMatrixWorld(true);
    const trunks = group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    let checked = 0;
    for (let i = 0; i < trunks.count && checked < 20; i++) {
      trunks.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      if (at.x >= -1 && at.z >= -1 && at.x <= s.map.width + 1 && at.z <= s.map.height + 1) continue;
      raycaster.set(new THREE.Vector3(at.x, 50, at.z), new THREE.Vector3(0, -1, 0));
      const hit = raycaster.intersectObject(trunks)[0];
      if (!hit) continue;
      expect(treeNodeAt(hit)).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('trees on rolling land', () => {
  it('every tree, in the forest and on the hills, stands on the ground beneath it', () => {
    const s = createInitialState(4);
    const { group } = buildTrees(s);
    const trunks = group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (let i = 0; i < trunks.count; i += 7) {
      trunks.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      expect(at.y).toBeCloseTo(footingHeight(s.map, at.x, at.z) - 0.02, 4);
    }
  });
});

describe('trees beside a levelled site', () => {
  it('stand on the ground again once re-seated', () => {
    const s = createInitialState(4);
    const trees = buildTrees(s);
    unlockAll(s);
    for (let i = 0; i < 6; i++) {
      const pose = findPose(s, 'woodcutterHut');
      if (pose) addBuilding(s, 'woodcutterHut', pose);
    }
    trees.reseat(s.map);
    const trunks = trees.group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (let i = 0; i < trunks.count; i++) {
      trunks.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      expect(at.y).toBeCloseTo(footingHeight(s.map, at.x, at.z) - 0.02, 4);
    }
  });
});

describe('tree crowns', () => {
  it('catch the sunlit rim when the sun is behind them', () => {
    const { group } = buildTrees(createInitialState(1));
    const crowns = group.children.filter((c) => c instanceof THREE.InstancedMesh).slice(1) as THREE.InstancedMesh[];
    expect(crowns.length).toBeGreaterThan(0);
    for (const c of crowns) expect((c.material as THREE.MeshStandardMaterial).defines).toHaveProperty('FALU_RIM');
  });
});

describe('trees under fog', () => {
  it('draws only the trees on explored ground', () => {
    const forest = buildTrees(createInitialState(1));
    const meshes = forest.group.children as THREE.InstancedMesh[];
    const all = meshes.map((m) => m.count);
    forest.recolor('summer');
    forest.applyFog(() => false);
    expect(meshes.map((m) => m.count)).toEqual([0, 0, 0]);
    forest.applyFog((x) => x < 50);
    expect(meshes[0].count).toBeGreaterThan(0);
    expect(meshes[0].count).toBeLessThan(all[0]);
    forest.applyFog(() => true);
    expect(meshes.map((m) => m.count)).toEqual(all);
  });
});

describe('felling a tree in the forest', () => {
  it('takes it away at once, without waiting for the next day', () => {
    const s = createInitialState(1);
    const { update, outlineSource } = buildTrees(s);
    update(s);
    const tree = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined)!;
    s.nodes = s.nodes.filter((n) => n.id !== tree.id); // felled mid-day: same day
    update(s);
    expect(outlineSource(tree.id)).toBeNull();
  });

  it('leaves every other tree looking as it did when the forest is built again, as after loading a save', () => {
    const s = createInitialState(1);
    const wild = s.nodes.filter((n) => n.kind === 'tree' && n.plantedOn === undefined);
    const kept = wild[wild.length - 1];
    const look = () => {
      const t = buildTrees(s).outlineSource(kept.id)!;
      return [t.scale.x, t.rotation.y];
    };
    const before = look();
    s.nodes = s.nodes.filter((n) => n.id !== wild[0].id);
    expect(look()).toEqual(before);
  }, 30_000);
});

describe('the woods on the hills', () => {
  it('keeps each hill tree as it was when the forest at the map edge has been cleared', () => {
    const s = createInitialState(1);
    const hills = () => {
      const trunks = buildTrees(s).group.children[0] as THREE.InstancedMesh;
      const out = new Map<string, number[]>();
      const m = new THREE.Matrix4();
      const at = new THREE.Vector3();
      for (let i = 0; i < trunks.count; i++) {
        trunks.getMatrixAt(i, m);
        at.setFromMatrixPosition(m);
        if (at.x < -0.3 || at.z < -0.3 || at.x > s.map.width + 0.3 || at.z > s.map.height + 0.3) out.set(`${at.x.toFixed(4)},${at.z.toFixed(4)}`, m.toArray());
      }
      return out;
    };
    const before = hills();
    s.nodes = s.nodes.filter((n) => n.kind !== 'tree');
    const after = hills();
    expect(after.size).toBeGreaterThan(0);
    // Fewer stand out there now, but each one that does is one that stood before, unchanged.
    for (const [spot, matrix] of after) expect(matrix).toEqual(before.get(spot));
  }, 30_000);
});

describe('tree selection halo source', () => {
  it('stands where the tree node stands, and is null for an unknown node', () => {
    const s = createInitialState(1);
    const node = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined)!;
    const { outlineSource } = buildTrees(s);
    const src = outlineSource(node.id)!;
    expect(src.position.x).toBeCloseTo(node.x);
    expect(src.position.z).toBeCloseTo(node.y);
    expect(outlineSource(-1)).toBeNull();
  });

  it('keeps the same stand-in while the tree is unchanged, and none once it is felled', () => {
    const s = createInitialState(1);
    const node = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined)!;
    const { outlineSource, update } = buildTrees(s);
    const first = outlineSource(node.id);
    expect(outlineSource(node.id)).toBe(first);
    s.nodes = s.nodes.filter((n) => n.id !== node.id);
    update(s);
    expect(outlineSource(node.id)).toBeNull();
  });
});
