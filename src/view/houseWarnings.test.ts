import * as THREE from 'three';
import { floatWarnings } from './houseWarnings';

describe('floatWarnings', () => {
  it('shows the icons over cold and hungry houses, bobbing', () => {
    const icon = new THREE.Sprite();
    floatWarnings([icon], 0.6, false);
    expect(icon.visible).toBe(true);
    expect(icon.position.y).not.toBe(0);
  });

  it('keeps them out of a photo', () => {
    const icon = new THREE.Sprite();
    floatWarnings([icon], 0.6, true);
    expect(icon.visible).toBe(false);
  });
});
