import { WITH_LAKE } from '../sim/testing/lakeGame';
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { createInitialState } from '../sim/state';
import { pointInObb } from '../sim/geom';
import { terrainHeight } from '../sim/terrain';
import {
  bindGrassMasks,
  bladeMeanColor,
  bladeGeometry,
  bladeHeight,
  buildGrass,
  chunkIsFar,
  clampBladeWidth,
  grassCoverage,
  grassDirtyBoxes,
  grassFeatures,
  bladeLeavingScale,
  grassKeepFraction,
  grassKept,
  grassMaterial,
  grassPixelsPerUnit,
  grassReach,
  grassSwitchDistance,
  grassContrastFade,
  grassSwayFade,
  setGrassRenderHeight,
  GRASS_FAR,
  GRASS_SWAY,
  rebuildGrassArea,
  unpackBlade,
  unpackFlags,
  updateGrassLod,
  bladeHalfWidth,
  GRASS_VERTEX_SHAPE,
} from './grass';
import { CAMERA_FOV, CAMERA_MAX_DISTANCE, START_CAMERA_DISTANCE } from './cameraLimits';
import { dirtyRect } from './dirtyRect';
import { LOOKS } from './looks';
import { swayMaterial } from './crops';
import { rimLight } from './rimLight';
import { compile, declaredUniforms } from './shaderTestUtil';
import { disposeScene } from './disposeScene';
import { isShared } from './materials';

const G = balance.grass;
// The dense meadow has over a million blades, so some tests here walk many of them: allow more than the default 5 s on a slow runner.
vi.setConfig({ testTimeout: 30000 });

interface ChunkInfo {
  kind: 'near' | 'far';
  cx: number;
  cy: number;
  count: number;
}
const meshes = (g: THREE.Group, kind: 'near' | 'far' = 'near') => (g.children as THREE.Mesh[]).filter((m) => (m.userData.grass as ChunkInfo).kind === kind);
const countOf = (m: THREE.Mesh) => (m.userData.grass as ChunkInfo).count;
const total = (g: THREE.Group) => meshes(g).reduce((t, m) => t + countOf(m), 0);
const instances = (m: THREE.Mesh) => (m.geometry as THREE.InstancedBufferGeometry).getAttribute('faluInst') as THREE.InstancedBufferAttribute;
const extras = (m: THREE.Mesh) => (m.geometry as THREE.InstancedBufferGeometry).getAttribute('faluInst2') as THREE.InstancedBufferAttribute;
/** The tallest any blade, seed stalk or flower may stand: a hay meadow reaches a villager's chest (a villager is 0.42, src/view/people.ts), seed stalks a little over. */
const CEILING = 0.8;

describe('blade geometry', () => {
  it('has a near blade of 3 folded segments: a centre vertex per row, 10 vertices and 10 triangles, indexed', () => {
    const g = bladeGeometry('near');
    expect(g.getAttribute('position').count).toBe(10);
    expect(g.index!.count / 3).toBe(10);
    const side = Array.from(g.getAttribute('faluSide').array as Float32Array);
    expect(side.filter((v) => v === 0).length).toBe(4);
  });

  it('has a far blade of one triangle', () => {
    const g = bladeGeometry('far');
    expect(g.getAttribute('position').count).toBe(3);
    expect(g.index!.count / 3).toBe(1);
  });

  it('is cached and shared', () => {
    expect(bladeGeometry('near')).toBe(bladeGeometry('near'));
    expect(isShared(bladeGeometry('far'))).toBe(true);
  });

  it('runs faluH from 0 at the root to 1 at the tip, and the width side from -1 to 1', () => {
    for (const lod of ['near', 'far'] as const) {
      const g = bladeGeometry(lod);
      const h = Array.from(g.getAttribute('faluH').array as Float32Array);
      expect(Math.min(...h)).toBe(0);
      expect(Math.max(...h)).toBe(1);
      expect(h.filter((v) => v === 1).length).toBe(1);
      const side = Array.from(g.getAttribute('faluSide').array as Float32Array);
      expect(Math.min(...side)).toBe(-1);
      expect(Math.max(...side)).toBe(1);
    }
  });

  it('gives the far blade the same root width and tip as the near one: it only drops curve segments', () => {
    const root = (lod: 'near' | 'far') => {
      const g = bladeGeometry(lod);
      const p = g.getAttribute('position');
      const h = g.getAttribute('faluH');
      const xs = Array.from({ length: p.count }, (_, i) => (h.getX(i) === 0 ? Math.abs(p.getX(i)) : 0));
      return Math.max(...xs);
    };
    expect(root('far')).toBe(root('near'));
    expect(G).not.toHaveProperty('width.far');
    expect(bladeGeometry('far').getAttribute('position').count).toBeLessThan(bladeGeometry('near').getAttribute('position').count);
  });
});

describe('grass material', () => {
  it('shades each blade from a dark root to a bright tip, in the season colours', () => {
    const shader = compile(grassMaterial('autumn'));
    expect(shader.uniforms.faluGrassRoot.value.toArray()).toEqual(LOOKS.autumn.grass.root);
    expect(shader.uniforms.faluGrassTip.value.toArray()).toEqual(LOOKS.autumn.grass.tip);
    expect(shader.fragmentShader).toContain('mix(faluGrassRoot, faluGrassTip, vFaluH)');
    expect(shader.vertexShader).toContain('vFaluH = ');
  });

  it('glows through when looking towards the sun, with the shared sun uniforms', () => {
    const shader = compile(grassMaterial('summer'));
    expect(shader.uniforms.faluGrassGlow.value).toBe(LOOKS.summer.grass.glow);
    expect(shader.uniforms.faluRimDir).toBe(rimLight.faluRimDir);
    expect(shader.fragmentShader).toContain('faluGrassGlow * faluRimColor');
  });

  it('does not glow where the blade stands in shadow', () => {
    expect(compile(grassMaterial('summer')).fragmentShader).toContain('faluRimColor * faluSunLit');
  });

  it('runs the gradient over each blade\'s own height attribute', () => {
    const shader = compile(grassMaterial('spring'));
    expect(shader.vertexShader).toContain('attribute float faluH;');
    expect(shader.vertexShader).toContain('vFaluH = faluH;');
  });

  it('sways in the wind with the shared wind uniform, gusts keyed to the blade\'s base', () => {
    const shader = compile(grassMaterial('spring'));
    expect(shader.vertexShader).toContain('uniform float uWind;');
    expect(shader.vertexShader).toMatch(/uWind \* 1\.3 \+ faluRoot\.x/);
    expect(shader.uniforms.uWind).toBeDefined();
  });

  it('bends along the blade, turns it toward the camera and rounds its normal across the width', () => {
    const v = compile(grassMaterial('spring')).vertexShader;
    expect(v).toContain('cameraPosition');
    expect(v).toContain('faluSide');
    expect(v).toContain('objectNormal');
  });

  it('samples the fog mask and the ground weights at the blade root, and shrinks the blade away', () => {
    const shader = compile(grassMaterial('summer'));
    expect(shader.vertexShader).toContain('texture2D(faluGrassFog');
    expect(shader.vertexShader).toContain('texture2D(faluGrassW1');
    expect(shader.vertexShader).toContain('texture2D(faluGrassW2');
    expect(shader.vertexShader).toContain('faluKeep');
    for (const n of ['faluGrassFog', 'faluGrassW1', 'faluGrassW2', 'faluGrassMap', 'faluGrassLod']) expect(shader.uniforms[n]).toBeDefined();
  });

  it('hands the shader every uniform it declares', () => {
    const shader = compile(grassMaterial('spring'));
    const ours = declaredUniforms(shader.fragmentShader + shader.vertexShader).filter((n) => n.startsWith('faluGrass') || n === 'uWind');
    expect(ours.length).toBeGreaterThan(8);
    for (const n of ours) expect(shader.uniforms[n]).toBeDefined();
  });

  it('takes its blade sizes from the balance numbers for the season', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const u = compile(grassMaterial(season)).uniforms.faluGrassSize.value as THREE.Vector4;
      const s = G.seasons[season];
      expect(u.toArray()).toEqual([s.pasture[0], s.pasture[1], s.tall[0], s.tall[1]]);
    }
  });

  it('compiles its own program, apart from the other swaying plants', () => {
    const plain = grassMaterial('spring').customProgramCacheKey();
    expect(plain).toContain('grass|');
    expect(plain).toContain(`sway${GRASS_SWAY}`);
    expect(plain).toContain('rim|');
  });

  it('leaves the shared sway materials alone', () => {
    const grass = grassMaterial('winter');
    const sway = swayMaterial('grass-winter', '#ffffff', GRASS_SWAY);
    expect(sway).not.toBe(grass);
    expect(sway.vertexColors).toBe(true);
    expect(compile(sway).fragmentShader).not.toContain('faluGrassRoot');
  });

  it('takes its mask thresholds and tints from the balance numbers', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    expect((u.faluGrassMask.value as THREE.Vector4).toArray()).toEqual([G.mask.bare[0], G.mask.bare[1], G.mask.wood[0], G.mask.wood[1]]);
    expect((u.faluGrassMask2.value as THREE.Vector4).toArray()).toEqual([G.mask.fog[0], G.mask.fog[1], G.hill.reach, G.hill.mix]);
    expect((u.faluGrassShade.value as number)).toBe(G.look.shade);
    expect(u.faluGrassDry.value.toArray()).toEqual(new THREE.Color().setRGB(...(G.straw as [number, number, number]), THREE.SRGBColorSpace).toArray());
  });

  it('is shared, and shared by every chunk', () => {
    expect(isShared(grassMaterial('summer'))).toBe(true);
    const g = buildGrass(createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' }), 'summer');
    for (const m of g.children as THREE.Mesh[]) expect(m.material).toBe(grassMaterial('summer'));
  });
});

