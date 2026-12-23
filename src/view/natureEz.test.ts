// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { buildTrees } from './nature';
import { FADE_MS } from './treeFade';
import { buildTreeLibrary, type TreeLibrary } from './ezTreeLibrary';
import { hasSwayingCasters } from './shadowSchedule';

let lib: TreeLibrary;
beforeAll(async () => {
  lib = buildTreeLibrary(await import('@dgreenheck/ez-tree'), 1);
}, 60000);

function meshesOf(group: THREE.Object3D, name: string): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh && o.name.startsWith(name)) out.push(o);
  });
  return out;
}
const total = (ms: THREE.InstancedMesh[]) => ms.reduce((t, m) => t + m.count, 0);
const drawn = (ms: THREE.InstancedMesh[]) => ms.filter((m) => m.visible);

describe('the forest while EZ-Tree is still loading', () => {
  it('draws nothing when the toy trees are held back, until the models arrive', () => {
    const trees = buildTrees(createInitialState(1), { holdToyTrees: true });
    expect(trees.group.visible).toBe(false);
    trees.upgrade(lib);
    expect(trees.group.visible).toBe(true);
  });

  it('shows the toy trees if the models never load', () => {
    const trees = buildTrees(createInitialState(1), { holdToyTrees: true });
    trees.showToyTrees();
    expect(trees.group.visible).toBe(true);
  });

  it('draws the toy trees at once by default', () => {
    expect(buildTrees(createInitialState(1)).group.visible).toBe(true);
  });
});

