// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState, type GameState } from '../sim/state';
import { generateMap } from '../sim/map';
import { mapDimensionsFor, terrainStyleFor } from '../sim/newGame';
import { planVillage } from '../sim/villagePlan';
import { terrainHeight } from '../sim/terrain';
import { addBuilding } from '../sim/building';
import { poseFor } from '../sim/testing/testPose';
import { buildGroundMesh, footingHeight, groundPointAt, seat, updateGroundHeights } from './terrain';
import { plantedModel } from './plantedTrees';
import { buildSurroundings } from './ground';
import { inRegion } from '../sim/world';
import { buildPond } from './nature';
import { compile } from './shaderTestUtil';
import { buildingModel } from './buildings';

// jsdom has no 2D canvas: the textures fall back to plain ones.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

let hilliest: GameState | undefined;
/** A map with real hills: the hilliest of the first few seeds. */
function hillyState(): GameState {
  // Searched for once; each caller gets its own copy to change.
  return structuredClone((hilliest ??= findHilliest()));
}
function findHilliest(): GameState {
  let best = createInitialState(1);
  let most = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const s = createInitialState(seed);
    const relief = Math.max(...s.map.heights!) - Math.min(...s.map.heights!);
    if (relief > most) [best, most] = [s, relief];
  }
  return best;
}

describe('the playable ground', () => {
  const s = hillyState();
  const ground = buildGroundMesh(s.map, new THREE.MeshStandardMaterial());

  it('rises and falls with the map’s heights', () => {
    const pos = ground.geometry.attributes.position as THREE.BufferAttribute;
    let span = 0;
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeCloseTo(terrainHeight(s.map, pos.getX(i), pos.getZ(i)), 5);
      span = Math.max(span, Math.abs(pos.getY(i) - pos.getY(0)));
    }
    expect(span).toBeGreaterThan(0.3);
  });

  it('casts and receives shadows, so hills shade the land beside them', () => {
    expect(ground.castShadow).toBe(true);
    expect(ground.receiveShadow).toBe(true);
  });

  it('covers the whole map', () => {
    ground.geometry.computeBoundingBox();
    const box = ground.geometry.boundingBox!;
    expect([box.min.x, box.min.z, box.max.x, box.max.z]).toEqual([0, 0, s.map.width, s.map.height]);
  });

  it('follows a building site levelled after it was built', () => {
    addBuilding(s, 'field', poseFor(s, 'field'));
    updateGroundHeights(ground, s.map);
    const pos = ground.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(terrainHeight(s.map, pos.getX(i), pos.getZ(i)), 5);
  });
});

describe('pointing at the ground', () => {
  const s = hillyState();
  const ground = buildGroundMesh(s.map, new THREE.MeshStandardMaterial());
  ground.updateMatrixWorld(true);

  it('finds the point where a slanted ray meets the slope, not where it would meet flat ground', () => {
    // The highest point of a lattice of samples, seen at a low angle from the south.
    let at = { x: 0, z: 0, y: -Infinity };
    for (let z = 2; z < s.map.height - 2; z++)
      for (let x = 2; x < s.map.width - 2; x++) {
        const y = terrainHeight(s.map, x + 0.5, z + 0.5);
        if (y > at.y) at = { x: x + 0.5, z: z + 0.5, y };
      }
    const target = new THREE.Vector3(at.x, at.y, at.z);
    const eye = new THREE.Vector3(at.x, at.y + 3, at.z + 9);
    const ray = new THREE.Raycaster(eye, target.clone().sub(eye).normalize());
    const [px, pz] = groundPointAt(ray, ground, s.map)!;
    expect(px).toBeCloseTo(at.x, 1);
    expect(pz).toBeCloseTo(at.z, 1);
  });

  it('finds nothing off the map', () => {
    const ray = new THREE.Raycaster(new THREE.Vector3(-5, 10, -5), new THREE.Vector3(0, -1, 0));
    expect(groundPointAt(ray, ground, s.map)).toBeNull();
  });

  it('finds the exact point (floats) where a ray meets the ground', () => {
    const x = 12.37;
    const z = 9.81;
    const top = new THREE.Vector3(x, 30, z);
    const ray = new THREE.Raycaster(top, new THREE.Vector3(0, -1, 0));
    const [px, pz] = groundPointAt(ray, ground, s.map)!;
    expect(px).toBeCloseTo(x, 6);
    expect(pz).toBeCloseTo(z, 6);
  });
});