describe('grass masks', () => {
  it('are bound once for every season, so a path or a lifted fog needs no new grass', () => {
    const w1 = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const w2 = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const fog = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat);
    bindGrassMasks({ w1, w2, fog }, { width: 100, height: 75 });
    for (const season of ['spring', 'winter'] as const) {
      const u = compile(grassMaterial(season)).uniforms;
      expect(u.faluGrassW1.value).toBe(w1);
      expect(u.faluGrassW2.value).toBe(w2);
      expect(u.faluGrassFog.value).toBe(fog);
      expect((u.faluGrassMap.value as THREE.Vector2).toArray()).toEqual([100, 75]);
    }
  });
});

describe('grass chunks', () => {
  const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
  const group = buildGrass(s, 'summer');

  it('are plain meshes with one vec4 per blade, and no instance matrices or colours', () => {
    const near = meshes(group);
    expect(near.length).toBeGreaterThan(50);
    for (const m of near) {
      expect((m as unknown as THREE.InstancedMesh).isInstancedMesh).toBeFalsy();
      const geometry = m.geometry as THREE.InstancedBufferGeometry;
      expect(geometry.isInstancedBufferGeometry).toBe(true);
      const a = instances(m);
      expect(a.isInstancedBufferAttribute).toBe(true);
      expect(a.itemSize).toBe(4);
      expect(a.count).toBe(countOf(m));
      expect(geometry.getAttribute('instanceMatrix')).toBeUndefined();
      expect(geometry.getAttribute('instanceColor')).toBeUndefined();
    }
  });

  it('have a finite bounding sphere over their own area only', () => {
    const size = G.chunk;
    for (const kind of ['near', 'far'] as const)
      for (const m of meshes(group, kind)) {
        const { cx, cy } = m.userData.grass as ChunkInfo;
        const sphere = m.geometry.boundingSphere!;
        expect(Number.isFinite(sphere.radius)).toBe(true);
        // Sits on its chunk's footprint ...
        const x0 = -G.margin + cx * size;
        const z0 = -G.margin + cy * size;
        expect(sphere.center.x).toBeGreaterThanOrEqual(x0);
        expect(sphere.center.x).toBeLessThanOrEqual(x0 + size);
        expect(sphere.center.z).toBeGreaterThanOrEqual(z0);
        expect(sphere.center.z).toBeLessThanOrEqual(z0 + size);
        // ... and is no bigger than the chunk plus the blades' full reach.
        expect(sphere.radius).toBeLessThan((size * Math.SQRT2) / 2 + 3);
        // Every blade lies inside it.
        const a = instances(m);
        for (let i = 0; i < a.count; i += 7) expect(Math.hypot(a.getX(i) - sphere.center.x, a.getZ(i) - sphere.center.z)).toBeLessThanOrEqual(sphere.radius);
      }
  });

  it('hold every vertex of every blade at full height, lean and sway inside the bounding sphere and box (#302)', () => {
    const tilt = G.look.lean * 1.3 + GRASS_SWAY * 1.1 + G.wave.strength;
    for (const kind of ['near', 'far'] as const)
      for (const m of meshes(group, kind)) {
        const sphere = m.geometry.boundingSphere!;
        const box = m.geometry.boundingBox!;
        const a = instances(m);
        const e = extras(m);
        const p = new THREE.Vector3();
        let outside = 0;
        for (let i = 0; i < a.count; i++) {
          const h = bladeHeight('summer', unpackBlade(a.getW(i)), unpackFlags(e.getZ(i)).kind);
          // The worst case of the blade's tip: straight up the full height, and over to every side by the lean and sway.
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) {
            p.set(a.getX(i) + dx * h * tilt, a.getY(i) + h, a.getZ(i) + dz * h * tilt);
            if (!sphere.containsPoint(p) || !box.containsPoint(p)) outside++;
          }
        }
        expect(outside, m.name).toBe(0);
      }
  });

  it('are frustum culled and draw nothing under shadow', () => {
    for (const m of group.children as THREE.Mesh[]) {
      expect(m.frustumCulled).toBe(true);
      expect(m.receiveShadow).toBe(true);
      expect(m.castShadow).toBe(false);
    }
  });

  it('keep off buildings', () => {
    const b = s.buildings[0];
    expect(b).toBeDefined();
    for (const m of meshes(group)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i += 3) expect(pointInObb([a.getX(i), a.getZ(i)], b)).toBe(false);
    }
  });

  it('lie on the land, even a blade of a clump that spills over the edge of its cell', () => {
    const s2 = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const g2 = buildGrass(s2, 'summer');
    const errs: number[] = [];
    for (const m of meshes(g2)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i += 3) errs.push(Math.abs(a.getY(i) + 0.02 - terrainHeight(s2.map, a.getX(i), a.getZ(i))));
    }
    errs.sort((x, y) => x - y);
    // The 1-unit lattice cannot follow the steepest edges of a levelled building site, so judge the bulk, not the worst blade.
    expect(errs[Math.floor(errs.length * 0.99)]).toBeLessThan(0.02);
    expect(errs[Math.floor(errs.length * 0.5)]).toBeLessThan(0.002);
  });

  it('lie on the land', () => {
    for (const m of meshes(group).slice(0, 20)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i += 50) expect(a.getY(i)).toBeGreaterThan(-5);
    }
  });
});

