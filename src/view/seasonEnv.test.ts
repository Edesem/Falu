import * as THREE from 'three';
import { bakeSkyEnv } from './seasonEnv';

describe('bakeSkyEnv', () => {
  it('frees the bake sphere and the sky texture once the reflection map is baked', () => {
    const freed: string[] = [];
    let baked: THREE.Scene | null = null;
    const sky = new THREE.Texture();
    sky.addEventListener('dispose', () => freed.push('sky'));
    const env = new THREE.Texture();
    const pmrem = {
      fromScene: (scene: THREE.Scene) => {
        baked = scene;
        const mesh = scene.children[0] as THREE.Mesh;
        mesh.geometry.addEventListener('dispose', () => freed.push('geometry'));
        (mesh.material as THREE.Material).addEventListener('dispose', () => freed.push('material'));
        return { texture: env };
      },
    };
    expect(bakeSkyEnv(pmrem, sky)).toBe(env);
    expect(baked).not.toBeNull();
    expect(freed.sort()).toEqual(['geometry', 'material', 'sky']);
  });
});
