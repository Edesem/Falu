import * as THREE from 'three';
import { WITH_LAKE } from '../sim/testing/lakeGame';
import balance from '../sim/balance.json';
import type { Season } from '../sim/calendar';
import { createInitialState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { GRASS_FAR, GRASS_TILE, Meadow, bindGrassMasks, bladeGeometry, bladeMeanColor, grassBlades, grassDensity, grassDirtyBoxes, grassFeatures, grassKeep, grassMaterial, grassPixelsPerUnit, grassViewHeight, setGrassRenderHeight, setGrassViewHeight } from './grass';
import { CAMERA_FOV, CAMERA_MAX_DISTANCE, START_CAMERA_DISTANCE } from './cameraLimits';
import { compile, declaredUniforms } from './shaderTestUtil';
import { disposeScene } from './disposeScene';
import { isShared } from './materials';
import { rimLight } from './rimLight';
import { wind } from './crops';
import { LOOKS } from './looks';

const G = balance.grass;
const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const s = createInitialState(1, 'x', 'bare', WITH_LAKE);
const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9);
const PX = grassPixelsPerUnit(1080, camera);
const drawn = (m: Meadow) => (m.group.children as THREE.Mesh[]).filter((c) => c.visible).reduce((t, c) => t + (c.geometry as THREE.InstancedBufferGeometry).instanceCount, 0);

describe('blade geometry', () => {
  it('is a tapered strip with two vertices a row and one at the tip', () => {
    for (const segments of [4, 2, 0]) {
      const g = bladeGeometry(segments);
      expect(g.attributes.position.count).toBe((segments + 1) * 2 + 1);
      expect(g.index!.count / 3).toBe(segments * 2 + 1);
    }
  });

  it('runs from the root to a point, narrowing all the way, with no flat triangles', () => {
    const p = bladeGeometry(4).attributes.position;
    let last = Infinity;
    for (let i = 0; i < p.count - 1; i += 2) {
      const w = p.getX(i + 1) - p.getX(i);
      expect(w).toBeGreaterThan(0);
      expect(w).toBeLessThan(last);
      expect(p.getY(i)).toBeLessThan(1);
      last = w;
    }
    expect([p.getX(p.count - 1), p.getY(p.count - 1)]).toEqual([0, 1]);
  });
});

describe('the patch of blades every tile shares', () => {
  const { place, look, count } = grassBlades();

  it('is dense: many times the blades the meadow had before', () => {
    expect(count).toBe(Math.round(G.density * GRASS_TILE * GRASS_TILE));
    expect(G.density).toBeGreaterThanOrEqual(900);
  });

  it('lies inside the tile, ordered by the number each blade is thinned by', () => {
    for (let i = 0; i < count; i++) {
      expect(Math.abs(place[i * 4])).toBeLessThanOrEqual(GRASS_TILE / 2);
      expect(Math.abs(place[i * 4 + 1])).toBeLessThanOrEqual(GRASS_TILE / 2);
      if (i) expect(place[i * 4 + 2]).toBeGreaterThan(place[i * 4 - 2]);
    }
    expect(look.length).toBe(count * 4);
  });

  it('covers the tile evenly however few of its blades are drawn: no bare spots', () => {
    for (const share of [0.05, 0.2, 1]) {
      const n = Math.floor(count * share);
      const cells = new Uint32Array(64);
      for (let i = 0; i < n; i++) {
        const c = (v: number) => Math.min(7, Math.floor((v / GRASS_TILE + 0.5) * 8));
        cells[c(place[i * 4 + 1]) * 8 + c(place[i * 4])]++;
      }
      const mean = n / 64;
      expect(Math.min(...cells)).toBeGreaterThan(mean * 0.55);
      expect(Math.max(...cells)).toBeLessThan(mean * 1.5);
    }
  });
});

describe('thinning with distance', () => {
  it('keeps every blade close up and fewer the smaller a unit looks, never under the floor', () => {
    expect(grassKeep(10000)).toBe(1);
    let last = 1;
    for (let px = 400; px > 1; px *= 0.8) {
      const k = grassKeep(px);
      expect(k).toBeLessThanOrEqual(last);
      expect(k).toBeGreaterThanOrEqual(G.lod.minKeep);
      last = k;
    }
  });

  it('asks for no more blades on a very sharp screen than on a sharp one', () => {
    setGrassViewHeight(2160);
    expect(grassViewHeight()).toBe(G.lod.maxViewHeight);
    setGrassViewHeight(900);
    expect(grassViewHeight()).toBe(900);
    setGrassViewHeight(1080);
  });

  it('draws thick grass at the usual view: hundreds of blades a square unit', () => {
    expect(grassKeep(PX / START_CAMERA_DISTANCE) * G.density).toBeGreaterThan(350);
  });
});

