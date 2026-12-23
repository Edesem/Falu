import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_MAX_DISTANCE, START_CAMERA_OFFSET, START_CAMERA_DISTANCE } from './cameraLimits';
import { SHADOW_HALF_HEIGHT, SHADOW_HALF_WIDTH, SHADOW_MAX_SCALE, ShadowFocus, placeShadowLight } from './shadowFocus';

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

describe('the shadow box and the camera zoom', () => {
  const startPolar = Math.acos(START_CAMERA_OFFSET.y / START_CAMERA_DISTANCE);

  it('keeps its sharpest, smallest size at the starting view', () => {
    const f = new ShadowFocus(0, 0);
    expect(f.zoom(START_CAMERA_DISTANCE, startPolar)).toBe(false);
    expect(f.scale).toBe(1);
  });

  it('grows when the camera is far out, or tilted toward the horizon, up to a limit', () => {
    const out = new ShadowFocus(0, 0);
    expect(out.zoom(CAMERA_MAX_DISTANCE, startPolar)).toBe(true);
    expect(out.scale).toBe(SHADOW_MAX_SCALE);
    const low = new ShadowFocus(0, 0);
    expect(low.zoom(25, 1.35)).toBe(true);
    expect(low.scale).toBeGreaterThan(1);
    expect(low.scale).toBeLessThanOrEqual(SHADOW_MAX_SCALE);
  });

  it('changes in coarse steps and does not flip when the zoom hovers on a step', () => {
    const f = new ShadowFocus(0, 0);
    let changes = 0;
    for (let i = 0; i < 100; i++) if (f.zoom(23.4 + (i % 2) * 0.4, startPolar)) changes++;
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('shrinks again once the camera comes back in', () => {
    const f = new ShadowFocus(0, 0);
    f.zoom(CAMERA_MAX_DISTANCE, startPolar);
    expect(f.zoom(START_CAMERA_DISTANCE, startPolar)).toBe(true);
    expect(f.scale).toBe(1);
  });

  it('sizes the light box, its depth and its distance from the focus to match', () => {
    const sun = new THREE.DirectionalLight();
    const dir = new THREE.Vector3(0, 1, 0);
    const f = new ShadowFocus(10, 20);
    placeShadowLight(sun, f, dir);
    expect(sun.shadow.camera.right).toBe(SHADOW_HALF_WIDTH);
    expect(sun.position.y).toBe(30);
    f.zoom(CAMERA_MAX_DISTANCE, startPolar);
    placeShadowLight(sun, f, dir);
    expect(sun.target.position.toArray()).toEqual([10, 0, 20]);
    expect(sun.shadow.camera.right).toBe(SHADOW_HALF_WIDTH * SHADOW_MAX_SCALE);
    expect(sun.shadow.camera.top).toBe(SHADOW_HALF_HEIGHT * SHADOW_MAX_SCALE);
    expect(sun.shadow.camera.far).toBe(80 * SHADOW_MAX_SCALE);
    expect(sun.position.y).toBe(30 * SHADOW_MAX_SCALE);
  });
});
