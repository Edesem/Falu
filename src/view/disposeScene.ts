import * as THREE from 'three';
import { isShared } from './materials';

/**
 * Frees the GPU resources of everything under `root`: geometries, materials and the textures they hold, and
 * the shadow maps of lights.
 * Resources marked shared (see `markShared`) are kept, since they are cached for the page's lifetime and a
 * view mounted later reuses them. Each resource is disposed once, however many objects use it.
 *
 * Textures are found as texture-valued properties of a material, plus any in `material.userData.ownedTextures`
 * (for textures that only live in a shader uniform).
 */
export function disposeScene(root: THREE.Object3D): void {
  const done = new Set<object>();
  const free = (r: { dispose(): void }) => {
    if (isShared(r) || done.has(r)) return;
    done.add(r);
    r.dispose();
  };
  const freeMaterial = (m: THREE.Material) => {
    if (isShared(m) || done.has(m)) return;
    for (const value of Object.values(m)) if ((value as THREE.Texture | null)?.isTexture) free(value as THREE.Texture);
    const owned = m.userData.ownedTextures as THREE.Texture[] | undefined;
    for (const t of owned ?? []) free(t);
    free(m);
  };
  root.traverse((o) => {
    // three's renderer.dispose() leaves a light's shadow map behind.
    (o as { shadow?: THREE.LightShadow }).shadow?.dispose();
    const obj = o as THREE.Mesh;
    // A sprite's geometry is three's own, shared by every sprite.
    if (obj.geometry && !(o as THREE.Sprite).isSprite) free(obj.geometry);
    if ((o as THREE.InstancedMesh).isInstancedMesh) free(o as THREE.InstancedMesh);
    const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of materials) freeMaterial(m);
    if (obj.customDepthMaterial) freeMaterial(obj.customDepthMaterial);
    if (obj.customDistanceMaterial) freeMaterial(obj.customDistanceMaterial);
  });
}
