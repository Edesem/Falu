// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { CLEAR_PER_UNIT, GrassLand } from './grassLand';
import balance from '../sim/balance.json';
import { neighbourBuildings } from './neighbourScene';
import { NeighbourScenes } from './neighbourSceneView';

const meshes = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => void (c instanceof THREE.Mesh && n++));
  return n;
};

describe('neighbouring villages in the scene', () => {
  it('appear when found, and are only rebuilt when something changes', () => {
    const s = createInitialState(17);
    const view = new NeighbourScenes();
    expect(view.update(s, 'summer')).toEqual([]);
    expect(meshes(view.group)).toBe(0);

    s.neighbours[0].foundOn = 1;
    const boxes = view.update(s, 'summer');
    expect(boxes.length).toBe(neighbourBuildings(s).length);
    expect(view.group.children.length).toBe(boxes.length);
    expect(meshes(view.group)).toBeGreaterThan(boxes.length);
    expect(view.chimneys.length).toBeGreaterThan(0);

    const first = view.group.children[0];
    expect(view.update(s, 'summer')).toEqual([]);
    expect(view.group.children[0]).toBe(first);
    view.update(s, 'winter');
    expect(view.group.children[0]).not.toBe(first);
  });

  it('stay within the ground that is kept clear for them', () => {
    for (const seed of [1, 2, 17]) {
      const s = createInitialState(seed);
      for (const n of s.neighbours) Object.assign(n, { foundOn: 1, size: 'large' });
      const view = new NeighbourScenes();
      view.update(s, 'summer');
      view.group.updateMatrixWorld(true);
      for (const child of view.group.children) {
        const b = new THREE.Box3().setFromObject(child);
        const mid = b.getCenter(new THREE.Vector3());
        const away = (n: { x: number; y: number }, x: number, z: number) => Math.hypot(x - n.x, z - n.y);
        const own = s.neighbours.reduce((a, n) => (away(n, mid.x, mid.z) < away(a, mid.x, mid.z) ? n : a));
        for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) expect(away(own, x, z)).toBeLessThanOrEqual(balance.neighbours.radius + 0.1);
      }
    }
  });

  it('follow the ground when it is levelled', () => {
    const s = createInitialState(17);
    s.neighbours[0].foundOn = 1;
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    const before = view.group.children[0].position.y;
    const { x, y } = s.neighbours[0];
    s.map.pads.push({ x, y, rot: 0, w: 8, h: 8, level: before + 1, blend: 1, ownerId: 9999 });
    view.update(s, 'summer');
    expect(view.group.children[0].position.y).toBeCloseTo(before + 1);
  });

  it('cannot be picked as buildings of yours', () => {
    const s = createInitialState(17);
    s.neighbours[0].foundOn = 1;
    const view = new NeighbourScenes();
    view.update(s, 'summer');
    view.group.traverse((o) => expect(o.userData.buildingId).toBeUndefined());
  });

  it('keep the grass from growing through their floors', () => {
    const s = createInitialState(17);
    s.neighbours[0].foundOn = 1;
    const { data, width } = new GrassLand(s).clear.image as { data: Uint8Array; width: number };
    const M = balance.grass.margin;
    for (const { building: b } of neighbourBuildings(s))
      expect(data[Math.floor((b.y + M) * CLEAR_PER_UNIT) * width + Math.floor((b.x + M) * CLEAR_PER_UNIT)]).toBe(0);
  });
});