describe('grass density', () => {
  const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
  const summer = buildGrass(s, 'summer');
  const per = (g: THREE.Group) => meshes(g).map(countOf).filter((c) => c > 0);

  it('is thicker in lush areas than in dry ones', () => {
    const counts = per(summer).sort((a, b) => a - b);
    expect(counts[counts.length - 1]).toBeGreaterThan(counts[Math.floor(counts.length * 0.1)] * 1.4);
  });

  it('follows the balance numbers: blades per unit squared on the thickest chunk', () => {
    const area = G.chunk * G.chunk;
    const peak = Math.max(...per(summer)) / area;
    const ceiling = G.density.base + G.density.lushGain * (G.density.lushMax - G.density.lushFrom);
    expect(peak).toBeLessThanOrEqual(ceiling * G.seasons.summer.density * 1.01);
    expect(peak).toBeGreaterThan(G.density.base * G.seasons.summer.density);
  });

  it('is a wall of grass with no bare ground: dense in every chunk of an empty map, lush or dry', () => {
    // Nothing built and no trees, so the start village's buildings and woods do not decide the result.
    const empty = structuredClone(s);
    empty.buildings = [];
    empty.nodes = [];
    empty.plots = [];
    const area = G.chunk * G.chunk;
    const inside = meshes(buildGrass(empty, 'summer'))
      .filter((m) => {
        const c = m.userData.grass as ChunkInfo & { minX: number; maxX: number; minZ: number; maxZ: number };
        return c.minX >= 0 && c.maxX <= empty.map.width && c.minZ >= 0 && c.maxZ <= empty.map.height;
      })
      .map((m) => countOf(m) / area)
      .sort((a, b) => a - b);
    expect(inside.length).toBeGreaterThan(30);
    expect(inside[Math.floor(inside.length * 0.1)]).toBeGreaterThanOrEqual(0.8 * G.density.base * G.seasons.summer.density);
  });

  it('keeps nearly all blades at the starting and the farthest zoom', () => {
    const cam = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 0.1, 400);
    const ppu = grassPixelsPerUnit(720, cam);
    expect(grassKeepFraction(ppu / START_CAMERA_DISTANCE)).toBeGreaterThanOrEqual(0.95);
    expect(grassKeepFraction(ppu / CAMERA_MAX_DISTANCE)).toBeGreaterThanOrEqual(0.7);
  });

  it('is far thinner in winter than in summer', () => {
    const winter = buildGrass(s, 'winter');
    expect(total(winter)).toBeLessThan(total(summer) * 0.25);
    expect(total(winter)).toBeGreaterThan(0);
  });

  it('is halved by the reduced setting', () => {
    const reduced = buildGrass(s, 'summer', G.reducedDensity);
    const ratio = total(reduced) / total(summer);
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.55);
  });

  it('gives the far mesh the very same blades: one shared buffer, cut only where the per-blade threshold removes them anyway', () => {
    const near = meshes(summer).find((m) => countOf(m) > 100)!;
    const info = near.userData.grass as ChunkInfo;
    const far = meshes(summer, 'far').find((m) => (m.userData.grass as ChunkInfo).cx === info.cx && (m.userData.grass as ChunkInfo).cy === info.cy)!;
    expect(instances(far)).toBe(instances(near));
    expect(extras(far)).toBe(extras(near));
    const nearCount = (near.geometry as THREE.InstancedBufferGeometry).instanceCount;
    const farCount = (far.geometry as THREE.InstancedBufferGeometry).instanceCount;
    expect(nearCount).toBe(countOf(near));
    expect(farCount).toBeLessThanOrEqual(nearCount);
    // Every blade the shader could keep on a far chunk is drawn; every blade left out has a threshold above the cut.
    const cut = grassKeepFraction(G.lod.segmentPx / (1 - G.lod.hysteresis));
    const e = extras(near);
    for (let i = 0; i < nearCount; i++) {
      if (i < farCount) continue;
      expect(e.getX(i)).toBeGreaterThanOrEqual(cut - 1e-9);
    }
    for (let i = 0; i < farCount - 1; i++) expect(e.getX(i)).toBeLessThanOrEqual(cut + 1 / 256 + 1e-9);
  });

  it('stores each chunk\'s blades in ascending order of their thinning number, so a prefix is a stable thinning', () => {
    for (const m of meshes(summer).slice(0, 30)) {
      const e = extras(m);
      let last = -1;
      for (let i = 0; i < e.count; i++) {
        expect(e.getX(i)).toBeGreaterThanOrEqual(0);
        expect(e.getX(i)).toBeLessThan(1);
        // Ordered by the 1/256 bucket (a counting sort), so within a bucket the numbers are free.
        expect(Math.floor(e.getX(i) * 256)).toBeGreaterThanOrEqual(last);
        last = Math.floor(e.getX(i) * 256);
      }
    }
  });
});

describe('grass heights', () => {
  const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
  const tallest = (season: 'spring' | 'summer') => {
    let best = 0;
    for (const m of meshes(buildGrass(s, season))) {
      const a = instances(m);
      for (let i = 0; i < a.count; i++) {
        const b = unpackBlade(a.getW(i));
        if (b.tall) best = Math.max(best, bladeHeight(season, b));
      }
    }
    return best;
  };

  it('is tallest in summer, from the balance numbers', () => {
    const summer = tallest('summer');
    expect(summer).toBeGreaterThan(tallest('spring'));
    expect(summer).toBeLessThanOrEqual(G.seasons.summer.tall[1] + 1e-6);
    expect(summer).toBeGreaterThan(G.seasons.summer.tall[1] * 0.9);
  });

  it('stands tall in spring and summer, at a realistic scale next to a villager: pasture about ankle high, hay up to the shin', () => {
    expect(G.seasons.summer.pasture[0]).toBeGreaterThanOrEqual(0.03);
    expect(G.seasons.summer.pasture[1]).toBeGreaterThanOrEqual(0.05);
    expect(G.seasons.summer.tall[0]).toBeGreaterThanOrEqual(0.05);
    expect(G.seasons.summer.tall[1]).toBeGreaterThanOrEqual(0.09);
    expect(G.seasons.spring.pasture[0]).toBeGreaterThanOrEqual(0.02);
    expect(G.seasons.spring.tall[1]).toBeGreaterThanOrEqual(0.06);
    // Autumn and winter stay lower than summer.
    expect(G.seasons.autumn.tall[1]).toBeLessThan(G.seasons.summer.tall[1]);
    expect(G.seasons.winter.tall[1]).toBeLessThan(G.seasons.autumn.tall[1]);
  });

  it('leaves no short, bare-looking patches: the pasture grass is nearly as tall as the hay meadow\'s lowest blades', () => {
    for (const season of ['spring', 'summer'] as const) {
      const g = G.seasons[season];
      expect(g.pasture[1], season).toBeGreaterThanOrEqual(g.tall[0] * 0.9);
      expect(g.pasture[0], season).toBeGreaterThanOrEqual(g.tall[0] * 0.55);
    }
  });

  it('has a ceiling no season\'s tallest blade, seed stalk or flower can pass, from the numbers alone', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const g = G.seasons[season];
      const tallest = Math.max(g.tall[1], g.tall[1] * G.seedHead.height[1], g.pasture[1], g.pasture[1] * G.flower.height[1]);
      expect(tallest, season).toBeLessThan(CEILING);
    }
  });

  it('steps gently between seasons: autumn grass is at least half as tall as summer\'s, and spring at least half as tall as summer\'s', () => {
    expect(G.seasons.autumn.tall[1]).toBeGreaterThanOrEqual(G.seasons.summer.tall[1] * 0.5);
    expect(G.seasons.autumn.pasture[1]).toBeGreaterThanOrEqual(G.seasons.summer.pasture[1] * 0.5);
    expect(G.seasons.spring.tall[1]).toBeGreaterThanOrEqual(G.seasons.summer.tall[1] * 0.5);
  });

  it('never grows a blade, seed stalk or flower past a sensible ceiling, in any season', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const g = buildGrass(s, season);
      let tallest = 0;
      for (const m of meshes(g)) {
        const a = instances(m);
        const e = extras(m);
        for (let i = 0; i < a.count; i++) tallest = Math.max(tallest, bladeHeight(season, unpackBlade(a.getW(i)), unpackFlags(e.getZ(i)).kind));
      }
      expect(tallest).toBeGreaterThan(0);
      expect(tallest, season).toBeLessThan(CEILING);
    }
  });

  it('keeps a high aspect ratio: a blade is 1:15 to 1:40 as wide as it is tall', () => {
    expect(G.width.aspect).toBeGreaterThanOrEqual(15);
    expect(G.width.aspect).toBeLessThanOrEqual(40);
  });

  it('has tall blades only where it is lush, and none in winter', () => {
    const winter = buildGrass(s, 'winter');
    for (const m of meshes(winter)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i++) expect(unpackBlade(a.getW(i)).tall).toBe(false);
    }
    const g = buildGrass(s, 'summer');
    const share = meshes(g).map((m) => {
      const a = instances(m);
      let tall = 0;
      for (let i = 0; i < a.count; i++) if (unpackBlade(a.getW(i)).tall) tall++;
      return tall / Math.max(1, a.count);
    });
    expect(Math.max(...share)).toBeGreaterThan(0.5);
    expect(Math.min(...share)).toBeLessThan(0.1);
  });

  it('keeps pasture grass short', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const)
      expect(bladeHeight(season, { rotation: 0, fraction: 1, tall: false })).toBe(G.seasons[season].pasture[1]);
  });

  it('packs the rotation, the height fraction and the type into one float exactly', () => {
    const b = unpackBlade(4194304 + 5 * 2048 + 7);
    expect(b.tall).toBe(true);
    expect(b.rotation).toBeCloseTo((5 / 2048) * Math.PI * 2, 6);
    expect(b.fraction).toBeCloseTo(7 / 2047, 6);
  });
});