describe('the meadow', () => {
  const m = new Meadow(s);
  m.setLook('summer', 1);

  it('shares one patch of blades between all tiles, so its memory does not grow with the map', () => {
    const buffers = new Set((m.group.children as THREE.Mesh[]).map((c) => c.geometry.getAttribute('faluPlace').array));
    expect(buffers.size).toBe(1);
  });

  it('covers the map and its margin with tiles', () => {
    const box = new THREE.Box3();
    for (const c of m.group.children) box.expandByPoint(c.position);
    expect(box.min.x - GRASS_TILE / 2).toBeLessThanOrEqual(-G.margin);
    expect(box.max.x + GRASS_TILE / 2).toBeGreaterThanOrEqual(s.map.width + G.margin);
    expect(box.max.z + GRASS_TILE / 2).toBeGreaterThanOrEqual(s.map.height + G.margin);
  });

  it('gives each tile its own bounds, high enough for the tallest blade on it', () => {
    for (const c of m.group.children as (THREE.Mesh & { boundingSphere: THREE.Sphere })[]) {
      expect(c.frustumCulled).toBe(true);
      expect(Number.isFinite(c.boundingSphere.center.y)).toBe(true);
      expect(c.boundingSphere.radius).toBeGreaterThan(GRASS_TILE * Math.SQRT1_2);
    }
  });

  it('fits the bounds of its tiles to very hilly land', () => {
    const hilly = createInitialState(1, 'x', 'bare', { terrain: 'hilly' });
    const field = new Meadow(hilly);
    for (const c of field.group.children as (THREE.Mesh & { boundingSphere: THREE.Sphere })[]) {
      const { x, z } = c.position;
      for (const dx of [-2, 0, 2])
        for (const dz of [-2, 0, 2]) {
          // No grass grows past the margin.
          if (x + dx > hilly.map.width + G.margin || z + dz > hilly.map.height + G.margin) continue;
          const spot = new THREE.Vector3(dx, terrainHeight(hilly.map, x + dx, z + dz), dz);
          expect(spot.distanceTo(c.boundingSphere.center)).toBeLessThan(c.boundingSphere.radius);
        }
    }
    field.dispose();
  });

  it('draws fewer, simpler blades on far tiles, and always enough for what the shader keeps', () => {
    m.updateLod(new THREE.Vector3(50, 3, 37), PX);
    for (const c of m.group.children as THREE.Mesh[]) {
      if (!c.visible) continue;
      const d = Math.hypot(Math.max(0, Math.abs(c.position.x - 50) - GRASS_TILE / 2), Math.max(0, Math.abs(c.position.z - 37) - GRASS_TILE / 2)) + 4;
      const g = c.geometry as THREE.InstancedBufferGeometry;
      expect(g.instanceCount).toBeGreaterThanOrEqual(Math.floor(grassKeep(PX / d) * G.density * GRASS_TILE ** 2));
    }
    const near = m.group.children.reduce((a, b) => (Math.hypot(a.position.x - 50, a.position.z - 37) < Math.hypot(b.position.x - 50, b.position.z - 37) ? a : b)) as THREE.Mesh;
    const far = m.group.children[0] as THREE.Mesh;
    expect(near.geometry.attributes.position.count).toBeGreaterThan(far.geometry.attributes.position.count);
  });

  it('draws under a third of the blades with the reduced setting, and a few stalks in winter', () => {
    const look = (season: Season, q: number) => {
      m.setLook(season, q);
      m.updateLod(new THREE.Vector3(50, 10, 37), PX);
      return drawn(m);
    };
    const full = look('summer', 1);
    expect(look('summer', grassDensity('reduced')) / full).toBeLessThan(0.36);
    expect(look('winter', 1) / full).toBeLessThan(0.3);
    m.setLook('summer', 1);
  });

  it('draws grass out to past the farthest the camera goes, and hides what lies beyond', () => {
    expect(GRASS_FAR).toBeGreaterThan(CAMERA_MAX_DISTANCE);
    m.updateLod(new THREE.Vector3(1000, 10, 1000), PX);
    expect(drawn(m)).toBe(0);
  });

  it('changes season without making new tiles', () => {
    const before = [...m.group.children];
    m.setLook('autumn', 1);
    expect(m.group.children).toEqual(before);
    expect((before[0] as THREE.Mesh).material).toBe(grassMaterial('autumn'));
  });

  it('frees its own textures and leaves the shared blades and materials', () => {
    const own = new Meadow(s);
    const freed: string[] = [];
    for (const [k, t] of Object.entries({ land: own.land.land, clear: own.land.clear, bend: own.bend.texture })) t.addEventListener('dispose', () => freed.push(k));
    let shared = 0;
    bladeGeometry(4).addEventListener('dispose', () => shared++);
    disposeScene(own.group);
    own.dispose();
    expect(freed.sort()).toEqual(['bend', 'clear', 'land']);
    expect(shared).toBe(0);
    for (const c of own.group.children as THREE.Mesh[]) expect(isShared(c.geometry)).toBe(true);
  });
});