describe('seating things on the ground', () => {
  it('stands an object on the land under it', () => {
    const s = hillyState();
    const o = new THREE.Object3D();
    o.position.set(5.3, 0, 21.7);
    seat(s.map, o);
    expect(o.position.y).toBeCloseTo(terrainHeight(s.map, 5.3, 21.7));
    seat(s.map, o, 0.1);
    expect(o.position.y).toBeCloseTo(terrainHeight(s.map, 5.3, 21.7) + 0.1);
  });
});

describe('the hills around the map', () => {
  it('follow the land outside and stay under the playable ground inside', () => {
    const s = hillyState();
    const { hills } = buildSurroundings(s.map);
    const pos = hills.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 37) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const inside = x > 0 && z > 0 && x < s.map.width && z < s.map.height;
      if (inside) expect(pos.getY(i)).toBeLessThan(terrainHeight(s.map, x, z));
      else expect(pos.getY(i)).toBeCloseTo(terrainHeight(s.map, x, z), 4); // float32 positions: about 1e-6 per unit of height
    }
  });
});

const lakes: GameState[] = [];
let nextLakeSeed = 1;
/**
 * The first `n` worlds whose map has a lake (some maps have only rivers and creeks). Building a world is the slow part of these tests,
 * so they are kept and shared: read them, never change them.
 */
function lakeWorlds(n: number): GameState[] {
  const size = mapDimensionsFor();
  while (lakes.length < n) {
    const seed = nextLakeSeed++;
    // Most maps have no lake, so ask the map alone before building a whole village on it.
    const map = generateMap(seed, planVillage(seed, size.width, size.height).clearing, terrainStyleFor(seed), size);
    if (map.regions.some((r) => r.kind === 'pond')) lakes.push(createInitialState(seed));
  }
  return lakes.slice(0, n);
}

describe('the lake', () => {
  it('has a water mesh with vertices for every seed', () => {
    for (const s of lakeWorlds(20)) {
      const water = buildPond(s.map).group.getObjectByName('water') as THREE.Mesh;
      expect(water.geometry.getAttribute('position').count).toBeGreaterThan(0);
    }
  }, 60_000);

  it('lies at the water level over the map’s lake polygon', () => {
    for (const s of lakeWorlds(3)) {
      const pond = buildPond(s.map);
      pond.group.updateMatrixWorld(true);
      const water = pond.group.getObjectByName('water')!;
      const p = water.getWorldPosition(new THREE.Vector3());
      expect(p.y).toBeGreaterThanOrEqual(s.map.waterLevel!);
      expect(p.y).toBeLessThan(s.map.waterLevel! + 0.05);
      // The water covers every vertex of the lake polygon, and every lily pad floats inside it.
      const box = new THREE.Box3().setFromObject(water).expandByScalar(1e-4);
      for (const [x, z] of s.map.regions.find((r) => r.kind === 'pond')!.points)
        expect(box.containsPoint(new THREE.Vector3(x, box.min.y, z))).toBe(true);
      for (const pad of pond.group.getObjectByName('pads')!.children) {
        const at = pad.getWorldPosition(new THREE.Vector3());
        expect(inRegion(s.map, 'pond', at.x, at.z)).toBe(true);
      }
    }
  });

  it('puts the jetty on dry land beside the lake vertex nearest the village', () => {
    for (const s of lakeWorlds(20)) {
      const pond = buildPond(s.map);
      pond.group.updateMatrixWorld(true);
      const jetty = pond.group.getObjectByName('jetty')!.getWorldPosition(new THREE.Vector3());
      expect(inRegion(s.map, 'pond', jetty.x, jetty.z)).toBe(false);
      const C = s.map.clearing!;
      const home = [C.x + C.w / 2, C.y + C.h / 2];
      const poly = s.map.regions.find((r) => r.kind === 'pond')!.points;
      const nearest = poly.reduce((a, b) => (Math.hypot(a[0] - home[0], a[1] - home[1]) <= Math.hypot(b[0] - home[0], b[1] - home[1]) ? a : b));
      expect(Math.hypot(jetty.x - nearest[0], jetty.z - nearest[1])).toBeLessThan(0.7);
    }
  }, 60_000);
});

