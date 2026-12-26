// @vitest-environment jsdom
import * as THREE from 'three';
import { addBridge, planBridge } from '../sim/bridges';
import type { Building, Stream } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import { bareWorld } from '../sim/testing/testPose';
import { finishedBridge } from '../sim/testing/bridge';
import { BRIDGE_PICTURE } from './bridgeModel';
import { buildGhost, ghostPose } from './buildingGhost';
import { buildingKey, buildingModelUnmerged } from './buildings';

const look = { season: 'summer', inhabited: false, festive: false } as const;

const world = (width = 6) => {
  const s = bareWorld();
  const points = Array.from({ length: 81 }, (_, i): [number, number] => [40, i / 2]);
  const river: Stream = { kind: 'river', points, widths: points.map(() => width), levels: points.map((_, i) => -0.2 - i * 0.001) };
  s.map.streams = [river];
  return s;
};
const boundsOf = (o: THREE.Object3D) => {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o, true);
};
const named = (o: THREE.Object3D, name: string) => {
  let n = 0;
  o.traverse((c) => c.name === name && n++);
  return n;
};

describe('the bridge model', () => {
  it('spans the river from bank to bank, as long and wide as the bridge is', () => {
    for (const width of [3.6, 6]) {
      const s = world(width);
      const b = finishedBridge(s, 40, 20);
      const size = boundsOf(buildingModelUnmerged(s, b, look)).getSize(new THREE.Vector3());
      expect(size.x).toBeGreaterThan(b.w - 0.1);
      expect(size.x).toBeLessThan(b.w + 0.2);
      expect(size.z).toBeGreaterThan(b.h - 0.1);
      expect(size.z).toBeLessThan(b.h + 0.2);
    }
  });

  it('stands on piers that reach the bed, clear of the water, and is picked as its building', () => {
    const s = world();
    const b = finishedBridge(s, 40, 20);
    const model = buildingModelUnmerged(s, b, look);
    const box = boundsOf(model);
    expect(box.min.y).toBeLessThan(terrainHeight(s.map, 40, 20) + 0.1);
    expect(box.max.y).toBeGreaterThan(0.2);
    expect(model.userData.buildingId).toBe(b.id);
  });

  it('is built up piece by piece: piers first, then planks from one bank', () => {
    const s = world();
    const b = addBridge(s, planBridge(s, 40, 20, 0).box);
    const at = (f: number) => {
      b.progress = b.required * f;
      const m = buildingModelUnmerged(s, b, look);
      return { piers: named(m, 'pier'), planks: named(m, 'plank') };
    };
    expect(at(0)).toEqual({ piers: 0, planks: 0 });
    const early = at(0.3);
    expect(early.piers).toBeGreaterThan(0);
    expect(early.planks).toBe(0);
    const [mid, late] = [at(0.6), at(0.95)];
    expect(mid.planks).toBeGreaterThan(0);
    expect(late.planks).toBeGreaterThan(mid.planks);
  });

  it('is drawn again when it is made longer or wider', () => {
    const s = world();
    const b = finishedBridge(s, 40, 20);
    expect(buildingKey({ ...b, w: b.w + 0.5 }, look)).not.toBe(buildingKey(b, look));
    expect(buildingKey({ ...b, h: b.h + 0.4 }, look)).not.toBe(buildingKey(b, look));
  });

  it('is pictured with level banks where no river is', () => {
    const picture: Building = { id: -1, kind: 'bridge', x: 0, y: 0, rot: 0, w: 4, h: 1.4, required: 1, progress: 1, done: true };
    const box = boundsOf(buildingModelUnmerged(bareWorld(), picture, look));
    expect(box.max.y).toBeGreaterThan(BRIDGE_PICTURE.rise);
    expect(box.min.y).toBeCloseTo(-BRIDGE_PICTURE.depth, 1);
  });

  it('shows its ghost at the size asked for, lying from one bank to the other', () => {
    const s = world();
    const { box } = planBridge(s, 40, 20, 0, { width: 2.2 });
    const ghost = buildGhost(s, 'bridge', undefined, undefined, [box.w, box.h]);
    expect(boundsOf(ghost).getSize(new THREE.Vector3()).z).toBeGreaterThan(2.1);
    const pose = ghostPose(s, 'bridge', box);
    // On the banks, not on the bed under its middle.
    expect(pose.y).toBeGreaterThan(terrainHeight(s.map, 40, 20) + 0.5);
  });
});
