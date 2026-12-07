import * as THREE from 'three';
import { makeMoon } from './moon';

describe('makeMoon', () => {
  it('leaves the depth buffer alone, so the haze pass treats the moon as open sky', () => {
    const m = makeMoon().material as THREE.MeshBasicMaterial;
    expect(m.depthWrite).toBe(false);
    expect(m.fog).toBe(false);
  });
});
