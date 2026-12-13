import * as THREE from 'three';
import balance from '../sim/balance.json';
import { createInitialState } from '../sim/state';
import { pointInObb } from '../sim/geom';
import {
  bindGrassMasks,
  bladeGeometry,
  bladeHeight,
  buildGrass,
  chunkLod,
  grassDirtyBoxes,
  grassFeatures,
  grassLod,
  grassMaterial,
  GRASS_SWAY,
  rebuildGrassArea,
  unpackBlade,
  updateGrassLod,
} from './grass';
import { dirtyRect } from './dirtyRect';
import { LOOKS } from './looks';
import { swayMaterial } from './crops';
import { rimLight } from './rimLight';
import { compile, declaredUniforms } from './shaderTestUtil';
import { disposeScene } from './disposeScene';
import { isShared } from './materials';

const G = balance.grass;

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

describe('blade geometry', () => {
  it('has a near blade of 3 segments: 7 vertices and 5 triangles, indexed', () => {
    const g = bladeGeometry('near');
    expect(g.getAttribute('position').count).toBe(7);
    expect(g.index!.count / 3).toBe(5);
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

  it('makes the far blade wider than the near one, to make up for the thinning', () => {
    const width = (lod: 'near' | 'far') => {
      const p = bladeGeometry(lod).getAttribute('position');
      return Math.max(...Array.from({ length: p.count }, (_, i) => p.getX(i)));
    };
    expect(width('far')).toBeGreaterThan(width('near'));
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
    const g = buildGrass(createInitialState(1, 'x'), 'summer');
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
  const s = createInitialState(1, 'x');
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
        // ... and is no bigger than the chunk plus the tallest blade.
        expect(sphere.radius).toBeLessThan((size * Math.SQRT2) / 2 + 2);
        // Every blade lies inside it.
        const a = instances(m);
        for (let i = 0; i < a.count; i += 7) expect(Math.hypot(a.getX(i) - sphere.center.x, a.getZ(i) - sphere.center.z)).toBeLessThanOrEqual(sphere.radius);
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
      for (let i = 0; i < a.count; i++) expect(pointInObb([a.getX(i), a.getZ(i)], b)).toBe(false);
    }
  });

  it('lie on the land', () => {
    for (const m of meshes(group).slice(0, 20)) {
      const a = instances(m);
      for (let i = 0; i < a.count; i += 50) expect(a.getY(i)).toBeGreaterThan(-5);
    }
  });
});

describe('grass density', () => {
  const s = createInitialState(1, 'x');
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

  it('draws the far chunks with a thinned subset of the same blades', () => {
    const near = meshes(summer).find((m) => countOf(m) > 100)!;
    const far = meshes(summer, 'far').find((m) => (m.userData.grass as ChunkInfo).cx === (near.userData.grass as ChunkInfo).cx && (m.userData.grass as ChunkInfo).cy === (near.userData.grass as ChunkInfo).cy)!;
    expect(instances(far)).toBe(instances(near));
    expect((far.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(Math.ceil(countOf(near) * G.lod.farKeep));
    expect((near.geometry as THREE.InstancedBufferGeometry).instanceCount).toBe(countOf(near));
  });
});

describe('grass heights', () => {
  const s = createInitialState(1, 'x');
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
    expect(summer).toBeGreaterThanOrEqual(0.4);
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

describe('grass level of detail', () => {
  it('picks near, far or hidden by the balance distances', () => {
    expect(grassLod(0)).toBe('near');
    expect(grassLod(G.lod.near - 0.01)).toBe('near');
    expect(grassLod(G.lod.near + 0.01)).toBe('far');
    expect(grassLod(G.lod.far - 0.01)).toBe('far');
    expect(grassLod(G.lod.far + 0.01)).toBe('hidden');
  });

  it('draws both for a chunk across the blend band, so blades swap by size and never pop', () => {
    expect(chunkLod(0, 5)).toEqual({ near: true, far: false });
    expect(chunkLod(G.lod.near - 1, G.lod.near + 6)).toEqual({ near: true, far: true });
    expect(chunkLod(G.lod.near + 1, G.lod.near + 9)).toEqual({ near: false, far: true });
    expect(chunkLod(G.lod.far + 1, G.lod.far + 9)).toEqual({ near: false, far: false });
  });

  it('shows each chunk by its distance to the camera, each frame', () => {
    const s = createInitialState(1, 'x');
    const g = buildGrass(s, 'summer');
    const cam = new THREE.Vector3(s.map.width / 2, 12, s.map.height / 2);
    updateGrassLod(g, cam);
    const visible = (kind: 'near' | 'far') => meshes(g, kind).filter((m) => m.visible).length;
    expect(visible('near')).toBeGreaterThan(0);
    expect(visible('far')).toBeGreaterThan(0);
    expect(visible('near')).toBeLessThan(meshes(g).length);
    // Far above the map: all hidden.
    updateGrassLod(g, new THREE.Vector3(50, 400, 40));
    expect(visible('near') + visible('far')).toBe(0);
    // Close to the ground: only a few near chunks.
    updateGrassLod(g, new THREE.Vector3(50, 1, 40));
    for (const m of meshes(g)) if (m.visible) expect(Math.hypot((m.geometry.boundingSphere!.center.x - 50), m.geometry.boundingSphere!.center.z - 40)).toBeLessThan(G.lod.near + G.chunk * 2);
  });

  it('allocates nothing per frame: the verdicts are shared objects', () => {
    expect(chunkLod(0, 5)).toBe(chunkLod(1, 6));
    expect(chunkLod(G.lod.near - 1, G.lod.near + 6)).toBe(chunkLod(G.lod.near - 2, G.lod.near + 7));
    expect(chunkLod(G.lod.far + 1, G.lod.far + 9)).toBe(chunkLod(G.lod.far + 3, G.lod.far + 11));
  });
});

describe('rebuilding part of the grass', () => {
  it('redoes only the chunks under a changed area, so a new building clears its own grass', () => {
    const s = createInitialState(1, 'x');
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
      for (let i = 0; i < a.count; i++) expect(pointInObb([a.getX(i), a.getZ(i)], house)).toBe(false);
    }
  });
});

describe('what makes the grass need redoing', () => {
  it('is buildings, levelled sites and trees: not paths, plots or the season', () => {
    const s = createInitialState(1, 'x');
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
    const s = createInitialState(1, 'x');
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
    const s = createInitialState(1, 'x');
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
  it('takes far less than the old per-tuft loop on the starting map', () => {
    const s = createInitialState(1, 'x');
    buildGrass(s, 'summer');
    const t = performance.now();
    buildGrass(s, 'summer');
    // About 30 ms on a normal machine; the old build took ~250 ms. The bound is loose so a loaded machine does not flake.
    expect(performance.now() - t).toBeLessThan(150);
  });

  it('is the same grass every time for a game', () => {
    const s = createInitialState(1, 'x');
    const a = instances(meshes(buildGrass(s, 'summer'))[5]);
    const b = instances(meshes(buildGrass(s, 'summer'))[5]);
    expect(Array.from(a.array)).toEqual(Array.from(b.array));
  });
});

describe('disposing the grass', () => {
  it('gives each chunk its own copy of the blade attributes, so freeing one leaves the others\' buffers', () => {
    const g = buildGrass(createInitialState(1, 'x'), 'summer');
    const chunk = g.children[0] as THREE.Mesh;
    const kind = (chunk.userData.grass as ChunkInfo).kind;
    const base = bladeGeometry(kind);
    expect(chunk.geometry.index).not.toBe(base.index);
    for (const name of Object.keys(base.attributes)) expect(chunk.geometry.getAttribute(name)).not.toBe(base.getAttribute(name));
  });

  it('frees every chunk\'s geometry and keeps the shared material and blades', () => {
    const g = buildGrass(createInitialState(1, 'x'), 'summer');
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