describe('the forest once EZ-Tree has loaded', () => {
  it('draws the toy cones and blobs no more, and EZ-Tree spruces and oaks instead', () => {
    const trees = buildTrees(createInitialState(1));
    const toy = trees.group.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
    expect(toy.length).toBe(3);
    trees.upgrade(lib);
    expect(toy[1].count + toy[2].count).toBe(0);
    expect(total(meshesOf(trees.group, 'spruce-leaves'))).toBeGreaterThan(0);
    expect(total(meshesOf(trees.group, 'oak-leaves'))).toBeGreaterThan(0);
    expect(total(meshesOf(trees.group, 'spruce-branches'))).toBe(total(meshesOf(trees.group, 'spruce-leaves')));
  });

  it('draws every tree once: hill woods in the far tier, wild trees in small or medium', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const nearTrees = total(meshesOf(trees.group, 'spruce-branches-small')) + total(meshesOf(trees.group, 'spruce-branches-medium')) + total(meshesOf(trees.group, 'oak-branches-small')) + total(meshesOf(trees.group, 'oak-branches-medium'));
    const wild = s.nodes.filter((n) => n.kind === 'tree' && n.plantedOn === undefined).length;
    expect(nearTrees).toBe(wild);
    expect(total(meshesOf(trees.group, 'spruce-branches-far')) + total(meshesOf(trees.group, 'oak-branches-far'))).toBeGreaterThan(1000);
  });

  it('draws hill woods near the camera focus with the full models too, so the land past the edge matches the map', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const hillMedium = () => ['spruce', 'oak'].reduce((t, sp) => t + total(meshesOf(trees.group, `${sp}-branches-medium`).filter((m) => m.name.endsWith('-hill'))), 0);
    expect(hillMedium()).toBe(0);
    trees.setFocus(0, s.map.height / 2, 0);
    trees.animateFade(FADE_MS + 1);
    expect(hillMedium()).toBeGreaterThan(0);
    trees.setFocus(-500, -500, 2 * FADE_MS);
    trees.animateFade(4 * FADE_MS);
    expect(hillMedium()).toBe(0);
  });

  it('draws only the trees near the camera focus with the full models, the rest thin', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const near = () => ['spruce', 'oak'].reduce((t, sp) => t + total(meshesOf(trees.group, `${sp}-branches-medium`)) + total(meshesOf(trees.group, `${sp}-branches-small`)), 0);
    const far = () => total(meshesOf(trees.group, 'spruce-branches-far')) + total(meshesOf(trees.group, 'oak-branches-far'));
    const all = near() + far();
    trees.setFocus(-500, -500, 0);
    trees.animateFade(FADE_MS + 1);
    expect(near()).toBe(0);
    expect(far()).toBe(all);
    trees.setFocus(s.map.width / 2, s.map.height / 2, 2 * FADE_MS);
    trees.animateFade(4 * FADE_MS);
    expect(near()).toBeGreaterThan(0);
    expect(near()).toBeLessThan(s.nodes.filter((n) => n.kind === 'tree').length);
    expect(near() + far()).toBe(all);
  });

  it('reports whether setFocus repacked the trees, so the shadow map can be redrawn', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    expect(trees.setFocus(-500, -500)).toBe(false);
    trees.upgrade(lib);
    expect(trees.setFocus(-500, -500)).toBe(false);
    expect(trees.setFocus(-499, -500)).toBe(false);
    expect(trees.setFocus(s.map.width / 2, s.map.height / 2)).toBe(true);
  });

  it('keeps shadows for wild trees on the far model, and none for the hill woods', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    const parts = [...meshesOf(trees.group, 'spruce-'), ...meshesOf(trees.group, 'oak-')];
    const hill = parts.filter((m) => m.name.endsWith('-hill'));
    const wild = parts.filter((m) => !m.name.endsWith('-hill'));
    expect(hill.length).toBeGreaterThan(0);
    expect(hill.every((m) => !m.castShadow)).toBe(true);
    // A wild tree keeps its shadow when the camera moves and it switches between the full and the far model.
    expect(wild.every((m) => m.castShadow)).toBe(true);
    expect(wild.some((m) => m.name.includes('-far-'))).toBe(true);
  });

  it('still picks a tree drawn with the far model', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.setFocus(-500, -500, 0);
    trees.animateFade(FADE_MS + 1);
    trees.group.updateMatrixWorld(true);
    const n = s.nodes.find((x) => x.kind === 'tree' && x.plantedOn === undefined)!;
    const ray = new THREE.Raycaster(new THREE.Vector3(n.x, 20, n.y), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(trees.group, true).find((h) => trees.treeNodeAt(h) !== undefined);
    expect(hit).toBeTruthy();
  });

  it('gives every leaf mesh instance colours even when it is upgraded in winter, with the oaks bare', () => {
    const trees = buildTrees(createInitialState(1));
    trees.recolor('winter');
    trees.upgrade(lib);
    const leaves = meshesOf(trees.group, 'oak-leaves').concat(meshesOf(trees.group, 'spruce-leaves'));
    expect(leaves.length).toBeGreaterThan(0);
    for (const m of leaves) expect(m.instanceColor).not.toBeNull();
  });

  it('keeps spruces leafy in winter and bares the oaks, then clothes them again in spring', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    trees.recolor('winter');
    expect(drawn(meshesOf(trees.group, 'spruce-leaves')).length).toBeGreaterThan(0);
    expect(drawn(meshesOf(trees.group, 'oak-leaves'))).toHaveLength(0);
    expect(drawn(meshesOf(trees.group, 'oak-branches')).length).toBeGreaterThan(0);
    trees.recolor('spring');
    expect(drawn(meshesOf(trees.group, 'oak-leaves')).length).toBeGreaterThan(0);
  });

  it('colours oak leaves differently from tree to tree in autumn', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    trees.recolor('autumn');
    const colours = new Set<string>();
    const c = new THREE.Color();
    for (const m of meshesOf(trees.group, 'oak-leaves-medium'))
      for (let i = 0; i < m.count; i++) {
        m.getColorAt(i, c);
        colours.add(c.getHexString());
      }
    expect(colours.size).toBeGreaterThan(8);
  });

  it('applies the season again when it is upgraded after recolor', () => {
    const trees = buildTrees(createInitialState(1));
    trees.recolor('winter');
    trees.upgrade(lib);
    expect(drawn(meshesOf(trees.group, 'oak-leaves'))).toHaveLength(0);
  });

  it('draws only trees on explored ground', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    const parts = [...meshesOf(trees.group, 'spruce-'), ...meshesOf(trees.group, 'oak-')];
    const before = total(parts);
    trees.applyFog(() => false);
    expect(total(parts)).toBe(0);
    trees.applyFog((x) => x < 50);
    expect(total(parts)).toBeGreaterThan(0);
    expect(total(parts)).toBeLessThan(before);
    trees.applyFog(() => true);
    expect(total(parts)).toBe(before);
  });

  it('keeps fog when the trees upgrade afterwards', () => {
    const trees = buildTrees(createInitialState(1));
    trees.applyFog(() => false);
    trees.upgrade(lib);
    expect(total([...meshesOf(trees.group, 'spruce-'), ...meshesOf(trees.group, 'oak-')])).toBe(0);
  });

  it('turns a felled tree into a stump: its tree leaves the draw and a short trunk takes its place', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.update(s);
    const parts = [...meshesOf(trees.group, 'spruce-branches'), ...meshesOf(trees.group, 'oak-branches')];
    const trunks = trees.group.children[0] as THREE.InstancedMesh;
    const before = total(parts);
    const stumps = trunks.count;
    const tree = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined && n.amount > 0)!;
    tree.amount = 0;
    trees.update(s);
    expect(total(parts)).toBe(before - 1);
    expect(trunks.count).toBe(stumps + 1);
  });

  it('seats trees on the ground again after reseat', () => {
    const s = createInitialState(4);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.reseat(s.map);
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const mesh = meshesOf(trees.group, 'oak-branches-medium')[0];
    expect(mesh.count).toBeGreaterThan(0);
    mesh.getMatrixAt(0, m);
    at.setFromMatrixPosition(m);
    expect(Number.isFinite(at.y)).toBe(true);
  });

  it('picks the tree node when a ray hits a tree, and nothing on the hill woods', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.update(s);
    trees.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const wild = s.nodes.filter((n) => n.kind === 'tree' && n.plantedOn === undefined && n.amount >= 10).slice(0, 25);
    let picked = 0;
    for (const n of wild) {
      ray.set(new THREE.Vector3(n.x, 20, n.y), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(trees.group, true).find((h) => trees.treeNodeAt(h) !== undefined);
      expect(hit).toBeTruthy();
      expect(s.nodes.find((x) => x.id === trees.treeNodeAt(hit!))?.kind).toBe('tree');
      picked++;
    }
    expect(picked).toBe(wild.length);
    const far = meshesOf(trees.group, 'spruce-branches-far')[0];
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    far.getMatrixAt(0, m);
    at.setFromMatrixPosition(m);
    ray.set(new THREE.Vector3(at.x, 80, at.z), new THREE.Vector3(0, -1, 0));
    for (const h of ray.intersectObject(trees.group, true)) expect(trees.treeNodeAt(h)).toBeUndefined();
  });
});

