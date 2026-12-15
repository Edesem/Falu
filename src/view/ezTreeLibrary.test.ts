// @vitest-environment jsdom
import * as THREE from 'three';
import { buildTreeLibrary, leafTint, loadTreeLibrary, modelVertices, type TreeLibrary } from './ezTreeLibrary';
import { VARIANTS } from './treeSpecies';

// The real EZ-Tree module: it is large and builds textures at load, so import it once for the whole file.
let ez: typeof import('@dgreenheck/ez-tree');
let lib: TreeLibrary;
beforeAll(async () => {
  ez = await import('@dgreenheck/ez-tree');
  lib = buildTreeLibrary(ez, 5);
}, 60000);

describe('the EZ-Tree variant library', () => {
  it('has a few variants for every species and tier', () => {
    for (const sp of ['pine', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const) expect(lib[sp][tier]).toHaveLength(VARIANTS);
  });

  it('normalises every model to unit height, standing on the ground', () => {
    for (const sp of ['pine', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const)
        for (const m of lib[sp][tier]) {
          m.branches.computeBoundingBox();
          m.leaves.computeBoundingBox();
          const box = m.branches.boundingBox!.clone().union(m.leaves.boundingBox!);
          expect(box.min.y).toBeGreaterThan(-0.05);
          expect(box.min.y).toBeLessThan(0.05);
          expect(box.max.y).toBeCloseTo(1, 1);
        }
  });

  it('keeps vertex counts modest: near models a few thousand, far models no heavier', () => {
    for (const sp of ['pine', 'oak'] as const) {
      for (const m of [...lib[sp].small, ...lib[sp].medium]) expect(modelVertices(m)).toBeLessThan(6000);
      for (const m of lib[sp].far) expect(modelVertices(m)).toBeLessThan(4000);
      const avg = (a: typeof lib.pine.far) => a.reduce((t, m) => t + modelVertices(m), 0) / a.length;
      // Far crowns are as leafy as the medium ones, but their branches are cut hard, so they stay about as light.
      expect(avg(lib[sp].far)).toBeLessThan(avg(lib[sp].medium) * 1.25);
    }
  });

  it('keeps a full leaf crown on the far models, so distant woods are not bare sticks with specks of leaf', () => {
    // Counted in generated leaf vertices, not in the option's per-tip leaf count: far trees have few tips.
    const leafVertices = (m: TreeLibrary['pine']['far'][number]) => m.leaves.attributes.position.count;
    for (const sp of ['pine', 'oak'] as const)
      for (let v = 0; v < VARIANTS; v++)
        expect(leafVertices(lib[sp].far[v])).toBeGreaterThanOrEqual(leafVertices(lib[sp].medium[v]));
  });

  it('grows the same trees from the same game seed, and other trees from another', () => {
    const again = buildTreeLibrary(ez, 5);
    const other = buildTreeLibrary(ez, 6);
    const pos = (l: TreeLibrary) => Array.from(l.oak.medium[0].leaves.attributes.position.array.slice(0, 60));
    expect(pos(again)).toEqual(pos(lib));
    expect(pos(other)).not.toEqual(pos(lib));
  });

  it('varies the variants of a species', () => {
    const a = lib.pine.medium[0].branches.attributes.position.array;
    const b = lib.pine.medium[1].branches.attributes.position.array;
    expect(Array.from(a.slice(0, 90))).not.toEqual(Array.from(b.slice(0, 90)));
  });

  it('gives every model textured bark and an alpha-tested leaf material', () => {
    const m = lib.oak.medium[0];
    expect((m.bark as { map?: unknown }).map).toBeTruthy();
    expect(m.leaf.alphaTest).toBeGreaterThan(0);
    expect(m.leaf.map).toBeTruthy();
  });
});

describe('leaf tint', () => {
  it('lands the lit leaf on the season colour: texture colour times tint is the target, whatever the texture', () => {
    for (const sp of ['pine', 'oak'] as const)
      for (const hex of ['#2a5228', '#d18a2e', '#b9c9c8']) {
        const target = new THREE.Color(hex);
        const tint = leafTint(sp, target);
        // Tinting white gives the inverse of the texture's mean, so tint(target) / tint(white) is the target.
        const white = leafTint(sp, new THREE.Color(1, 1, 1));
        expect(tint.r / white.r).toBeCloseTo(target.r, 5);
        expect(tint.g / white.g).toBeCloseTo(target.g, 5);
        expect(tint.b / white.b).toBeCloseTo(target.b, 5);
      }
  });

  it('brightens a dark colour so a green texture does not swallow it', () => {
    expect(leafTint('pine', new THREE.Color('#2a5228')).g).toBeGreaterThan(new THREE.Color('#2a5228').g);
  });
});

describe('loading the library', () => {
  it('builds it once per game seed, however many times the view mounts', async () => {
    const a = loadTreeLibrary(11);
    expect(loadTreeLibrary(11)).toBe(a);
    expect(loadTreeLibrary(12)).not.toBe(a);
    expect((await a).pine.medium).toHaveLength(VARIANTS);
  }, 60000);
});
