import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isBakeable, vertexColoured } from './materials';

type Candidate = { mesh: THREE.Mesh; rel: THREE.Matrix4 };

function isMergeable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh) return false;
  if ((m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (Array.isArray(m.material)) return false;
  // Merging would reset these, or leak a geometry the mesh owns.
  if (m.userData.ownGeometry || !m.visible || m.layers.mask !== 1 || m.renderOrder !== 0 || !m.frustumCulled) return false;
  if (m.customDepthMaterial || m.customDistanceMaterial) return false;
  // A subclass or instance that hooks rendering expects to stay its own object.
  if (Object.prototype.hasOwnProperty.call(m, 'onBeforeRender') || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  return true;
}

/** The material the part is drawn with once merged: mat() materials share one white vertex-coloured stand-in. */
function mergedMaterial(m: THREE.Mesh): THREE.Material {
  const material = m.material as THREE.Material;
  return isBakeable(material) ? vertexColoured(material) : material;
}

function groupKey(m: THREE.Mesh): string {
  const g = m.geometry;
  const attrs = Object.keys(g.attributes).sort().join(',');
  return [mergedMaterial(m).uuid, m.castShadow, m.receiveShadow, g.index !== null, attrs].join('|');
}

/**
 * Collapses the plain static meshes under `root` into one mesh per (material, shadow flags, geometry layout).
 * Merged geometry is expressed in root's local space, so root keeps its own transform and userData.
 * A group with `userData.mergeUnit` set is left alone (merge it on its own by calling this on it).
 * Instanced meshes, sprites, meshes with custom depth materials and mirrored meshes stay as they are.
 * The source geometries are shared and cached, so they are cloned, never changed or disposed.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const groups = new Map<string, Candidate[]>();
  const collect = (o: THREE.Object3D) => {
    // A hidden, layered or ordered subtree would be lost if its meshes moved up to root.
    if (o !== root && (!o.visible || o.layers.mask !== 1 || o.renderOrder !== 0)) return;
    // A merge unit keeps its meshes (and its place in the tree) so it can move on its own, like a limb.
    if (o !== root && o.userData.mergeUnit) return;
    if (o !== root && isMergeable(o)) {
      const rel = inverse.clone().multiply(o.matrixWorld);
      // A mirrored transform flips the triangle winding.
      if (rel.determinant() > 0) {
        const key = groupKey(o);
        const list = groups.get(key);
        if (list) list.push({ mesh: o, rel });
        else groups.set(key, [{ mesh: o, rel }]);
      }
    }
    o.children.forEach(collect);
  };
  collect(root);

  const parents = new Set<THREE.Object3D>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const clones = list.map(({ mesh, rel }) => {
      // Copied into a plain geometry: clone() would first build the default shape of its class, only to overwrite it.
      const clone = new THREE.BufferGeometry().copy(mesh.geometry).applyMatrix4(rel);
      const material = mesh.material as THREE.Material;
      if (isBakeable(material)) {
        // Colours are already in linear working space, which is what vertex colours hold.
        const n = clone.getAttribute('position').count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          colors[i * 3] = material.color.r;
          colors[i * 3 + 1] = material.color.g;
          colors[i * 3 + 2] = material.color.b;
        }
        clone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      return clone;
    });
    const merged = mergeGeometries(clones, false);
    for (const c of clones) c.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const first = list[0].mesh;
    const out = new THREE.Mesh(merged, mergedMaterial(first));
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