describe('the selection halo source once EZ-Tree has loaded', () => {
  it('traces the EZ-Tree model the tree is drawn with, not the toy cone', () => {
    const s = createInitialState(1);
    const node = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined)!;
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const src = trees.outlineSource(node.id)!;
    const geos = new Set<THREE.BufferGeometry>();
    src.traverse((o) => o instanceof THREE.Mesh && geos.add(o.geometry));
    const modelGeos = new Set<THREE.BufferGeometry>();
    for (const sp of ['spruce', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const)
        for (const m of lib[sp][tier]) modelGeos.add(m.branches).add(m.leaves);
    expect([...geos].some((g) => modelGeos.has(g))).toBe(true);
    expect(trees.outlineSource(node.id)).toBe(src);
  });
});

describe('cross-fading between tree models', () => {
  const setup = () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    // The first focus only sorts the forest; fades start from the next change.
    trees.setFocus(s.map.width / 2, s.map.height / 2, 0);
    trees.animateFade(FADE_MS + 1);
    const branches = () => [...meshesOf(trees.group, 'spruce-branches'), ...meshesOf(trees.group, 'oak-branches')];
    const instances = () => branches().reduce((t, m) => t + m.count, 0);
    return { s, trees, branches, instances };
  };

  it('keeps the old model drawn while the new one fades in, then drops it', () => {
    const { trees, instances } = setup();
    const settled = instances();
    trees.setFocus(-500, -500, 10_000);
    expect(instances()).toBeGreaterThan(settled);
    expect(trees.animateFade(10_000 + FADE_MS + 1)).toBe(true);
    expect(instances()).toBe(settled);
  });

  it('gives each fading tree opacities that add up to one across its two models', () => {
    const { trees, branches } = setup();
    trees.setFocus(-500, -500, 10_000);
    trees.animateFade(10_000 + FADE_MS / 2);
    const values: number[] = [];
    for (const m of branches())
      for (let i = 0; i < m.count; i++) values.push((m.geometry.getAttribute('aFade') as THREE.BufferAttribute).array[i]);
    // Incoming models store their opacity, outgoing ones 2 plus theirs.
    const partial = values.filter((v) => v !== 1).map((v) => (v > 1.5 ? v - 2 : v));
    expect(partial.length).toBeGreaterThan(0);
    for (const v of partial) expect(v).toBeCloseTo(0.5, 1);
  });

  it('reports when a fade ended and the trees were repacked, and nothing otherwise', () => {
    const { trees } = setup();
    expect(trees.animateFade(5000)).toBe(false);
    trees.setFocus(-500, -500, 10_000);
    expect(trees.animateFade(10_000 + 100)).toBe(false);
    expect(trees.animateFade(10_000 + FADE_MS + 1)).toBe(true);
    expect(trees.animateFade(10_000 + FADE_MS + 2)).toBe(false);
  });

  it('does not fade the very first sort of the forest', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const before = total(meshesOf(trees.group, 'spruce-branches')) + total(meshesOf(trees.group, 'oak-branches'));
    trees.setFocus(-500, -500, 0);
    expect(total(meshesOf(trees.group, 'spruce-branches')) + total(meshesOf(trees.group, 'oak-branches'))).toBe(before);
  });
});