describe('grass thinning by projected size', () => {
  const sizes = [400, 300, 200, 150, 100, 70, 50, 35, 25, 18, 12, 8, 5];

  it('keeps a smaller share of the blades the smaller a unit looks on screen, never below the floor', () => {
    let last = 2;
    for (const px of sizes) {
      const k = grassKeepFraction(px);
      expect(k).toBeLessThanOrEqual(last);
      expect(k).toBeGreaterThanOrEqual(G.keep.min);
      expect(k).toBeLessThanOrEqual(1);
      last = k;
    }
    expect(grassKeepFraction(1e6)).toBe(1);
    expect(grassKeepFraction(0.001)).toBe(G.keep.min);
  });

  it('is stable: a blade kept at one distance is kept at every nearer one, for every blade', () => {
    for (let r = 0; r < 1; r += 0.01) {
      let keptBefore = false;
      // From far (small px) to near (large px): once kept, always kept.
      for (const px of [...sizes].reverse()) {
        const kept = grassKept(px, r);
        if (keptBefore) expect(kept, `blade ${r} at ${px}`).toBe(true);
        keptBefore = keptBefore || kept;
      }
    }
  });

  it('keeps coverage constant: kept share times the half width the shader draws stays at 1 across the distance range', () => {
    for (const px of [...sizes, 5]) expect(grassCoverage(px)).toBeCloseTo(1, 6);
  });

  it('draws the same half width in the shader as its TypeScript mirror, widening kept blades by 1 / keep', () => {
    expect(GRASS_VERTEX_SHAPE).toContain('float faluHalf = faluH0 / (2.0 * faluGrassAspect) / faluKeepF * faluS;');
    expect(bladeHalfWidth(0.4, 0.5, 1)).toBeCloseTo(0.4 / (2 * G.width.aspect) / 0.5, 9);
    expect(bladeHalfWidth(0.4, 1, 0.5)).toBeCloseTo(0.4 / (2 * G.width.aspect) * 0.5, 9);
  });

  it('shrinks only a blade that is on its way out: every blade is full size while nothing is being thinned', () => {
    // Close up the whole field is kept: no blade is stunted, whatever its thinning number.
    for (let thin = 0; thin < 1; thin += 0.01) expect(bladeLeavingScale(1, thin)).toBe(1);
    // As the share kept falls, the blades just under the threshold shrink (never to a point), the rest stay full size.
    const keep = 0.7;
    expect(bladeLeavingScale(keep, keep - 0.001)).toBeLessThan(0.7);
    expect(bladeLeavingScale(keep, keep - 0.001)).toBeGreaterThanOrEqual(0.5);
    expect(bladeLeavingScale(keep, 0.1)).toBe(1);
    // Continuous in the share kept: a blade does not jump in size as the camera crosses full density.
    expect(Math.abs(bladeLeavingScale(0.999, 0.99) - bladeLeavingScale(1, 0.99))).toBeLessThan(0.05);
  });

  it('clamps a blade to a minimum width on screen and leaves a near blade alone', () => {
    const half = 0.003;
    expect(clampBladeWidth(half, 400).half).toBe(half);
    expect(clampBladeWidth(half, 400).widened).toBe(0);
    for (const px of [30, 10, 2]) {
      const c = clampBladeWidth(half, px);
      expect(c.half * 2 * px).toBeGreaterThanOrEqual(G.pixel.minWidth - 1e-9);
      expect(c.half).toBeGreaterThanOrEqual(half);
      expect(c.widened).toBeGreaterThan(0);
      expect(c.widened).toBeLessThanOrEqual(1);
    }
  });

  it('turns pixels per unit into the same number whatever the window: height times the projection', () => {
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 400);
    expect(grassPixelsPerUnit(720, cam)).toBeCloseTo(720 / (2 * Math.tan((21 * Math.PI) / 180)), 3);
    expect(grassPixelsPerUnit(1440, cam)).toBeCloseTo(grassPixelsPerUnit(720, cam) * 2, 3);
  });
});

