import * as THREE from 'three';
import { crownNormals, crownShade, leadingBranches, leafCardCount, liftLeafCards, thinLeafCards, trunkStub } from './treeGeometry';

/** `n` unit leaf cards (4 vertices, 6 indices each) laid out along x, like EZ-Tree's. */
function cards(n: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = i * 2 - n;
    pos.push(x - 0.5, 1, 0, x - 0.5, 0, 0, x + 0.5, 0, 0, x + 0.5, 1, 0);
    uv.push(0, 1, 0, 0, 1, 0, 1, 1);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** The indices EZ-Tree builds for one branch of `sections` rings of `segments` quads, whose vertices start at `offset`. */
function branchIndices(offset: number, sections: number, segments: number): number[] {
  const out: number[] = [];
  const n = segments + 1;
  for (let i = 0; i < sections; i++)
    for (let j = 0; j < segments; j++) {
      const v1 = offset + i * n + j;
      const v2 = v1 + 1;
      out.push(v1, v1 + n, v2, v2, v1 + n, v2 + n);
    }
  return out;
}

describe('crown normals', () => {
  const positions = [3, 4, 0, -3, 4, 0, 0, 4, 3, 0, 4, -3, 0, 9, 0, 0, -1, 2];

  it('points every normal away from the crown centre', () => {
    const n = crownNormals(positions, [0, 4, 0]);
    for (let i = 0; i < positions.length; i += 3) {
      const out = new THREE.Vector3(positions[i], positions[i + 1] - 4, positions[i + 2]);
      const normal = new THREE.Vector3(n[i], n[i + 1], n[i + 2]);
      expect(normal.length()).toBeCloseTo(1, 5);
      expect(normal.dot(out)).toBeGreaterThan(0);
    }
  });

  it('points straight up for a leaf at the centre', () => {
    const n = crownNormals([0, 4, 0], [0, 4, 0]);
    expect(Array.from(n)).toEqual([0, 1, 0]);
  });

  it('points a column crown away from its axis and slightly up', () => {
    const n = crownNormals(positions.slice(0, 12), [0, 4, 0], { axis: true, lift: 0.3 });
    for (let i = 0; i < 12; i += 3) {
      const out = new THREE.Vector2(positions[i], positions[i + 2]);
      expect(new THREE.Vector2(n[i], n[i + 2]).dot(out)).toBeGreaterThan(0);
      expect(n[i + 1]).toBeGreaterThan(0);
    }
  });
});

describe('crown shade', () => {
  it('darkens leaves towards the inside and the bottom of the crown', () => {
    const shade = crownShade([5, 8, 0, 0.2, 4, 0, 5, 0.5, 0], [0, 4, 0], { radius: 5, bottom: 0, top: 8 });
    const [outerTop, inner, outerBottom] = [shade[0], shade[3], shade[6]];
    expect(inner).toBeLessThan(outerTop);
    expect(outerBottom).toBeLessThan(outerTop);
    for (const v of shade) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('leaf card helpers', () => {
  it('counts cards', () => {
    expect(leafCardCount(cards(7))).toBe(7);
  });

  it('keeps every k-th card and makes the kept ones bigger around their own centre', () => {
    const g = thinLeafCards(cards(12), 3, 2);
    expect(leafCardCount(g)).toBe(4);
    expect(g.index!.count).toBe(4 * 6);
    expect(g.attributes.uv.count).toBe(16);
    const p = g.attributes.position;
    // The first card was 1 wide and 1 tall centred on (-12, 0.5); now it is 2 by 2 about the same centre.
    expect(p.getX(2) - p.getX(0)).toBeCloseTo(2, 5);
    expect(p.getY(0) - p.getY(1)).toBeCloseTo(2, 5);
    expect((p.getX(0) + p.getX(2)) / 2).toBeCloseTo(-12, 5);
    expect((p.getY(0) + p.getY(1)) / 2).toBeCloseTo(0.5, 5);
  });

  it('does not change the geometry it was given', () => {
    const src = cards(6);
    thinLeafCards(src, 2, 2);
    expect(leafCardCount(src)).toBe(6);
  });
});

describe('trunk stub', () => {
  it('keeps only the first branch of a branch mesh', () => {
    const g = new THREE.BufferGeometry();
    // A trunk of 2 sections of 3 segments (3 * 4 vertices, 2 * 3 * 6 indices), then a second branch.
    const count = 12 + 8;
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(count * 3).fill(0), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(count * 3).fill(0), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(count * 2).fill(0), 2));
    g.setIndex([...branchIndices(0, 2, 3), ...branchIndices(12, 1, 3)]);
    const stub = trunkStub(g, 2, 3);
    expect(stub.attributes.position.count).toBe(12);
    expect(stub.index!.count).toBe(36);
    expect(Math.max(...Array.from(stub.index!.array))).toBeLessThan(12);
  });
});

describe('trunk stub height', () => {
  it('can keep only the lower sections of the trunk', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12 * 3).fill(0), 3));
    g.setIndex(branchIndices(0, 2, 3));
    const stub = trunkStub(g, 2, 3, 1);
    expect(stub.attributes.position.count).toBe(8);
    expect(stub.index!.count).toBe(18);
  });
});