describe('shadows while tree models cross-fade', () => {
  it('fades the shadows with the same dither, using a depth material per model', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    const meshes = [...meshesOf(trees.group, 'spruce-'), ...meshesOf(trees.group, 'oak-')].filter((m) => m.castShadow);
    for (const m of meshes) {
      const depth = m.customDepthMaterial as THREE.MeshDepthMaterial;
      expect(depth).toBeInstanceOf(THREE.MeshDepthMaterial);
      const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>' };
      depth.onBeforeCompile(shader as never, {} as never);
      expect(shader.fragmentShader).toContain('discard');
    }
    // Leaf cards keep their cut-out shape in the shadow.
    const leaves = meshes.find((m) => m.name.includes('-leaves-'))!;
    const depth = leaves.customDepthMaterial as THREE.MeshDepthMaterial;
    expect(depth.map).toBe((leaves.material as THREE.MeshPhongMaterial).map);
  });

  it('does not count the faded depth materials as swaying casters, so a still forest is not redrawn every frame', () => {
    const trees = buildTrees(createInitialState(1));
    trees.upgrade(lib);
    expect(hasSwayingCasters(trees.group)).toBe(false);
  });

  it('says when a fade is running, so the shadow map is redrawn through it', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.setFocus(s.map.width / 2, s.map.height / 2, 0);
    trees.animateFade(FADE_MS + 1);
    expect(trees.fading()).toBe(false);
    trees.setFocus(-500, -500, 10_000);
    expect(trees.fading()).toBe(true);
    trees.animateFade(10_000 + FADE_MS + 1);
    expect(trees.fading()).toBe(false);
  });

  it('lets a running fade finish before a tree takes yet another model', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const node = s.nodes.find((n) => n.kind === 'tree' && n.plantedOn === undefined)!;
    const copies = () => {
      const at = new THREE.Vector3();
      const m = new THREE.Matrix4();
      const out: string[] = [];
      for (const mesh of [...meshesOf(trees.group, 'spruce-branches'), ...meshesOf(trees.group, 'oak-branches')])
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          at.setFromMatrixPosition(m);
          if (Math.abs(at.x - node.x) < 1e-4 && Math.abs(at.z - node.y) < 1e-4) out.push(mesh.name);
        }
      return out.sort();
    };
    trees.setFocus(node.x, node.y, 0);
    trees.animateFade(FADE_MS + 1);
    trees.setFocus(-500, -500, 10_000);
    const midFade = copies();
    expect(midFade).toHaveLength(2);
    // Back again before the fade is done: both models stay, with no third swap and no jump.
    trees.setFocus(node.x, node.y, 10_100);
    expect(copies()).toEqual(midFade);
    // Once it ends the tree goes on to the model the camera now asks for.
    expect(trees.animateFade(10_000 + FADE_MS + 1)).toBe(true);
    expect(copies()).toHaveLength(2);
    trees.animateFade(10_000 + 3 * FADE_MS);
    expect(copies()).toHaveLength(1);
    expect(copies()[0]).not.toContain('-far-');
  });
});