describe('grass level of detail', () => {
  it('draws grass right out to beyond the camera\'s farthest distance, from one shared constant', () => {
    expect(GRASS_FAR).toBeGreaterThanOrEqual(CAMERA_MAX_DISTANCE + 20);
    expect(CAMERA_MAX_DISTANCE).toBe(45);
  });

  it('switches segment count at a distance that follows the pixels per unit, not a fixed distance', () => {
    expect(grassSwitchDistance(1000)).toBeCloseTo(1000 / G.lod.segmentPx, 6);
    expect(grassSwitchDistance(2000)).toBeCloseTo(2 * grassSwitchDistance(1000), 6);
  });

  it('has hysteresis: a chunk does not flip back for distance changes smaller than the margin', () => {
    const T = 20;
    const h = G.lod.hysteresis;
    // Walk out across the threshold and back, in small steps inside the band: no flip at all.
    let far = false;
    let flips = 0;
    for (const f of [0.9, 0.95, 1.0, 1.05, 1.0, 0.95, 0.9, 0.95, 1.0]) {
      const next = chunkIsFar(far, T * f, T);
      if (next !== far) flips++;
      far = next;
    }
    expect(flips).toBe(0);
    // Past the margin it goes far, and it stays far until it comes a margin inside the threshold.
    far = chunkIsFar(false, T * (1 + h) + 0.01, T);
    expect(far).toBe(true);
    expect(chunkIsFar(true, T * (1 - h) + 0.01, T)).toBe(true);
    expect(chunkIsFar(true, T * (1 - h) - 0.01, T)).toBe(false);
    expect(chunkIsFar(false, T * (1 + h) - 0.01, T)).toBe(false);
  });

  it('shows each chunk\'s near or far mesh with hysteresis, hides those past the far limit, and allocates nothing', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const g = buildGrass(s, 'summer');
    const cam = new THREE.Vector3(s.map.width / 2, 12, s.map.height / 2);
    const px = 900;
    updateGrassLod(g, cam, px);
    const visible = (kind: 'near' | 'far') => meshes(g, kind).filter((m) => m.visible).length;
    expect(visible('near')).toBeGreaterThan(0);
    expect(visible('far')).toBeGreaterThan(0);
    // Exactly one mesh of each chunk is drawn.
    const chunks = new Map<string, number>();
    for (const m of g.children as THREE.Mesh[]) if (m.visible) chunks.set(`${(m.userData.grass as ChunkInfo).cx},${(m.userData.grass as ChunkInfo).cy}`, (chunks.get(`${(m.userData.grass as ChunkInfo).cx},${(m.userData.grass as ChunkInfo).cy}`) ?? 0) + 1);
    for (const n of chunks.values()) expect(n).toBe(1);
    // Far above the limit: all hidden.
    updateGrassLod(g, new THREE.Vector3(50, GRASS_FAR + 400, 40), px);
    expect(visible('near') + visible('far')).toBe(0);
    // Close to the ground: only near chunks around, and the same camera twice gives the same picture.
    updateGrassLod(g, new THREE.Vector3(50, 1, 40), px);
    const before = (g.children as THREE.Mesh[]).map((m) => m.visible);
    updateGrassLod(g, new THREE.Vector3(50, 1, 40), px);
    expect((g.children as THREE.Mesh[]).map((m) => m.visible)).toEqual(before);
    // Nudging the camera by less than the margin flips no chunk.
    updateGrassLod(g, new THREE.Vector3(50.2, 1, 40), px);
    expect((g.children as THREE.Mesh[]).map((m) => m.visible)).toEqual(before);
  });

  it('draws only the blades of a chunk its distance can keep: fewer the farther it is, never one that would be seen missing', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const g = buildGrass(s, 'summer');
    const px = 900;
    const counts = (cam: THREE.Vector3) => {
      updateGrassLod(g, cam, px);
      return new Map((g.children as THREE.Mesh[]).filter((m) => m.visible).map((m) => [m.name.replace(/-(near|far)$/, ''), { name: m.name, count: (m.geometry as THREE.InstancedBufferGeometry).instanceCount }]));
    };
    const here = counts(new THREE.Vector3(s.map.width / 2, 14, s.map.height / 2));
    const there = counts(new THREE.Vector3(s.map.width / 2, 40, s.map.height / 2));
    let fewer = 0;
    for (const [name, now] of there) {
      const m = (g.children as THREE.Mesh[]).find((c) => c.name === now.name)!;
      const a = now.count;
      const b = here.get(name);
      if (!b) continue;
      const before = b.count;
      expect(a).toBeLessThanOrEqual(before);
      if (a < before && m.name.endsWith('far') && b.name.endsWith('far')) fewer++;
      // Every blade left out is one the threshold removes at the chunk's nearest distance.
      const info = m.userData.grass as ChunkInfo & { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
      const cam = new THREE.Vector3(s.map.width / 2, 40, s.map.height / 2);
      const d = Math.hypot(Math.max(info.minX - cam.x, 0, cam.x - info.maxX), Math.max(info.minY - cam.y, 0, cam.y - info.maxY), Math.max(info.minZ - cam.z, 0, cam.z - info.maxZ));
      const keep = grassKeepFraction(px / Math.max(d - 0.3, 0.5));
      const e = extras(m);
      for (let i = a; i < Math.min(e.count, a + 5); i++) expect(e.getX(i)).toBeGreaterThanOrEqual(keep - 1 / 256 - 1e-9);
    }
    expect(fewer).toBeGreaterThan(0);
  });

  it('shows no blade fully hidden at the camera\'s farthest distance: every chunk within the limit is drawn', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const g = buildGrass(s, 'summer');
    const cx = s.map.width / 2;
    const cz = s.map.height / 2;
    // A camera at max distance from a target at the map centre, looking down at 45 degrees.
    const cam = new THREE.Vector3(cx, CAMERA_MAX_DISTANCE * 0.7, cz + CAMERA_MAX_DISTANCE * 0.7);
    updateGrassLod(g, cam, 900);
    const drawn = new Set<string>();
    for (const m of g.children as THREE.Mesh[]) if (m.visible) drawn.add(`${(m.userData.grass as ChunkInfo).cx},${(m.userData.grass as ChunkInfo).cy}`);
    for (const m of g.children as THREE.Mesh[]) {
      const c = m.userData.grass as ChunkInfo & { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };
      const dx = Math.max(c.minX - cam.x, 0, cam.x - c.maxX);
      const dz = Math.max(c.minZ - cam.z, 0, cam.z - c.maxZ);
      if (Math.hypot(dx, cam.y, dz) < CAMERA_MAX_DISTANCE + 10) expect(drawn.has(`${c.cx},${c.cy}`), `${c.cx},${c.cy}`).toBe(true);
    }
    const anyVisible = (g.children as THREE.Mesh[]).filter((m) => m.visible).length;
    expect(anyVisible).toBeGreaterThan(meshes(g).length * 0.8);
  });
});

describe('rebuilding part of the grass', () => {
  it('redoes only the chunks under a changed area, so a new building clears its own grass', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const g = buildGrass(s, 'summer');
    const b = s.buildings[0];
    const before = new Map((g.children as THREE.Mesh[]).map((m) => [m.name, m]));
    const spot = { x: b.x + 4, y: b.y + 4 };
    const house = { ...b, id: 9999, x: spot.x, y: spot.y, rot: 0 };
    s.buildings.push(house);
    rebuildGrassArea(g, s, 'summer', 1, [{ minX: spot.x - 2, minY: spot.y - 2, maxX: spot.x + 2, maxY: spot.y + 2 }]);
    const after = new Map((g.children as THREE.Mesh[]).map((m) => [m.name, m]));
    expect(after.size).toBe(before.size);
    let redone = 0;
    for (const [name, m] of after) if (before.get(name) !== m) redone++;
    expect(redone).toBeGreaterThan(0);
    expect(redone).toBeLessThan(before.size / 4);
    for (const m of meshes(g)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i += 3) expect(pointInObb([a.getX(i), a.getZ(i)], house)).toBe(false);
    }
  });
});

describe('what makes the grass need redoing', () => {
  it('is buildings, levelled sites and trees: not paths, plots or the season', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const before = grassFeatures(s);
    expect(before.length).toBeGreaterThan(0);
    s.map.paths.push({ id: 999, points: [[2, 2], [9, 5]], width: balance.paths.width });
    expect(dirtyRect(before, grassFeatures(s))).toBeNull();
    const b = s.buildings[0];
    s.buildings.push({ ...b, id: 9998, x: b.x + 5, y: b.y + 5 });
    const rect = dirtyRect(before, grassFeatures(s))!;
    expect(rect).not.toBeNull();
    expect(rect.minX).toBeLessThan(b.x + 5);
    expect(rect.maxX).toBeGreaterThan(b.x + 5);
    const tree = s.nodes.findIndex((n) => n.kind === 'tree');
    const mid = grassFeatures(s);
    s.nodes.splice(tree, 1);
    expect(dirtyRect(mid, grassFeatures(s))).not.toBeNull();
  });
});