describe('the reduced setting', () => {
  it('thins the field without widening the blades left past what half the blades would', () => {
    const { uniforms, vertexShader } = compile(grassMaterial('summer'));
    expect(uniforms.faluGrassFar.value.w).toBe(0.5);
    expect(vertexShader).toContain('pow(faluKeep * max(1.0, faluGrassFar.w / faluGrassShare.x), ');
  });
});

describe('meadow flowers', () => {
  it('cost no extra triangles far off: the one-triangle blade is marked, so a flower can turn it into its head', () => {
    const m = new Meadow(s);
    for (const season of SEASONS) {
      m.setLook(season, 1);
      m.updateLod(new THREE.Vector3(50, 30, 37), PX);
      for (const c of m.group.children as THREE.Mesh[]) if (c.visible) expect(c.geometry.attributes.position.count).toBe(3);
    }
    const marks = (segments: number) => [...bladeGeometry(segments).attributes.position.array].filter((_, i) => i % 3 === 2);
    expect(marks(0)).toEqual([1, 1, 1]);
    for (const segments of [1, 3]) expect(new Set(marks(segments))).toEqual(new Set([0]));
    m.dispose();
  });

  it('grow only on blades that are drawn at every distance, so none pops in or out as the camera moves', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    const cut = u.faluGrassBloomCut.value as number;
    // The last share of the kept blades is still growing in, so the flowers stop short of it.
    expect(cut).toBeGreaterThan(0);
    expect(cut).toBeLessThanOrEqual(grassKeep(0.001) * 0.85);
    // The shader picks each blade's bloom chance as its share of those, so a thin season can ask for more than all of them.
    for (const look of Object.values(G.seasons)) expect(look.flower).toBeLessThanOrEqual(cut * look.density);
  });

  it('are picked by the shader only from the blades under that cut', () => {
    const shader = compile(grassMaterial('summer')).vertexShader;
    expect(shader).toMatch(/float faluCut = faluGrassBloomCut \*[^;]*;/);
    expect(shader).toMatch(/float faluBloom = step\(faluPlace\.z, faluCut\) \*[^;]*;/);
  });
});

describe('meadow flowers are not set in a pattern', () => {
  it('each tile moves its flowers its own way, at least as far as they stand apart, without leaving the tile', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    const [nudge, tile] = u.faluGrassFlower.value.toArray();
    const spacing = GRASS_TILE / Math.sqrt(grassBlades().count * (u.faluGrassBloomCut.value as number));
    expect(2 * nudge).toBeGreaterThan(spacing);
    expect(tile).toBe(GRASS_TILE);
    const shader = compile(grassMaterial('summer')).vertexShader;
    expect(shader).toMatch(/vec2 faluNudge = [^;]*faluTile[^;]*;/);
    expect(shader).toMatch(/faluSpot = mod\(faluSpot \+ faluNudge [^;]*faluGrassFlower\.y\)[^;]*;/);
    expect(shader).toMatch(/faluRoot = \(modelMatrix \* vec4\(faluSpot\.x, 0\.0, faluSpot\.y, 1\.0\)\)\.xyz;/);
  });
});

