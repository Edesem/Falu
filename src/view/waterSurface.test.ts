import * as THREE from 'three';
import { generateMap, type GameMap, type Stream } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import { bareWorld } from '../sim/testing/testPose';
import { inWater } from '../sim/world';
import { compile } from './shaderTestUtil';
import { buildWater, flowAt, waterGeometry } from './waterSurface';

const straight = (kind: Stream['kind'], [x0, y0]: [number, number], [x1, y1]: [number, number], width: number, level = -0.1): Stream => {
  const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.5);
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  return { kind, points, widths: points.map(() => width), levels: points.map(() => level) };
};

/** A bare world with a square lake (20..40, 20..40) and a river running east into its west shore. */
function riverIntoLake(): GameMap {
  const { map } = bareWorld();
  map.waterLevel = -0.1;
  map.regions = [{ kind: 'pond', points: [[20, 20], [40, 20], [40, 40], [20, 40]] }];
  map.streams = [straight('river', [0, 30], [20.8, 30], 4)];
  return map;
}

describe('the flow of the water', () => {
  it('runs down a river everywhere the same way, fastest in the middle', () => {
    const map = riverIntoLake();
    for (let x = 1; x < 18; x += 1.3)
      for (const z of [28.6, 30, 31.4]) {
        const [fx, fz] = flowAt(map, x, z);
        expect(fx).toBeGreaterThan(0.1);
        expect(Math.abs(fz)).toBeLessThan(0.05);
      }
    expect(flowAt(map, 10, 30)[0]).toBeGreaterThan(flowAt(map, 10, 28.4)[0] * 1.5);
  });

  it('carries on a little way into the lake, then dies out: the rest of the lake is still', () => {
    const map = riverIntoLake();
    const speed = (x: number, z: number) => Math.hypot(...flowAt(map, x, z));
    expect(flowAt(map, 22, 30)[0]).toBeGreaterThan(0.2);
    expect(speed(26, 30)).toBeLessThan(speed(22, 30));
    expect(speed(36, 30)).toBeLessThan(0.03);
    expect(speed(30, 23)).toBeLessThan(0.03);
    expect(speed(22, 38)).toBeLessThan(0.03);
  });

  it('gathers towards where a river leaves the lake', () => {
    const map = riverIntoLake();
    map.streams = [straight('river', [39.2, 30], [100, 30], 4)];
    expect(flowAt(map, 38, 30)[0]).toBeGreaterThan(0.2);
    expect(Math.hypot(...flowAt(map, 25, 30))).toBeLessThan(0.03);
  });

  it('is nothing in a lake no river touches', () => {
    const map = riverIntoLake();
    map.streams = undefined;
    for (let x = 21; x < 40; x += 3) for (let z = 21; z < 40; z += 3) expect(flowAt(map, x, z)).toEqual([0, 0]);
  });
});

describe('the water mesh', () => {
  const maps = Array.from({ length: 6 }, (_, i) => generateMap(i + 1, undefined, { water: { lakeClass: 3, rivers: 1, creeks: 1 } }));

  it('is one sheet over all the water, whose rim runs into the land instead of hanging over it', () => {
    for (const map of maps) {
      const g = waterGeometry(map)!;
      const pos = g.getAttribute('position');
      const depth = g.getAttribute('waterDepth');
      const uses = new Map<string, number>();
      const index = g.getIndex()!;
      for (let t = 0; t < index.count; t += 3)
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
          const [u, v] = [index.getX(t + a), index.getX(t + b)].sort((p, q) => p - q);
          uses.set(`${u},${v}`, (uses.get(`${u},${v}`) ?? 0) + 1);
        }
      let rim = 0;
      for (const [edge, n] of uses) {
        if (n !== 1) continue;
        for (const v of edge.split(',').map(Number)) {
          // Where the river's run beyond the map ends, far out in the hills, the sheet is simply cut off.
          if (pos.getX(v) < -20 || pos.getZ(v) < -20 || pos.getX(v) > map.width + 20 || pos.getZ(v) > map.height + 20) continue;
          rim++;
          expect(depth.getX(v)).toBeLessThan(0);
          expect(pos.getY(v)).toBeLessThan(terrainHeight(map, pos.getX(v), pos.getZ(v)));
        }
      }
      expect(rim).toBeGreaterThan(50);
    }
  });

  it('knows its depth everywhere, and covers all the water', () => {
    const map = maps[0];
    const g = waterGeometry(map)!;
    const pos = g.getAttribute('position');
    const at = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      at.set(`${pos.getX(i)},${pos.getZ(i)}`, i);
      expect(g.getAttribute('waterDepth').getX(i)).toBeCloseTo(pos.getY(i) - terrainHeight(map, pos.getX(i), pos.getZ(i)), 4);
    }
    for (let x = 0; x <= map.width; x += 0.5) for (let z = 0; z <= map.height; z += 0.5) if (inWater(map, x, z)) expect(at.has(`${x},${z}`)).toBe(true);
  });

  it('faces up', () => {
    const g = waterGeometry(riverIntoLake())!;
    const pos = g.getAttribute('position');
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, g.getIndex()!.getX(k)));
    expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0);
  });
});

describe('buildWater', () => {
  it('draws the sheet with the water material, which follows the sky and the seasons', () => {
    const view = buildWater(riverIntoLake());
    const water = view.group.getObjectByName('water') as THREE.Mesh;
    // In the occlusion's depth, so its pixels find their own surface there and not the bed.
    expect(water.layers.isEnabled(0)).toBe(true);
    const shader = compile(water.material as THREE.Material);
    view.setSky('#123456');
    expect(shader.uniforms.faluWaterSky.value.getHex()).toBe(0x123456);
    view.setSeason('winter');
    expect(shader.uniforms.faluIce.value).toBe(1);
  });

  it('is empty on a map with no water', () => {
    const { map } = bareWorld();
    map.regions = [];
    expect(buildWater(map).group.children).toHaveLength(0);
  });
});
