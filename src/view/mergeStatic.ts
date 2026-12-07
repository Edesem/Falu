import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Candidate = { mesh: THREE.Mesh; rel: THREE.Matrix4 };

function isMergeable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return false;
  if ((m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (Array.isArray(m.material)) return false;
  if (m.customDepthMaterial || m.customDistanceMaterial) return false;
  // A subclass or instance that hooks rendering expects to stay its own object.
  if (Object.prototype.hasOwnProperty.call(m, 'onBeforeRender') || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  return true;
}

function groupKey(m: THREE.Mesh): string {
  const g = m.geometry;
  const attrs = Object.keys(g.attributes).sort().join(',');
  return [(m.material as THREE.Material).uuid, m.castShadow, m.receiveShadow, g.index !== null, attrs].join('|');
}

/**
 * Collapses the plain static meshes under `root` into one mesh per (material, shadow flags, geometry layout).
 * Merged geometry is expressed in root's local space, so root keeps its own transform and userData.
 * Instanced meshes, sprites, meshes with custom depth materials and mirrored meshes stay as they are.
 * The source geometries are shared and cached, so they are cloned, never changed or disposed.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const groups = new Map<string, Candidate[]>();
  root.traverse((o) => {
    if (o === root || !isMergeable(o)) return;
    const rel = inverse.clone().multiply(o.matrixWorld);
    // A mirrored transform flips the triangle winding.
    if (rel.determinant() <= 0) return;
    const key = groupKey(o);
    const list = groups.get(key);
    if (list) list.push({ mesh: o, rel });
    else groups.set(key, [{ mesh: o, rel }]);
  });

  const parents = new Set<THREE.Object3D>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const clones = list.map(({ mesh, rel }) => mesh.geometry.clone().applyMatrix4(rel));
    const merged = mergeGeometries(clones, false);
    for (const c of clones) c.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const first = list[0].mesh;
    const out = new THREE.Mesh(merged, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    out.userData.ownGeometry = true;
    root.add(out);
    for (const { mesh } of list) {
      if (mesh.parent) parents.add(mesh.parent);
      mesh.removeFromParent();
    }
  }

  // Drop groups that merging left empty, working up towards root.
  for (let p of parents) {
    while (p !== root && p.parent && p.children.length === 0) {
      const up: THREE.Object3D = p.parent;
      p.removeFromParent();
      p = up;
    }
  }
}