describe('buildings on rolling land', () => {
  it('stand on their levelled site', () => {
    const s = hillyState();
    const pose = poseFor(s, 'field');
    const b = addBuilding(s, 'field', pose, { done: true });
    const g = buildingModel(s, b, { season: 'summer', inhabited: false, festive: false });
    expect(g.position.y).toBeCloseTo(terrainHeight(s.map, pose.x, pose.y));
    expect(g.position).toMatchObject({ x: pose.x, z: pose.y });
  });
});

describe('the lake', () => {
  it('is drawn with the water material and follows the sky', () => {
    const pond = buildPond(lakeWorlds(1)[0].map);
    const water = pond.group.getObjectByName('water') as THREE.Mesh;
    const shader = compile(water.material as THREE.Material);
    expect(shader.fragmentShader).toContain('faluWaves(');
    pond.setSky('#123456');
    expect(shader.uniforms.faluWaterSky.value.getHex()).toBe(0x123456);
  });
});

describe('the lake\'s jetty, boat and lily pads', () => {
  it('receive shadows on every part with a sunlit rim, so the rim stays out of shade', () => {
    const pond = buildPond(lakeWorlds(1)[0].map);
    pond.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.defines && 'FALU_RIM' in m.defines) expect(o.receiveShadow, o.type).toBe(true);
    });
  });
});

describe('the lake surface', () => {
  it('is in the occlusion\'s depth, so its pixels find their own flat surface there and not the lakebed', () => {
    const water = buildPond(lakeWorlds(1)[0].map).group.getObjectByName('water')!;
    expect(water.layers.isEnabled(0)).toBe(true);
  });
});

describe('footingHeight (trees must touch the ground on a slope)', () => {
  it('is never above the land anywhere under the trunk', () => {
    const s = hillyState();
    const r = 0.2;
    for (let x = 2; x < s.map.width - 2; x += 3.7)
      for (let z = 2; z < s.map.height - 2; z += 3.7) {
        const foot = footingHeight(s.map, x, z, r);
        expect(foot).toBeLessThanOrEqual(terrainHeight(s.map, x, z));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          expect(foot).toBeLessThanOrEqual(terrainHeight(s.map, x + Math.cos(a) * r, z + Math.sin(a) * r) + 1e-9);
        }
      }
  });
  it('sinks a planted tree on a slope below the ground at its centre', () => {
    const s = hillyState();
    let steepest = { x: 0, y: 0, drop: 0 };
    for (let x = 2; x < s.map.width - 2; x += 1)
      for (let y = 2; y < s.map.height - 2; y += 1) {
        const drop = terrainHeight(s.map, x, y) - footingHeight(s.map, x, y, 0.2);
        if (drop > steepest.drop) steepest = { x, y, drop };
      }
    expect(steepest.drop).toBeGreaterThan(0.005);
    const node = { id: 1, kind: 'tree' as const, x: steepest.x, y: steepest.y, amount: 1, plantedOn: 0 };
    const tree = plantedModel(0, node, s.map);
    expect(tree.position.y).toBeCloseTo(footingHeight(s.map, steepest.x, steepest.y, 0.2) - 0.02, 6);
  });
});