describe('what makes the grass need redoing: plots and distant changes', () => {
  it('includes plots, whose edges grow tall grass', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const before = grassFeatures(s);
    expect(before.some((f) => f.id.startsWith('plot:'))).toBe(true);
    const p = s.plots[0];
    s.plots.push({ ...p, id: 7777, x: p.x + 6, y: p.y + 6 });
    expect(dirtyRect(before, grassFeatures(s))).not.toBeNull();
    s.plots.pop();
    s.plots.shift();
    expect(dirtyRect(before, grassFeatures(s))).not.toBeNull();
  });

  it('gives one box per changed thing, so two far-apart changes do not redo the map between them', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const before = grassFeatures(s);
    const b = s.buildings[0];
    s.buildings.push({ ...b, id: 9001, x: 8, y: 8 });
    s.buildings.push({ ...b, id: 9002, x: s.map.width - 8, y: s.map.height - 8 });
    const boxes = grassDirtyBoxes(before, grassFeatures(s));
    expect(boxes.length).toBe(2);
    expect(boxes.every((x) => x.maxX - x.minX < 20)).toBe(true);
    expect(grassDirtyBoxes(before, before)).toEqual([]);
    const g = buildGrass(s, 'summer');
    const kept = new Map((g.children as THREE.Mesh[]).map((m) => [m.name, m]));
    rebuildGrassArea(g, s, 'summer', 1, boxes);
    let redone = 0;
    for (const m of g.children as THREE.Mesh[]) if (kept.get(m.name) !== m) redone++;
    expect(redone).toBeGreaterThan(0);
    expect(redone).toBeLessThan(kept.size / 3);
  });
});

describe('building the grass', () => {
  it('takes far less than the old per-tuft loop on the starting map: well under a microsecond a blade', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    buildGrass(s, 'summer');
    const t = performance.now();
    const g = buildGrass(s, 'summer');
    const ms = performance.now() - t;
    // About 0.16 microseconds a blade on a normal machine (the dense meadow takes ~190 ms); the old per-tuft loop took ~250 ms for a
    // fraction of the blades. Per blade, so a density change does not need a new bound; loose so a loaded machine does not flake.
    expect(ms / total(g)).toBeLessThan(0.0008);
  });

  it('is the same grass every time for a game', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const a = instances(meshes(buildGrass(s, 'summer'))[5]);
    const b = instances(meshes(buildGrass(s, 'summer'))[5]);
    expect(Array.from(a.array)).toEqual(Array.from(b.array));
  });
});

describe('disposing the grass', () => {
  it('gives each chunk its own copy of the blade attributes, so freeing one leaves the others\' buffers', () => {
    const g = buildGrass(createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' }), 'summer');
    const chunk = g.children[0] as THREE.Mesh;
    const kind = (chunk.userData.grass as ChunkInfo).kind;
    const base = bladeGeometry(kind);
    expect(chunk.geometry.index).not.toBe(base.index);
    for (const name of Object.keys(base.attributes)) expect(chunk.geometry.getAttribute(name)).not.toBe(base.getAttribute(name));
  });

  it('frees every chunk\'s geometry and keeps the shared material and blades', () => {
    const g = buildGrass(createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' }), 'summer');
    const chunk = g.children[0] as THREE.Mesh;
    let freed = 0;
    chunk.geometry.addEventListener('dispose', () => freed++);
    let materialFreed = 0;
    grassMaterial('summer').addEventListener('dispose', () => materialFreed++);
    let bladeFreed = 0;
    bladeGeometry('near').addEventListener('dispose', () => bladeFreed++);
    disposeScene(g);
    expect(freed).toBe(1);
    expect(materialFreed).toBe(0);
    expect(bladeFreed).toBe(0);
  });
});

/* ------------------------------------------------------------------------------------------------ the meadow look */

describe('grass clumps', () => {
  const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
  const g = buildGrass(s, 'summer');

  it('grow blades in clumps of the balance size, each within the clump radius of the others', () => {
    const [lo, hi] = G.clump.size;
    let sizes: number[] = [];
    for (const m of meshes(g).slice(10, 22)) {
      const a = instances(m);
      const e = extras(m);
      const byClump = new Map<number, number[]>();
      for (let i = 0; i < a.count; i++) {
        const id = e.getW(i);
        if (!byClump.has(id)) byClump.set(id, []);
        byClump.get(id)!.push(i);
      }
      for (const members of byClump.values()) {
        sizes.push(members.length);
        expect(members.length).toBeLessThanOrEqual(hi);
        for (const i of members) for (const j of members) expect(Math.hypot(a.getX(i) - a.getX(j), a.getZ(i) - a.getZ(j))).toBeLessThanOrEqual(2 * G.clump.radius + 1e-4);
      }
    }
    sizes = sizes.sort((x, y) => x - y);
    expect(sizes.length).toBeGreaterThan(50);
    // Clumps a building or a tree cut into are smaller, so the middle of the range is what counts.
    const median = sizes[Math.floor(sizes.length / 2)];
    expect(median).toBeGreaterThanOrEqual(lo);
    expect(median).toBeLessThanOrEqual(hi);
  });

  it('lean every blade outward from its clump centre: its facing direction points away from the clump\'s middle', () => {
    let tested = 0;
    let outward = 0;
    for (const m of meshes(g).slice(10, 22)) {
      const a = instances(m);
      const e = extras(m);
      const byClump = new Map<number, number[]>();
      for (let i = 0; i < a.count; i++) {
        const id = e.getW(i);
        if (!byClump.has(id)) byClump.set(id, []);
        byClump.get(id)!.push(i);
      }
      for (const members of byClump.values()) {
        if (members.length < 6) continue;
        const cx = members.reduce((t, i) => t + a.getX(i), 0) / members.length;
        const cz = members.reduce((t, i) => t + a.getZ(i), 0) / members.length;
        for (const i of members) {
          const dx = a.getX(i) - cx;
          const dz = a.getZ(i) - cz;
          const d = Math.hypot(dx, dz);
          // Blades near the middle have no clear outward direction (and the middle is only estimated).
          if (d < 0.7 * G.clump.radius) continue;
          const rot = unpackBlade(a.getW(i)).rotation;
          // The blade leans along its facing direction, perpendicular to its width axis (cos rot, sin rot).
          const facing = [-Math.sin(rot), Math.cos(rot)];
          tested++;
          if ((facing[0] * dx + facing[1] * dz) / d > 0.5) outward++;
        }
      }
    }
    expect(tested).toBeGreaterThan(100);
    expect(outward / tested).toBeGreaterThan(0.85);
  });
});

describe('grass colour, seed heads and flowers by season', () => {
  const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
  const tally = (season: 'spring' | 'summer' | 'autumn' | 'winter') => {
    const g = buildGrass(s, season);
    const t = { all: 0, dry: 0, seed: 0, flower: 0, tallSeed: 0 };
    for (const m of meshes(g)) {
      const e = extras(m);
      const a = instances(m);
      for (let i = 0; i < a.count; i++) {
        const f = unpackFlags(e.getZ(i));
        t.all++;
        if (f.dry) t.dry++;
        if (f.kind === 'seed') {
          t.seed++;
          if (unpackBlade(a.getW(i)).tall) t.tallSeed++;
        }
        if (f.kind === 'flower') {
          t.flower++;
          expect(f.flower).toBeGreaterThanOrEqual(0);
          expect(f.flower).toBeLessThan(4);
        }
      }
    }
    return t;
  };

  it('marks a share of blades dry, as the balance numbers say, and more in autumn', () => {
    const summer = tally('summer');
    expect(summer.dry / summer.all).toBeGreaterThan(G.seasons.summer.dry * 0.75);
    expect(summer.dry / summer.all).toBeLessThan(G.seasons.summer.dry * 1.25);
    // A mostly green meadow: only a few yellowed blades in summer.
    expect(G.seasons.summer.dry).toBeGreaterThanOrEqual(0.04);
    expect(G.seasons.summer.dry).toBeLessThanOrEqual(0.1);
    const autumn = tally('autumn');
    expect(autumn.dry / autumn.all).toBeGreaterThan(summer.dry / summer.all);
  });

  it('grows seed heads only on hay-meadow blades, from late spring to autumn, and never in winter', () => {
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      const t = tally(season);
      expect(t.seed, season).toBeGreaterThan(0);
      expect(t.seed).toBe(t.tallSeed);
    }
    expect(tally('winter').seed).toBe(0);
  });

  it('scatters wildflowers in spring and summer only', () => {
    expect(tally('spring').flower).toBeGreaterThan(0);
    expect(tally('summer').flower).toBeGreaterThan(0);
    expect(tally('autumn').flower).toBe(0);
    expect(tally('winter').flower).toBe(0);
  });

  it('keeps seed heads and flowers together under 5 % of the blades', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const t = tally(season);
      expect((t.seed + t.flower) / t.all, season).toBeLessThan(0.05);
    }
  });

  it('gives autumn seed stalks a golden colour, lighter than the dark summer ones, to match the dry grass', () => {
    const lum = (c: number[]) => c[0] + c[1] + c[2];
    expect(lum(G.seedHead.autumn)).toBeGreaterThan(lum(G.seedHead.pale));
    const summer = compile(grassMaterial('summer')).uniforms.faluGrassSeed.value as THREE.Color;
    const autumn = compile(grassMaterial('autumn')).uniforms.faluGrassSeed.value as THREE.Color;
    expect(summer.toArray()).toEqual(new THREE.Color(...(G.seedHead.pale as [number, number, number])).toArray());
    expect(autumn.toArray()).toEqual(new THREE.Color(...(G.seedHead.autumn as [number, number, number])).toArray());
  });

  it('keeps the seed stalks few and dark, not pale flecks on the field', () => {
    expect(Math.max(...(G.seedHead.pale as number[]))).toBeLessThanOrEqual(0.4);
    for (const season of ['spring', 'summer', 'autumn'] as const) expect(G.seasons[season].seed).toBeLessThanOrEqual(0.015);
  });

  it('keeps the wildflowers sparse and small, not drifts of colour across the field', () => {
    for (const season of ['spring', 'summer'] as const) expect(G.seasons[season].flower).toBeLessThanOrEqual(0.02);
    expect(G.flower.patchFrom).toBeGreaterThanOrEqual(0.66);
  });

  it('draws a seed head only a little wider than its stalk: the head width the shader gets is a thin spikelet', () => {
    const profile = compile(grassMaterial('summer')).uniforms.faluGrassProfile.value as THREE.Vector4;
    expect(profile.y).toBeLessThanOrEqual(1.4);
    expect(GRASS_VERTEX_SHAPE).toContain('mix(faluGrassProfile.x, faluGrassProfile.y, step(0.5, faluH)), faluSeed)');
  });

  it('is a rich green in spring and summer: the blades\' average colour leans green over red and blue', () => {
    for (const season of ['spring', 'summer'] as const) {
      const c = bladeMeanColor(season);
      expect(c.g, season).toBeGreaterThan(c.r * 1.25);
      expect(c.g, season).toBeGreaterThan(c.b * 1.4);
    }
  });

  it('colours the flowers from the season look', () => {
    expect(LOOKS.summer.flowers.length).toBeGreaterThan(0);
    const u = compile(grassMaterial('summer')).uniforms.faluGrassFlowers.value as THREE.Color[];
    expect(u.length).toBe(4);
    expect(u[0].getHexString()).toBe(new THREE.Color(LOOKS.summer.flowers[0]).getHexString());
  });
});

