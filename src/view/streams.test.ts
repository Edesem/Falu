// @vitest-environment jsdom
import * as THREE from 'three';
import type { Stream } from '../sim/map';
import { bareWorld } from '../sim/testing/testPose';
import { drawPath } from '../sim/paths';
import { compile } from './shaderTestUtil';
import { buildCrossings, buildStreams, streamRibbon } from './streams';

const straight = (kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number, level = 0.5): Stream => {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map((_, i) => level - i * 0.001) };
};

describe('streamRibbon', () => {
  it('lies flat at each point’s level, as wide as the stream, with every triangle facing up', () => {
    const river = straight('river', [40, 0], [40, 10], 2);
    const g = streamRibbon(river);
    const pos = g.getAttribute('position');
    const xs = Array.from({ length: pos.count }, (_, i) => pos.getX(i));
    expect(Math.min(...xs)).toBeCloseTo(39);
    expect(Math.max(...xs)).toBeCloseTo(41);
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeGreaterThan(river.levels[river.levels.length - 1]);
      expect(pos.getY(i)).toBeLessThan(river.levels[0] + 0.1);
    }
    const index = g.getIndex()!;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < index.count; t += 3) {
      a.fromBufferAttribute(pos, index.getX(t));
      b.fromBufferAttribute(pos, index.getX(t + 1));
      c.fromBufferAttribute(pos, index.getX(t + 2));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      expect(n.y).toBeGreaterThan(0);
    }
  });

  it('has the edge distance in its uvs, 0 on the banks and rising inward', () => {
    const g = streamRibbon(straight('river', [40, 0], [40, 10], 2));
    const uv = g.getAttribute('uv');
    const vals = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    expect(Math.min(...vals)).toBe(0);
    expect(Math.max(...vals)).toBe(1);
  });
});

describe('buildStreams', () => {
  it('has one ribbon per stream, drawn with the lake’s water look', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 30], 2), straight('creek', [20, 50], [60, 50], 0.5)];
    const view = buildStreams(s.map);
    const water = view.group.children.filter((c) => c.name === 'stream');
    expect(water).toHaveLength(2);
    const shader = compile((water[0] as THREE.Mesh).material as THREE.Material);
    expect(shader.fragmentShader).toContain('faluWaves(');
    view.setSky('#123456');
    expect(shader.uniforms.faluWaterSky.value.getHex()).toBe(0x123456);
    view.setSeason('winter');
  });

  it('is empty on a map without streams', () => {
    const s = bareWorld();
    expect(buildStreams(s.map).group.children).toHaveLength(0);
  });
});

describe('buildCrossings', () => {
  it('puts a plank bridge over a river and stepping stones across a creek where streets cross them', () => {
    const s = bareWorld();
    s.map.streams = [straight('river', [40, 0], [40, 40], 2), straight('creek', [20, 50], [60, 50], 0.6)];
    drawPath(s, [[35, 20], [45, 20]]);
    drawPath(s, [[30, 46], [30, 54]]);
    const view = buildCrossings();
    view.update(s.map);
    expect(view.group.getObjectByName('bridge')).toBeTruthy();
    expect(view.group.getObjectByName('ford')).toBeTruthy();
    const bridge = view.group.getObjectByName('bridge')!;
    expect(bridge.position.x).toBeCloseTo(40, 0);
    expect(bridge.position.y).toBeGreaterThan(0.5);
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
