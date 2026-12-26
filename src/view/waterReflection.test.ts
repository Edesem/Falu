import * as THREE from 'three';
import { FrameMirror, mirroredFrame, SCENERY } from './waterReflection';

const target = (size = 4) => {
  const t = new THREE.WebGLRenderTarget(size, size);
  t.depthTexture = new THREE.DepthTexture(size, size);
  return t;
};
const camera = () => {
  const c = new THREE.PerspectiveCamera(42, 1, 0.5, 300);
  c.position.set(3, 8, 10);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  return c;
};

describe('the frame the water mirrors', () => {
  it('has nothing to mirror before a frame has been drawn', () => {
    new FrameMirror().show(target());
    expect(mirroredFrame.faluFrameReady.value).toBe(0);
  });

  it('is the last frame, its depth and how its camera saw the world, even once the camera has moved on', () => {
    const mirror = new FrameMirror();
    const last = target();
    const cam = camera();
    const seen = new THREE.Vector3(1, 2, 3).project(cam);
    mirror.remember(last, cam);
    cam.position.set(-20, 5, 0);
    cam.updateMatrixWorld();
    mirror.show(target());
    expect(mirroredFrame.faluFrameReady.value).toBe(1);
    expect(mirroredFrame.faluFrame.value).toBe(last.texture);
    expect(mirroredFrame.faluFrameDepth.value).toBe(last.depthTexture);
    expect(new THREE.Vector3(1, 2, 3).applyMatrix4(mirroredFrame.faluFrameView.value).distanceTo(seen)).toBeLessThan(1e-6);
    expect(mirroredFrame.faluFrameRange.value.toArray()).toEqual([0.5, 300]);
    mirror.hide();
  });

  it('is never the target being drawn into, which a shader may not read', () => {
    const mirror = new FrameMirror();
    const t = target();
    mirror.remember(t, camera());
    mirror.show(t);
    expect(mirroredFrame.faluFrameReady.value).toBe(0);
  });

  it('is put away once the scene is drawn, so nothing else drawn with the water mirrors an old picture', () => {
    const mirror = new FrameMirror();
    mirror.remember(target(), camera());
    mirror.show(target());
    mirror.hide();
    expect(mirroredFrame.faluFrameReady.value).toBe(0);
    expect(mirroredFrame.faluFrame.value).toBeNull();
    expect(mirroredFrame.faluFrameDepth.value).toBeNull();
  });

  it('is forgotten when the targets are resized, which empties them', () => {
    const mirror = new FrameMirror();
    mirror.remember(target(), camera());
    mirror.forget();
    mirror.show(target());
    expect(mirroredFrame.faluFrameReady.value).toBe(0);
  });
});

describe('the search for mirrored scenery', () => {
  it('goes on past something in the foreground it only slipped behind, to the scenery beyond', () => {
    expect(SCENERY).toMatch(/if \(sure > 0\.0\) \{[^}]*return vec4\(sum/);
  });
});