describe('grass shader look', () => {
  const v = () => compile(grassMaterial('summer')).vertexShader;

  it('thins and sizes blades by projected pixels, with a stable per-blade number and a minimum pixel width', () => {
    expect(v()).toContain('projectionMatrix[1][1]');
    expect(v()).toContain('faluInst2.x');
    const u = compile(grassMaterial('summer')).uniforms;
    expect(u.faluGrassView).toBeDefined();
    expect((u.faluGrassKeep.value as THREE.Vector4).toArray()).toEqual([G.keep.fullPx, G.keep.exponent, G.keep.min, G.keep.fadeBand]);
    expect(u.faluGrassPixel.value.x).toBe(G.pixel.minWidth);
  });

  it('blends the normal toward the ground\'s up normal with distance', () => {
    expect(v()).toMatch(/mix\(.*faluUpN|faluFlat/);
    expect((compile(grassMaterial('summer')).uniforms.faluGrassFlatten.value as THREE.Vector2).toArray()).toEqual(G.lod.flatten);
  });

  it('folds each blade into a V and bends whole bands of grass in a travelling wind wave', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    expect(v()).toContain('faluFold');
    expect(v()).toContain('faluWave');
    expect((u.faluGrassWave.value as THREE.Vector4).toArray()).toEqual([G.wave.direction[0], G.wave.direction[1], 1 / G.wave.length, G.wave.speed]);
    expect(u.faluGrassWaveMix.value.x).toBe(G.wave.strength);
    expect(u.faluGrassWaveMix.value.y).toBe(G.wave.light);
    expect(u.faluGrassFold.value).toBe(G.look.fold);
    expect(v()).toContain('uWind');
  });

  it('fades the colour toward the ground first and shrinks the blade last, past the farthest distance', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    expect((u.faluGrassLod.value as THREE.Vector4).toArray().slice(0, 2)).toEqual([GRASS_FAR, G.lod.fade]);
    expect(v()).toContain('faluGround');
  });
});

describe('what a blade reaches', () => {
  it('pads the sides for the widest blade: a thick seed head widened by the thinning, and the minimum pixel width on a small buffer far away', () => {
    const r = grassReach('summer');
    const top = G.seasons.summer.tall[1] * G.seedHead.height[1];
    const tilt = top * (G.look.lean * 1.3 + GRASS_SWAY * 1.1 + G.wave.strength);
    const head = 3.6 * (top / (2 * G.width.aspect) / G.keep.min);
    // A 300 px tall buffer at the farthest distance: units per pixel there, and the half width the clamp gives.
    const px = (300 * 0.5 * (1 / Math.tan((21 * Math.PI) / 180))) / GRASS_FAR;
    const clamp = G.pixel.minWidth / (2 * px);
    expect(r.out - tilt - G.clump.radius).toBeGreaterThanOrEqual(head - 1e-9);
    expect(r.out - tilt - G.clump.radius).toBeGreaterThanOrEqual(clamp - 1e-9);
  });

  it('is the full height and the lean, sway and wave that can push it sideways', () => {
    const r = grassReach('summer');
    const top = Math.max(G.seasons.summer.tall[1] * G.seedHead.height[1], G.seasons.summer.pasture[1] * G.flower.height[1]);
    expect(r.up).toBeGreaterThanOrEqual(top);
    expect(r.out).toBeGreaterThanOrEqual(top * (G.look.lean * 1.3 + GRASS_SWAY + G.wave.strength));
  });
});