describe('hill wood instance memory', () => {
  const hillMeshes = (group: THREE.Object3D, tier: string) =>
    ['spruce', 'oak'].flatMap((sp) => meshesOf(group, `${sp}-branches-${tier}`).filter((m) => m.name.endsWith('-hill')));
  const slots = (ms: THREE.InstancedMesh[]) => ms.reduce((t, m) => t + m.instanceMatrix.count, 0);

  it('reserves full-model slots only for the hill trees near the focus, growing them when needed', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    const all = slots(hillMeshes(trees.group, 'far'));
    expect(slots(hillMeshes(trees.group, 'medium'))).toBeLessThan(all / 10);
    trees.setFocus(0, s.map.height / 2, 0);
    trees.animateFade(FADE_MS + 1);
    const grown = hillMeshes(trees.group, 'medium');
    const count = grown.reduce((t, m) => t + m.count, 0);
    expect(count).toBeGreaterThan(100);
    for (const m of grown) expect(m.instanceMatrix.count).toBeGreaterThanOrEqual(m.count);
    expect(slots(grown)).toBeLessThan(all / 2);
    // The grown meshes are live: in the scene, still frozen, casting nothing, and tinted.
    for (const m of grown) {
      expect(m.parent).not.toBeNull();
      expect(m.matrixAutoUpdate).toBe(false);
      expect(m.castShadow).toBe(false);
    }
    expect(grown.length).toBeLessThanOrEqual(6);
  });
});

describe('clicking the ground beside an oak', () => {
  it('picks the tree at its trunk and crown, but not the open ground under the edge of its crown', () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.group.updateMatrixWorld(true);
    const pick = meshesOf(trees.group, 'tree-pick')[0];
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    pick.getMatrixAt(0, m);
    m.decompose(at, new THREE.Quaternion(), size);
    const only = (x: number, y: number, dir: THREE.Vector3) => {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, y, at.z - dir.z * 5), dir);
      return ray.intersectObject(pick).some((h) => h.instanceId === 0);
    };
    const along = new THREE.Vector3(0, 0, 1);
    // A level ray through the middle of the trunk, then through the crown near its rim.
    expect(only(at.x, at.y + size.y * 0.05, along)).toBe(true);
    expect(only(at.x + size.x * 0.7, at.y + size.y * 0.5, along)).toBe(true);
    // Beside the trunk, under the crown, there is only ground.
    expect(only(at.x + size.x * 0.7, at.y + size.y * 0.05, along)).toBe(false);
  });
});

describe('camera moves repack only what changed', () => {
  const forest = () => {
    const s = createInitialState(1);
    const trees = buildTrees(s);
    trees.upgrade(lib);
    trees.recolor('autumn');
    const meshes = () => [...meshesOf(trees.group, 'spruce-'), ...meshesOf(trees.group, 'oak-'), ...meshesOf(trees.group, 'tree-pick')];
    const settle = (x: number, z: number, now: number) => {
      const repacked = trees.setFocus(x, z, now);
      trees.animateFade(now + FADE_MS + 1);
      return repacked;
    };
    const snapshot = () => new Map(meshes().map((m) => [m.name, { matrices: (m.instanceMatrix.array as Float32Array).slice(0, m.count * 16).join(), matrixVersion: m.instanceMatrix.version, colorVersion: m.instanceColor?.version }]));
    return { s, trees, meshes, settle, snapshot };
  };

  it('does not repack or upload anything when no tree changes its model', () => {
    const { settle, snapshot } = forest();
    settle(-500, -500, 0);
    const before = snapshot();
    expect(settle(-520, -500, 10_000)).toBe(false);
    expect(snapshot()).toEqual(before);
  });

  it('leaves the meshes whose trees did not change alone', () => {
    const { s, settle, snapshot } = forest();
    settle(s.map.width / 2, s.map.height / 2, 0);
    const before = snapshot();
    expect(settle(s.map.width / 2 + 8, s.map.height / 2, 10_000)).toBe(true);
    const after = snapshot();
    const same = [...after].filter(([name, a]) => a.matrices === before.get(name)!.matrices);
    expect(same.length).toBeGreaterThan(0);
    expect(same.length).toBeLessThan(after.size);
    for (const [name, a] of same) expect({ name, ...a }).toEqual({ name, ...before.get(name) });
  });

  it('leaves every drawn tree opaque and tinted as a full repaint would', () => {
    const { s, trees, meshes, settle } = forest();
    settle(s.map.width / 2, s.map.height / 2, 0);
    settle(s.map.width / 2 + 8, s.map.height / 2, 10_000);
    settle(0, s.map.height / 2, 20_000);
    const leaves = () => meshes().filter((m) => m.name.includes('-leaves-'));
    for (const m of meshes().filter((o) => o.name !== 'tree-pick')) expect(Array.from((m.geometry.getAttribute('aFade').array as Float32Array).slice(0, m.count)).filter((v) => v !== 1)).toEqual([]);
    const colours = () => leaves().map((m) => (m.instanceColor!.array as Float32Array).slice(0, m.count * 3).join());
    const moved = colours();
    trees.recolor('autumn');
    expect(moved).toEqual(colours());
  });

});
