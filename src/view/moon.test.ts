import * as THREE from 'three';
import { makeMoon } from './moon';
import { NO_AO_LAYER } from './postFx';

describe('makeMoon', () => {
  it('leaves the depth buffer alone, so the haze pass treats the moon as open sky', () => {
    const m = makeMoon().material as THREE.MeshBasicMaterial;
    expect(m.depthWrite).toBe(false);
    expect(m.fog).toBe(false);
  });

  it('stays out of the occlusion pass', () => {
    expect(makeMoon().layers.isEnabled(NO_AO_LAYER)).toBe(true);
  });
});