describe('grass and the game seed (#303)', () => {
  it('scatters the blades differently in a game with another map seed', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const other = structuredClone(s);
    other.map.seed = (s.map.seed ?? 1) + 1;
    // A chunk inside the map, where the land is the same in both games: only where the blades stand may differ.
    const inside = (g: THREE.Group) =>
      meshes(g).find((m) => {
        const c = m.userData.grass as ChunkInfo & { minX: number; minZ: number };
        return c.minX > 10 && c.minZ > 10 && countOf(m) > 0;
      })!;
    const roots = (m: THREE.Mesh) => {
      const a = instances(m);
      return Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getZ(i)]);
    };
    const a = roots(inside(buildGrass(s, 'summer')));
    expect(roots(inside(buildGrass(s, 'summer')))).toEqual(a);
    expect(roots(inside(buildGrass(other, 'summer')))).not.toEqual(a);
  });
});

describe('grass features (#306)', () => {
  it('filters a ground feature list it is given instead of computing it again', () => {
    const s = createInitialState(1, 'x', 'bare', { ...WITH_LAKE, terrain: 'rolling' });
    const given = [
      { id: 'building:1', hash: 'a', minX: 0, minY: 0, maxX: 1, maxY: 1 },
      { id: 'path:2', hash: 'b', minX: 0, minY: 0, maxX: 1, maxY: 1 },
    ];
    expect(grassFeatures(s, given as never).map((f) => f.id)).toEqual(['building:1']);
  });
});

describe('grass shape numbers come from balance.json (#304, #314)', () => {
  it('hands the shader the profile, taper, leaving, far-shrink, lean and curve numbers', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    const S = G.shape;
    expect((u.faluGrassProfile.value as THREE.Vector4).toArray()).toEqual([S.seedProfile[0], S.seedProfile[1], S.flowerProfile[0], S.flowerProfile[1]]);
    expect((u.faluGrassShape.value as THREE.Vector4).toArray()).toEqual([S.taper, S.leaveMin, S.farShrink, S.leanBase]);
    expect(u.faluGrassCurve.value).toBe(S.curve);
    expect(GRASS_SWAY).toBe(S.sway);
    expect(GRASS_VERTEX_SHAPE).not.toMatch(/mix\(0\.3, 3\.6|mix\(0\.3, 1\.2|faluH \* 0\.9|0\.25 \* faluLean|\(0\.3 \+ faluRand\)|faluGrassLod\.y \* 0\.25/);
  });

  it('shrinks a leaving blade to the balance minimum, not a hard-coded half', () => {
    expect(bladeLeavingScale(0.5, 0.5 - 1e-9 + 0)).toBeGreaterThanOrEqual(G.shape.leaveMin - 1e-9);
    expect(bladeLeavingScale(0.2, 0.2 + 0.5)).toBeCloseTo(1 + (G.shape.leaveMin - 1) * Math.min(1, 0.8 / G.keep.fadeBand), 9);
  });

  it('pads the chunk bounds for the widest head profile and the smallest view in balance.json, at the shared camera fov', () => {
    const top = Math.max(G.seasons.summer.tall[1], G.seasons.summer.pasture[1], G.seasons.summer.tall[1] * G.seedHead.height[1], G.seasons.summer.pasture[1] * G.flower.height[1]);
    const head = Math.max(G.shape.seedProfile[1], G.shape.flowerProfile[1]);
    const pxAtFar = (G.pixel.minViewHeight * 0.5) / Math.tan((CAMERA_FOV * Math.PI) / 360) / GRASS_FAR;
    const widest = Math.max(head * (top / (2 * G.width.aspect) / G.keep.min), G.pixel.minWidth / (2 * pxAtFar));
    const out = top * (G.look.lean * 1.3 + G.shape.sway * 1.1 + G.wave.strength) + G.clump.radius + widest;
    expect(grassReach('summer').out).toBeCloseTo(out, 9);
  });
});

describe('wind motion fades with the pixels drawn', () => {
  const [lo, hi] = G.motion.fadePx;
  afterEach(() => setGrassRenderHeight(1080));

  it('grassSwayFade is 0 at and below the low end, 1 at and above the high end, and never decreases', () => {
    expect(grassSwayFade(0)).toBe(0);
    expect(grassSwayFade(lo)).toBe(0);
    expect(grassSwayFade(hi)).toBe(1);
    expect(grassSwayFade(hi * 3)).toBe(1);
    const mid = grassSwayFade((lo + hi) / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    let prev = 0;
    for (let px = 0; px <= hi * 2; px += 1) {
      const f = grassSwayFade(px);
      expect(f).toBeGreaterThanOrEqual(prev);
      prev = f;
    }
  });

  it('the shader multiplies sway and bend by the fade of the rendered pixel size, and leaves the light term alone', () => {
    expect(GRASS_VERTEX_SHAPE).toContain('faluGrassRender * 0.5 * projectionMatrix[1][1]');
    expect(GRASS_VERTEX_SHAPE).toContain('smoothstep(faluGrassMotion.x, faluGrassMotion.y, faluPxR)');
    expect(GRASS_VERTEX_SHAPE).toContain('faluGust * faluGrassStyle.w * faluY * faluY * faluMove');
    expect(GRASS_VERTEX_SHAPE).toContain('faluWave * faluGrassWaveMix.x * faluY * faluY * faluMove');
    expect(compile(grassMaterial('summer')).vertexShader).toContain('vFaluWave = faluWave;');
  });

  it('hands the shader the balance numbers and the rendered height', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    expect((u.faluGrassMotion.value as THREE.Vector2).toArray()).toEqual(G.motion.fadePx);
    expect(u.faluGrassRender).toBeDefined();
  });

  it('setGrassRenderHeight sets the uniform and clamps to at least 1', () => {
    const u = compile(grassMaterial('summer')).uniforms;
    setGrassRenderHeight(540);
    expect(u.faluGrassRender.value).toBe(540);
    setGrassRenderHeight(-5);
    expect(u.faluGrassRender.value).toBe(1);
  });
});

describe('sub-pixel blades lose contrast', () => {
  const [lo, hi] = G.contrast.fadePx;

  it('grassContrastFade is 0 close up, the mix when tiny, and never increases with size', () => {
    expect(grassContrastFade(hi)).toBe(0);
    expect(grassContrastFade(hi * 4)).toBe(0);
    expect(grassContrastFade(lo)).toBeCloseTo(G.contrast.mix, 10);
    expect(grassContrastFade(0)).toBeCloseTo(G.contrast.mix, 10);
    let prev = Infinity;
    for (let px = 0; px <= hi * 2; px += 1) {
      const f = grassContrastFade(px);
      expect(f).toBeLessThanOrEqual(prev);
      prev = f;
    }
  });

  it('the shader pulls blades toward the ground colour and drops their shade jitter', () => {
    expect(GRASS_VERTEX_SHAPE).toContain('float faluSoft = (1.0 - smoothstep(faluGrassContrast.x, faluGrassContrast.y, faluPxR)) * faluGrassContrast.z;');
    const vs = compile(grassMaterial('summer')).vertexShader;
    expect(vs).toContain('vFaluGround = max(max(faluGroundMix, faluNarrow * faluGrassPixel.y), faluSoft);');
    expect(vs).toContain('faluGrassShade * (1.0 - faluSoft) * (faluRand - 0.5)');
    expect((compile(grassMaterial('summer')).uniforms.faluGrassContrast.value as THREE.Vector3).toArray()).toEqual([lo, hi, G.contrast.mix]);
  });
});
