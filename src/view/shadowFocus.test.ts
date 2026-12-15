import { describe, expect, it } from 'vitest';
import { SHADOW_HALF_HEIGHT, SHADOW_HALF_WIDTH, ShadowFocus } from './shadowFocus';

describe('ShadowFocus', () => {
  it('starts on the first point it is given and reports the move', () => {
    const f = new ShadowFocus(50, 37);
    expect(f.x).toBe(50);
    expect(f.z).toBe(37);
    expect(f.follow(50, 37)).toBe(false);
  });

  it('ignores small camera moves so the shadow map is not redrawn for them', () => {
    const f = new ShadowFocus(50, 37);
    expect(f.follow(51, 38)).toBe(false);
    expect(f.x).toBe(50);
    expect(f.z).toBe(37);
  });

  it('follows the camera target once it drifts, snapped to whole units', () => {
    const f = new ShadowFocus(50, 37);
    expect(f.follow(60.4, 37.2)).toBe(true);
    expect(f.x).toBe(60);
    expect(f.z).toBe(37);
  });

  it('keeps the camera target inside the shadow box with room to spare', () => {
    const f = new ShadowFocus(0, 0);
    for (let x = 0; x <= 180; x += 0.7) {
      f.follow(x, x * 0.75);
      expect(Math.abs(x - f.x)).toBeLessThan(SHADOW_HALF_WIDTH / 2);
      expect(Math.abs(x * 0.75 - f.z)).toBeLessThan(SHADOW_HALF_HEIGHT / 2);
    }
  });
});