describe('leading branches', () => {
  it('keeps the trunk and the first level of a branch mesh and drops the rest', () => {
    const g = new THREE.BufferGeometry();
    // A trunk of 2 sections of 3 segments (12 vertices, 36 indices), two spokes of 1 section of 3 segments (8, 18 each), then twigs.
    const count = 12 + 16 + 8;
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(count * 3).fill(0), 3));
    g.setIndex([...branchIndices(0, 2, 3), ...branchIndices(12, 1, 3), ...branchIndices(20, 1, 3), ...branchIndices(28, 1, 1)]);
    const kept = leadingBranches(g, [
      [2, 3, 1],
      [1, 3, 2],
    ]);
    expect(kept.attributes.position.count).toBe(28);
    expect(kept.index!.count).toBe(72);
  });
});

describe('slicing keeps the attribute layout', () => {
  it('keeps the normalized flag and the index array type', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12 * 3).fill(0), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(12 * 3), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(branchIndices(0, 2, 3)), 1));
    const stub = trunkStub(g, 2, 3);
    expect(stub.attributes.color.normalized).toBe(true);
    expect(stub.index!.array).toBeInstanceOf(Uint16Array);
  });

  it('returns the whole mesh if the sizes do not fit its indices, instead of cutting through a branch', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12 * 3).fill(0), 3));
    // The first six indices already reach vertex 6, past the four a one-quad branch has: the sizes do not fit this mesh.
    g.setIndex([0, 1, 2, 2, 1, 6, 6, 7, 8, 8, 7, 9]);
    const kept = leadingBranches(g, [[1, 1, 1]]);
    expect(kept.attributes.position.count).toBe(12);
    expect(kept.index!.count).toBe(12);
  });
});

describe('lifting low leaf cards', () => {
  const bottoms = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position;
    return Array.from({ length: leafCardCount(g) }, (_, c) => Math.min(...[0, 1, 2, 3].map((v) => p.getY(c * 4 + v))));
  };

  it('moves a card that reaches below the floor up until its bottom sits on the floor, keeping its shape', () => {
    const g = cards(2);
    g.translate(0, -0.6, 0); // both cards span y -0.6 to 0.4
    const p = g.attributes.position;
    p.setY(4, 2); // the second card is taller: one corner reaches up to 2
    liftLeafCards(g, 0.2);
    expect(bottoms(g)).toEqual([0.2, 0.2].map((v) => expect.closeTo(v, 5)));
    // The first card moved up by 0.8 as a whole: its top went from 0.4 to 1.2.
    expect(p.getY(0)).toBeCloseTo(1.2, 5);
    expect(p.getY(4)).toBeCloseTo(2.8, 5);
  });

  it('squashes a card too tall to fit between the floor and the ceiling, so a crown keeps its height', () => {
    const g = cards(1);
    g.scale(1, 3, 1); // y 0 to 3
    g.translate(0, -1, 0); // y -1 to 2
    liftLeafCards(g, 0.5, 2);
    const ys = [0, 1, 2, 3].map((v) => g.attributes.position.getY(v));
    expect(Math.min(...ys)).toBeCloseTo(0.5, 5);
    expect(Math.max(...ys)).toBeCloseTo(2, 5);
  });

  it('leaves cards that are already above the floor where they are', () => {
    const g = cards(3);
    const before = Array.from(g.attributes.position.array);
    liftLeafCards(g, 0);
    expect(Array.from(g.attributes.position.array)).toEqual(before);
  });
});
