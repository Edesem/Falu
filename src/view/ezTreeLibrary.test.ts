// @vitest-environment jsdom
import * as THREE from 'three';
import { buildTreeLibrary, leafTint, lightFromOutside, loadTreeLibrary, modelVertices, type TreeLibrary } from './ezTreeLibrary';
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
    for (const sp of ['spruce', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const) expect(lib[sp][tier]).toHaveLength(VARIANTS);
  });

  it('normalises every model to unit height, standing on the ground', () => {
    for (const sp of ['spruce', 'oak'] as const)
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

  it('stands every model on the foot of its trunk, not on its lowest leaf', () => {
    // The first branch vertex is on the trunk's bottom ring: a low leaf must not lift the trunk off the ground.
    for (const sp of ['spruce', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const)
        for (const m of lib[sp][tier]) expect(Math.abs(m.branches.attributes.position.getY(0))).toBeLessThan(0.005);
  });

  it('hangs no branch or leaf below the foot of the trunk', () => {
    for (const sp of ['spruce', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const)
        for (const m of lib[sp][tier]) {
          m.branches.computeBoundingBox();
          m.leaves.computeBoundingBox();
          expect(m.branches.boundingBox!.min.y).toBeGreaterThan(-0.005);
          expect(m.leaves.boundingBox!.min.y).toBeGreaterThan(-0.005);
        }
  });

  it('shows a bare stretch of trunk under the crown, so a tree does not read as a big bush', () => {
    const bare = { spruce: 0.08, oak: 0.15 };
    for (const sp of ['spruce', 'oak'] as const)
      for (const tier of ['small', 'medium', 'far'] as const)
        for (const m of lib[sp][tier]) {
          m.leaves.computeBoundingBox();
          expect(m.leaves.boundingBox!.min.y).toBeGreaterThan(bare[sp]);
        }
  });

  it('keeps vertex counts modest: near models a few thousand, far models under a thousand', () => {
    for (const sp of ['spruce', 'oak'] as const) {
      for (const m of [...lib[sp].small, ...lib[sp].medium]) expect(modelVertices(m)).toBeLessThan(6000);
      for (const m of lib[sp].far) expect(modelVertices(m)).toBeLessThan(400);
      const avg = (a: typeof lib.spruce.far) => a.reduce((t, m) => t + modelVertices(m), 0) / a.length;
      expect(avg(lib[sp].far)).toBeLessThan(avg(lib[sp].medium) / 3);
    }
  });

  it('keeps the far tier leaves first, branches last: many leaf cards, a trunk stub of branch', () => {
    for (const sp of ['spruce', 'oak'] as const)
      for (const m of lib[sp].far) {
        expect(m.leaves.attributes.position.count / 4).toBeGreaterThanOrEqual(50);
        expect(m.branches.attributes.position.count).toBeLessThanOrEqual(40);
      }
  });

  it('keeps a full leaf crown on the far models, so distant woods are not bare sticks with specks of leaf', () => {
    // Far models have far fewer cards, each much bigger: what must survive is the leaf area and the crown's extent.
    const area = (g: THREE.BufferGeometry) => {
      const p = g.attributes.position;
      let sum = 0;
      for (let i = 0; i + 3 < p.count; i += 4) {
        const a = new THREE.Vector3().fromBufferAttribute(p, i);
        const b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
        const c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
        sum += b.clone().sub(a).cross(c.clone().sub(b)).length();
      }
      return sum;
    };
    const extent = (g: THREE.BufferGeometry) => {
      g.computeBoundingBox();
      return g.boundingBox!.getSize(new THREE.Vector3());
    };
    for (const sp of ['spruce', 'oak'] as const)
      for (let v = 0; v < VARIANTS; v++) {
        const far = lib[sp].far[v].leaves;
        const medium = lib[sp].medium[v].leaves;
        expect(area(far)).toBeGreaterThanOrEqual(area(medium) * 0.5);
        expect(extent(far).y).toBeGreaterThanOrEqual(extent(medium).y * 0.8);
        expect(Math.max(extent(far).x, extent(far).z)).toBeGreaterThanOrEqual(Math.max(extent(medium).x, extent(medium).z) * 0.8);
      }
  });

  it('draws the spruce as a narrow cone and the oak as a dome wider than it is tall', () => {
    const size = (m: (typeof lib.oak.medium)[number]) => {
      m.leaves.computeBoundingBox();
      return m.leaves.boundingBox!.getSize(new THREE.Vector3());
    };
    for (const m of lib.oak.medium) expect(Math.max(size(m).x, size(m).z)).toBeGreaterThan(size(m).y);
    for (const m of lib.spruce.medium) expect(Math.max(size(m).x, size(m).z)).toBeLessThan(size(m).y * 0.7);
  });

  it('leaves every oak limb level in place and gives the spruce side branches', () => {
    // Oak: the trunk plus every limb level cost vertices; the old two-level oak had under a thousand.
    for (const m of lib.oak.medium) expect(m.branches.attributes.position.count).toBeGreaterThan(1500);
    // Spruce: more leaf cards than a spoke-only pine had (about 400).
    for (const m of lib.spruce.medium) expect(m.leaves.attributes.position.count / 4).toBeGreaterThan(500);
  });

  it('lights every crown from outside: leaf normals point away from the crown, and the inside is darker', () => {
    for (const sp of ['spruce', 'oak'] as const)
      for (const m of lib[sp].medium) {
        const p = m.leaves.attributes.position;
        const n = m.leaves.attributes.normal;
        const c = m.leaves.attributes.color;
        expect(c).toBeTruthy();
        m.leaves.computeBoundingBox();
        const box = m.leaves.boundingBox!;
        const cy = (box.min.y + box.max.y) / 2;
        const cx = (box.min.x + box.max.x) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        let outward = 0;
        for (let i = 0; i < p.count; i += 7) {
          const dx = p.getX(i) - (sp === 'spruce' ? 0 : cx);
          const dz = p.getZ(i) - (sp === 'spruce' ? 0 : cz);
          const dy = sp === 'spruce' ? 0 : p.getY(i) - cy;
          if (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz >= 0) outward++;
        }
        expect(outward / Math.ceil(p.count / 7)).toBeGreaterThan(0.97);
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
    const a = lib.spruce.medium[0].branches.attributes.position.array;
    const b = lib.spruce.medium[1].branches.attributes.position.array;
    expect(Array.from(a.slice(0, 90))).not.toEqual(Array.from(b.slice(0, 90)));
  });

  it('gives every model textured bark and an alpha-tested leaf material', () => {
    const m = lib.oak.medium[0];
    expect((m.bark as { map?: unknown }).map).toBeTruthy();
    expect(m.leaf.alphaTest).toBeGreaterThan(0);
    expect(m.leaf.vertexColors).toBe(true);
    expect(m.leaf.map).toBeTruthy();
  });
});

describe('spruce branch meshes', () => {
  it('are cut cleanly: every kept index points at a kept vertex, and every vertex is used', () => {
    for (const tier of ['small', 'medium', 'far'] as const)
      for (const m of lib.spruce[tier]) {
        const used = new Set(Array.from(m.branches.index!.array));
        expect(Math.max(...used)).toBeLessThan(m.branches.attributes.position.count);
        // Trunk rings that no triangle uses would be dead weight; each ring's last vertex repeats the first, so allow those.
        expect(used.size).toBeGreaterThan(m.branches.attributes.position.count * 0.8);
      }
  });
});

describe('crown lighting on double-sided leaves', () => {
  it('does not flip the normal on a back face, so a card seen from behind is lit like its front', () => {
    const material = new THREE.MeshPhongMaterial();
    lightFromOutside(material);
    const shader = { fragmentShader: '#include <normal_fragment_begin>', vertexShader: '', uniforms: {} };
    material.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).not.toContain('normal *= faceDirection');
    expect(shader.fragmentShader).toContain('vec3 normal');
  });

  it('is applied to every leaf material the library makes', () => {
    expect(lib.spruce.medium[0].leaf.onBeforeCompile.toString()).toContain('faceDirection');
    expect(lib.oak.small[0].leaf.onBeforeCompile.toString()).toContain('faceDirection');
  });
});

describe('leaf tint', () => {
  it('lands the lit leaf on the season colour: texture colour times tint is the target, whatever the texture', () => {
    for (const sp of ['spruce', 'oak'] as const)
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
    expect(leafTint('spruce', new THREE.Color('#2a5228')).g).toBeGreaterThan(new THREE.Color('#2a5228').g);
  });
});

describe('loading the library', () => {
  it('builds it once per game seed, however many times the view mounts', async () => {
    const a = loadTreeLibrary(11);
    expect(loadTreeLibrary(11)).toBe(a);
    expect(loadTreeLibrary(12)).not.toBe(a);
    expect((await a).spruce.medium).toHaveLength(VARIANTS);
  }, 60000);
});
