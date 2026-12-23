import * as THREE from 'three';
import { applyCameraView, applyFigureViews, cameraView, figureViews } from './viewSnapshot';
import { createWalkers } from './walker';

describe('camera in a save', () => {
  it('puts the camera and what it looks at back where they were, through JSON', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(3, 7, -2);
    const saved = JSON.parse(JSON.stringify(cameraView(camera, new THREE.Vector3(1, 0.5, 2))));
    const other = new THREE.PerspectiveCamera();
    const target = new THREE.Vector3();
    applyCameraView(saved, other, target);
    expect(other.position.toArray()).toEqual([3, 7, -2]);
    expect(target.toArray()).toEqual([1, 0.5, 2]);
  });

  it('leaves the camera alone for a missing or broken view', () => {
    for (const saved of [undefined, null, {}, { position: [1, 2], target: [0, 0, 0] }, { position: [1, 2, 'x'], target: [0, 0, 0] }]) {
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(9, 9, 9);
      const target = new THREE.Vector3(4, 4, 4);
      applyCameraView(saved, camera, target);
      expect(camera.position.toArray()).toEqual([9, 9, 9]);
      expect(target.toArray()).toEqual([4, 4, 4]);
    }
  });
});

describe('villagers as drawn, in a save', () => {
  const figure = () => ({ rotation: { y: 0 }, userData: { heading: 0 } });

  it('keeps which way each one faces, and where one is still walking over to their place', () => {
    const walkers = createWalkers();
    walkers.step(1, [0, 0], 0.1, 1);
    walkers.step(1, [10, 0], 0.5, 1); // sent off: drawn lags behind the target
    walkers.step(2, [5, 5], 0.1, 1);
    const a = figure();
    a.rotation.y = 1.2;
    const saved = JSON.parse(JSON.stringify(figureViews(new Map([[1, a], [2, figure()]]), walkers)));

    const again = createWalkers();
    const b = figure();
    applyFigureViews(saved, new Map([[1, b], [2, figure()]]), again);
    expect(b.rotation.y).toBe(1.2);
    expect(b.userData.heading).toBe(1.2);
    // The next frame goes on from where they were drawn, not from where they are bound.
    expect(again.step(1, [10, 0], 0, 1)).toEqual(walkers.step(1, [10, 0], 0, 1));
    expect(again.isWalking(1)).toBe(true);
    expect(again.step(2, [5, 5], 0.1, 1)).toEqual([5, 5]);
  });

  it('ignores a missing view and villagers who are gone', () => {
    const walkers = createWalkers();
    expect(() => applyFigureViews(undefined, new Map(), walkers)).not.toThrow();
    expect(() => applyFigureViews({ 7: { heading: 1 } }, new Map(), walkers)).not.toThrow();
  });
});

describe('a short walk under way, in a save', () => {
  it('is walked out after a slow first frame, by the way round, not jumped', () => {
    const walkers = createWalkers((from, to) => [from, [from[0], 1], to]);
    walkers.resume(1, [0, 0]);
    const at = walkers.step(1, [2, 0], 0.5, 1);
    expect(walkers.isWalking(1)).toBe(true);
    expect(at[0]).toBeLessThan(1);
    expect(at[1]).toBeGreaterThan(0);
  });
});
