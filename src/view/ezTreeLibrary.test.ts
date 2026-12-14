// @vitest-environment jsdom
import { buildTreeLibrary, modelVertices, type TreeLibrary } from './ezTreeLibrary';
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

  it('keeps vertex counts modest: near models a few thousand, far models far fewer', () => {
    for (const sp of ['pine', 'oak'] as const) {
      for (const m of [...lib[sp].small, ...lib[sp].medium]) expect(modelVertices(m)).toBeLessThan(6000);
      for (const m of lib[sp].far) expect(modelVertices(m)).toBeLessThan(900);
      const avg = (a: typeof lib.pine.far) => a.reduce((t, m) => t + modelVertices(m), 0) / a.length;
      expect(avg(lib[sp].far)).toBeLessThan(avg(lib[sp].medium) / 3);
    }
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
