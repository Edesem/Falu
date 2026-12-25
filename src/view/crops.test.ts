// @vitest-environment jsdom
import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { boxRound, shapeDistance } from '../sim/fieldShape';
import type { Building } from '../sim/map';
import { pointInObb } from '../sim/geom';
import { field, swayMaterial, wind } from './crops';
import { rimLight } from './rimLight';
import { compile } from './shaderTestUtil';

describe('wheat field', () => {
  it('casts shadows that sway with the wheat', () => {
    const g = new THREE.Group();
    const b = { id: 1, kind: 'field', x: 2, y: 2, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    field(g, b, 'summer', 1);
    const wheat = g.children.find((c) => c instanceof THREE.InstancedMesh && c.castShadow) as THREE.InstancedMesh;
    expect(wheat).toBeDefined();
    expect(wheat.customDepthMaterial).toBeDefined();
    expect(wheat.customDepthMaterial!.onBeforeCompile).not.toBe(THREE.Material.prototype.onBeforeCompile);
    // In the occlusion's depth, so its pixels find a matching depth there.
    expect(wheat.layers.isEnabled(0)).toBe(true);
  });

  it('plants only inside the field box when the field is turned', () => {
    const rot = 0.7;
    const b = { id: 1, kind: 'field', x: 20.3, y: 21.1, rot, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    // Placed as the building model does: at the centre, turned about y the opposite way to the sim's rotation.
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.y);
    g.rotation.y = -b.rot;
    field(g, b, 'summer', 1);
    g.updateMatrixWorld(true);
    const wheat = g.children.find((c) => c instanceof THREE.InstancedMesh && c.castShadow) as THREE.InstancedMesh;
    expect(wheat.count).toBeGreaterThan(100);
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (let i = 0; i < wheat.count; i++) {
      wheat.getMatrixAt(i, m);
      at.setFromMatrixPosition(m).applyMatrix4(wheat.matrixWorld);
      expect(pointInObb([at.x, at.z], b)).toBe(true);
    }
    // Some plants stand beyond the unturned square's reach, so the box really is turned.
    const far = Array.from({ length: wheat.count }, (_, i) => {
      wheat.getMatrixAt(i, m);
      at.setFromMatrixPosition(m).applyMatrix4(wheat.matrixWorld);
      return Math.max(Math.abs(at.x - b.x), Math.abs(at.z - b.y));
    });
    expect(Math.max(...far)).toBeGreaterThan(b.w / 2);
  });
});

describe('field edge flowers', () => {
  it('receive shadows, so their sunlit rim stays out of shade', () => {
    const g = new THREE.Group();
    const b = { id: 1, kind: 'field', x: 2, y: 2, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    field(g, b, 'summer', 1);
    const flowers = g.children.filter((c) => c instanceof THREE.InstancedMesh && !c.castShadow);
    expect(flowers.length).toBeGreaterThan(0);
    for (const f of flowers) expect(f.receiveShadow).toBe(true);
  });
});

describe('sway materials', () => {
  it('sway in the wind and keep the sunlit rim', () => {
    const shader = compile(swayMaterial('test-sway', '#ffffff', 0.1));
    expect(shader.uniforms.uWind).toBe(wind);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
    expect(shader.vertexShader).toContain('uniform float uWind;');
  });
});

/** An L with its upper right taken out, turned a little. */
const L: [number, number][][] = [[[8, 8], [11, 8.5], [10.5, 14], [17, 14], [17, 17], [8, 17]]];
const slope = (x: number, y: number) => 0.2 * x + 0.1 * y;

function drawn(shape = L, rot = 0.3, season: Season = 'summer', fill = 1, ground = slope) {
  const b = { id: 7, kind: 'field', ...boxRound(shape, rot), shape, done: true, progress: 10, required: 10 } as Building;
  const g = new THREE.Group();
  g.position.set(b.x, ground(b.x, b.y), b.y);
  g.rotation.y = -b.rot;
  const world = (x: number, z: number): [number, number] => [b.x + x * Math.cos(rot) - z * Math.sin(rot), b.y + x * Math.sin(rot) + z * Math.cos(rot)];
  field(g, b, season, fill, (x, z) => ground(...world(x, z)) - g.position.y);
  g.updateMatrixWorld(true);
  return g;
}

/** Where every instance (plant, flower) stands in the world. */
function instances(g: THREE.Group, casting = true): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const m = new THREE.Matrix4();
  for (const c of g.children) {
    if (!(c instanceof THREE.InstancedMesh) || c.castShadow !== casting) continue;
    for (let i = 0; i < c.count; i++) {
      c.getMatrixAt(i, m);
      out.push(new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(c.matrixWorld));
    }
  }
  return out;
}

function soilPoints(g: THREE.Group): THREE.Vector3[] {
  const soil = g.children.find((c) => c instanceof THREE.Mesh && !(c instanceof THREE.InstancedMesh)) as THREE.Mesh;
  const p = soil.geometry.getAttribute('position');
  const used = new Set(soil.geometry.index!.array);
  return [...used].map((i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(soil.matrixWorld));
}

describe('a drawn field', () => {
  it('keeps its soil and plants inside the shape and on the ground', () => {
    const g = drawn();
    const soil = soilPoints(g);
    const plants = instances(g);
    expect(plants.length).toBeGreaterThan(1000);
    for (const p of soil) {
      expect(shapeDistance([p.x, p.z], L)).toBeLessThan(0.002);
      expect(p.y - slope(p.x, p.z)).toBeGreaterThan(-0.002);
      expect(p.y - slope(p.x, p.z)).toBeLessThan(0.09);
    }
    for (const p of plants) {
      expect(shapeDistance([p.x, p.z], L)).toBeLessThan(0);
      expect(p.y - slope(p.x, p.z)).toBeCloseTo(0.05, 3);
    }
    // The soil reaches the edges, corner for corner.
    for (const [x, y] of L[0]) expect(Math.min(...soil.map((p) => Math.hypot(p.x - x, p.z - y)))).toBeLessThan(0.12);
  });

  it('does not shuffle the plants already there when it is extended', () => {
    const before: [number, number][][] = [[[10, 10], [13, 10], [13, 13], [10, 13]]];
    const after: [number, number][][] = [[[10, 10], [16, 10], [16, 13], [10, 13]]];
    const key = (p: THREE.Vector3) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`;
    const now = new Set(instances(drawn(after)).map(key));
    const old = instances(drawn(before)).map(key);
    expect(old.filter((k) => now.has(k)).length).toBeGreaterThan(old.length * 0.99);
  });

  it('grows no more plants than the cap, however large', () => {
    const huge: [number, number][][] = [[[0, 0], [30, 0], [30, 20], [0, 20]]];
    const n = instances(drawn(huge)).length;
    expect(n).toBeLessThanOrEqual(24000);
    expect(n).toBeGreaterThan(20000);
  });

  it('has flowers along its edge, stooks after harvest, and only soil in winter or unsown', () => {
    const flowers = instances(drawn(), false);
    expect(flowers.length).toBeGreaterThan(50);
    for (const p of flowers) expect(shapeDistance([p.x, p.z], L)).toBeLessThan(0.01);
    const stooks = drawn(L, 0.3, 'autumn').children.find((c) => c.name === 'stooks') as THREE.InstancedMesh;
    expect(stooks.count).toBeGreaterThan(20);
    const m = new THREE.Matrix4();
    for (let i = 0; i < stooks.count; i++) {
      stooks.getMatrixAt(i, m);
      const p = new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(stooks.matrixWorld);
      expect(shapeDistance([p.x, p.z], L)).toBeLessThan(-0.15);
    }
    expect(drawn(L, 0.3, 'winter').children).toHaveLength(1);
    expect(drawn(L, 0.3, 'summer', 0).children).toHaveLength(1);
    expect(instances(drawn(L, 0.3, 'summer', 0.5)).length).toBeLessThan(instances(drawn()).length * 0.7);
  });
});

describe('a drawn field built again', () => {
  const field3 = (shape = L) => ({ id: 3, kind: 'field', ...boxRound(shape, 0.3), shape, done: true, progress: 1, required: 1 }) as Building;
  const build = (b: Building, season: Season, fill: number, ground = slope) => {
    const g = new THREE.Group();
    field(g, b, season, fill, (x, z) => ground(x, z) - 0);
    return g;
  };
  /** Every number the field is drawn from: the soil's corners and colours, and where each thing stands. */
  const picture = (g: THREE.Group) =>
    g.children.map((c) => {
      if (c instanceof THREE.InstancedMesh) return [c.instanceMatrix.array, c.instanceColor?.array];
      if (c instanceof THREE.Mesh) return [c.geometry.getAttribute('position').array, c.geometry.getAttribute('color').array, c.geometry.index!.array];
      return [c.position.toArray(), c.rotation.y];
    });

  it('looks just as one built for the first time, whatever was built before', () => {
    const b = field3();
    for (const [season, fill] of [['summer', 1], ['autumn', 0.4], ['spring', 0.6], ['winter', 1], ['summer', 0.2], ['autumn', 1]] as const) {
      expect(picture(build(b, season, fill))).toEqual(picture(build(field3(L.map((r) => [...r])), season, fill)));
    }
  });

  it('follows the ground it stands on now', () => {
    const b = field3();
    const flat = soilPoints(build(b, 'summer', 1, () => 0));
    const raised = soilPoints(build(b, 'summer', 1, () => 2));
    raised.forEach((p, i) => expect(p.y - flat[i].y).toBeCloseTo(2, 5));
    for (const p of instances(build(b, 'summer', 1, () => 2))) expect(p.y).toBeCloseTo(2.05, 5);
  });
});

describe('a placed field on a slope', () => {
  it('follows the ground', () => {
    const b = { id: 1, kind: 'field', x: 20, y: 20, rot: 0, w: 3, h: 3, done: true, progress: 10, required: 10 } as Building;
    const g = new THREE.Group();
    field(g, b, 'summer', 1, (x) => 0.3 * x);
    for (const p of soilPoints(g)) expect(p.y - 0.3 * p.x).toBeGreaterThan(-0.002);
    for (const p of instances(g)) expect(p.y - 0.3 * p.x).toBeCloseTo(0.05, 3);
  });
});