describe('a meadow flower far off has the shape it has close up', () => {
  const u = compile(grassMaterial('summer')).uniforms;
  const [, , farWidth, headFrom] = u.faluGrassFlower.value.toArray();

  it('has a head as wide as the widest part of the near one', () => {
    for (const segments of [1, 3]) {
      const p = bladeGeometry(segments).attributes.position;
      // The rows that make up the head: the shader crowds them up by the square root, and widens those from 0.6.
      let widest = 0;
      for (let i = 0; i < p.count - 1; i += 2) if (Math.sqrt(p.getY(i)) >= 0.6) widest = Math.max(widest, p.getX(i + 1) - p.getX(i));
      const flat = bladeGeometry(0).attributes.position;
      expect((flat.getX(1) - flat.getX(0)) * farWidth).toBeCloseTo(widest * G.flower.headWidth, 5);
    }
  });

  it('points up like the near one, from where the head colour starts', () => {
    const shader = compile(grassMaterial('summer')).vertexShader;
    expect(headFrom).toBeGreaterThan(0.3);
    expect(headFrom).toBeLessThan(0.6);
    // No turning the triangle round: its base stays at the bottom and its tip at the top.
    expect(shader).toMatch(/float faluX = position\.x;/);
    expect(shader).toMatch(/faluY = mix\([^;]*mix\(faluGrassFlower\.w[^;]*, 1\.0, position\.y\), faluFlat\);/);
    expect(shader).toMatch(/vFaluHeadFrom = mix\(0\.62, faluGrassFlower\.w, faluBloom\);/);
  });
});

// The hills past the edge are the ground's own shader, which reads the weight maps mirrored there (#305).
describe('blades past the map edge match the ground they grow from', () => {
  const shader = compile(grassMaterial('summer')).vertexShader;

  it('read the ground\'s maps mirrored, as the ground does', () => {
    expect(shader).toContain('vec2 faluMir = 1.0 - abs(mod(faluUv, 2.0) - 1.0);');
    expect(shader).toContain('texture2D(faluGrassW1, faluMir)');
    expect(shader).toContain('texture2D(faluGrassW2, faluMir)');
  });

  it('take the meadow colour there, with no flat hill colour mixed in', () => {
    expect(shader).toContain('vec3 faluMeadow = faluMeadowTex.rgb;');
    expect(shader).not.toContain('faluGrassHill');
  });

  it('leave the hills\' forest floor bare, as the meadow leaves the woods, while paths and plots fade out past the edge', () => {
    expect(shader).toContain('faluBare *= 1.0 - smoothstep(0.0, 3.0, faluOut);');
    expect(shader).not.toContain('faluOut > 0.0 ? 1.0 : faluOpen');
  });
});

describe('grass material', () => {
  it('hands the shader every uniform it declares, in every season', () => {
    for (const season of SEASONS) {
      const shader = compile(grassMaterial(season));
      for (const u of [...declaredUniforms(shader.vertexShader), ...declaredUniforms(shader.fragmentShader)].filter((n) => n.startsWith('faluGrass') || n === 'uWind')) expect(shader.uniforms[u], u).toBeDefined();
    }
  });

  it('is shared, one program for every season, and lit by the shared sun and wind', () => {
    expect(isShared(grassMaterial('summer'))).toBe(true);
    expect(grassMaterial('summer').customProgramCacheKey()).toBe(grassMaterial('winter').customProgramCacheKey());
    const shader = compile(grassMaterial('summer'));
    expect(shader.uniforms.uWind).toBe(wind);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
  });

  it('takes its masks by reference, so a new path or lifted fog needs no new grass', () => {
    const t = () => new THREE.Texture();
    const w1 = t();
    bindGrassMasks({ w1, w2: t(), fog: t() }, { width: 100, height: 75 });
    expect(compile(grassMaterial('summer')).uniforms.faluGrassW1.value).toBe(w1);
  });

  it('follows the screen size it is told', () => {
    setGrassViewHeight(900);
    setGrassRenderHeight(0);
    const u = compile(grassMaterial('summer')).uniforms;
    expect(u.faluGrassPixels.value.toArray()).toEqual([900, 1]);
  });

  it('is a rich green in spring and summer', () => {
    for (const season of ['spring', 'summer'] as const) {
      const c = bladeMeanColor(season).multiply(new THREE.Color(LOOKS[season].meadow));
      expect(c.g).toBeGreaterThan(c.r);
      expect(c.g).toBeGreaterThan(c.b * 1.5);
    }
  });
});

describe('what makes the grass need redoing', () => {
  it('is buildings, levelled sites and trees and plots, one box for each', () => {
    const f = grassFeatures(s);
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((x) => /^(building|pad|trees|plot):/.test(x.id))).toBe(true);
    expect(grassDirtyBoxes(f, f)).toEqual([]);
    const box = { minX: 1, minY: 1, maxX: 2, maxY: 2 };
    expect(grassDirtyBoxes(f, [...f, { id: 'building:a', hash: '1', box }, { id: 'building:b', hash: '1', box }])).toHaveLength(2);
    expect(grassDirtyBoxes(f, f.slice(1))).toHaveLength(1);
  });
});
