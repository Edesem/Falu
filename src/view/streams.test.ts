// @vitest-environment jsdom
import * as THREE from 'three';
import type { Stream } from '../sim/map';
import { bareWorld } from '../sim/testing/testPose';
import { drawPath } from '../sim/paths';
import { crossingsOf } from '../sim/pathfinding';
import { standHeight } from '../sim/crossings';
import { finishedBridge } from '../sim/testing/bridge';
import { terrainHeight } from '../sim/terrain';
import { buildCrossings } from './streams';
import { seat } from './terrain';

const straight = (kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number, level = 0.5): Stream => {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map((_, i) => level - i * 0.001) };
};

describe('buildCrossings', () => {
  it('puts stepping stones across a creek where a street crosses it, and leaves the bridges to the buildings', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 2), straight('creek', [20, 50], [60, 50], 0.6)];
    finishedBridge(s, 40, 20);
    drawPath(s, [[35, 20], [45, 20]]);
    drawPath(s, [[30, 46], [30, 54]]);
    const view = buildCrossings();
    view.update(s.map);
    expect(view.group.children.map((c) => c.name)).toEqual(['ford']);
    expect(view.group.getObjectByName('ford')!.position.x).toBeCloseTo(30, 0);
    const before = view.group.children.length;
    view.update(s.map);
    expect(view.group.children.length).toBe(before);
    const geometries: THREE.BufferGeometry[] = [];
    view.group.traverse((o) => o instanceof THREE.Mesh && geometries.push(o.geometry));
    const disposed = geometries.map((g) => vi.spyOn(g, 'dispose'));
    s.map.paths = [];
    view.update(s.map);
    expect(view.group.children).toHaveLength(0);
    // The meshes that went are freed from the graphics card.
    expect(disposed.some((d) => d.mock.calls.length > 0)).toBe(true);
  });
});

describe('a bridge over a wide, deep river', () => {
  const world = () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 6, -0.2)];
    finishedBridge(s, 40, 20);
    return s;
  };

  it('carries whoever crosses it: over the water all the way, and level with the banks at its ends', () => {
    const s = world();
    expect(crossingsOf(s.map)).toHaveLength(1);
    let last = terrainHeight(s.map, 34, 20);
    for (let x = 34; x <= 46; x += 0.1) {
      const y = standHeight(s.map, crossingsOf(s.map), x, 20);
      if (Math.abs(x - 40) < 3) expect(y).toBeGreaterThan(-0.2 + 0.05);
      // No step anywhere to climb.
      expect(Math.abs(y - last)).toBeLessThan(0.12);
      last = y;
    }
    // Beside the deck it is the river.
    expect(standHeight(s.map, crossingsOf(s.map), 40, 23)).toBe(terrainHeight(s.map, 40, 23));
  });

  it('carries people out to the end of a bridge built well past the water', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 6, -0.2)];
    const b = finishedBridge(s, 40, 20, { longer: 3 });
    const x = 40 + b.w / 2 - 0.4;
    const o = new THREE.Object3D();
    o.position.set(x, 0, 20);
    seat(s.map, o);
    expect(o.position.y).toBeGreaterThan(terrainHeight(s.map, x, 20) + 0.05);
  });

  it('seats people on its deck, not on the river bed', () => {
    const s = world();
    const o = new THREE.Object3D();
    o.position.set(40, 0, 20);
    seat(s.map, o);
    expect(o.position.y).toBeGreaterThan(0);
    expect(terrainHeight(s.map, 40, 20)).toBeLessThan(-0.8);
  });
});
