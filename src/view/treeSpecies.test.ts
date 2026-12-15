import { generateMap, type GameMap } from '../sim/map';
import { FOLIAGE } from './looks';
import { NEAR_MARGIN, NEAR_RADIUS, VARIANTS, isNearTree, leafLook, treeSpeciesAt, type Species, pickVariant, speciesOf, tierFor, treeHeight, tunedOptions, variantSeeds } from './treeSpecies';

describe('species and variant choice', () => {
  it('draws conifers as pines and broadleaf trees as oaks', () => {
    expect(speciesOf(true)).toBe('pine');
    expect(speciesOf(false)).toBe('oak');
  });

  it('picks a variant in range, the same one for the same place, and uses them all', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const v = pickVariant(i * 0.37, i * 1.13);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(VARIANTS);
      expect(pickVariant(i * 0.37, i * 1.13)).toBe(v);
      seen.add(v);
    }
    expect(seen.size).toBe(VARIANTS);
  });
});

describe('which model a tree uses', () => {
  it('maps stages to a model tier: stump trunk, small for young, medium for mature', () => {
    expect(tierFor('stump', false)).toBe('stump');
    expect(tierFor('sapling', false)).toBe('small');
    expect(tierFor('young', false)).toBe('small');
    expect(tierFor('mature', false)).toBe('medium');
    expect(tierFor('gone', false)).toBe('none');
  });

  it('draws the woods on the hills like the forest: the full model near the camera focus, the thin one far away', () => {
    expect(tierFor('mature', true, true)).toBe('medium');
    expect(tierFor('mature', true, false)).toBe('far');
    expect(tierFor('gone', true)).toBe('none');
  });

  it('draws wild trees far from the camera focus with the thin far model, but keeps stumps and gone trees as they are', () => {
    expect(tierFor('mature', false, false)).toBe('far');
    expect(tierFor('young', false, false)).toBe('far');
    expect(tierFor('stump', false, false)).toBe('stump');
    expect(tierFor('gone', false, false)).toBe('none');
    expect(tierFor('mature', false, true)).toBe('medium');
  });

  it('draws mature trees taller than young ones', () => {
    for (const sp of ['pine', 'oak'] as const) expect(treeHeight(sp, 'medium')).toBeGreaterThan(treeHeight(sp, 'small'));
  });
});

describe('variant seeds', () => {
  it('are reproducible from the game seed and differ between seeds, species and variants', () => {
    expect(variantSeeds(7, 'pine')).toEqual(variantSeeds(7, 'pine'));
    expect(variantSeeds(7, 'pine')).toHaveLength(VARIANTS);
    expect(variantSeeds(7, 'pine')).not.toEqual(variantSeeds(8, 'pine'));
    expect(variantSeeds(7, 'pine')).not.toEqual(variantSeeds(7, 'oak'));
    expect(new Set(variantSeeds(7, 'oak')).size).toBe(VARIANTS);
  });
});

describe('seasonal leaf look', () => {
  it('keeps pines leafy all year, whitened in winter', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const look = leafLook('pine', season, 0.4, 0);
      expect(look.visible).toBe(true);
    }
    expect(leafLook('pine', 'winter', 0.4, 0).color).toBe(FOLIAGE.winter.conifer);
    expect(leafLook('pine', 'summer', 0.4, 0).color).toBe(FOLIAGE.summer.conifer);
  });

  it('makes oaks bare in winter and leafy otherwise', () => {
    expect(leafLook('oak', 'winter', 0.4, 0).visible).toBe(false);
    for (const season of ['spring', 'summer', 'autumn'] as const) expect(leafLook('oak', season, 0.4, 0).visible).toBe(true);
  });

  it('takes oak colours from FOLIAGE, with autumn varying from tree to tree', () => {
    expect(FOLIAGE.spring.broad).toContain(leafLook('oak', 'spring', 0.1, 3).color);
    expect(FOLIAGE.summer.broad).toContain(leafLook('oak', 'summer', 0.9, 3).color);
    const autumn = new Set<string>();
    for (let i = 0; i < 40; i++) autumn.add(leafLook('oak', 'autumn', i / 40, i).color);
    expect(autumn.size).toBe(FOLIAGE.autumn.broad!.length);
  });
});

describe('tuned EZ-Tree options', () => {
  const preset = () => ({
    leaves: { count: 30, size: 1 },
    branch: {
      levels: 3,
      children: { 0: 80, 1: 3, 2: 5 },
      sections: { 0: 12, 1: 10, 2: 8, 3: 6 },
      segments: { 0: 8, 1: 6, 2: 4, 3: 3 },
    },
  });

  it('thins out leaves, branches and mesh detail, and thinner still for the far version', () => {
    const near = tunedOptions(preset(), 'pine', 'medium');
    const far = tunedOptions(preset(), 'pine', 'far');
    expect(near.leaves.count).toBeLessThan(30);
    // Far trees have far fewer branch tips, so they carry more leaves per tip to keep a crown (see ezTreeLibrary.test.ts).
    expect(far.leaves.count).toBeGreaterThanOrEqual(near.leaves.count);
    expect(far.branch.children[0]).toBeLessThan(near.branch.children[0]);
    expect(far.branch.segments[0]).toBeLessThanOrEqual(near.branch.segments[0]);
    expect(near.branch.segments[0]).toBeLessThan(8);
  });

  it('keeps some foliage on far pines, so distant woods are not bare sticks', () => {
    const rich = { ...preset(), leaves: { count: 400, size: 1 } };
    expect(tunedOptions(rich, 'pine', 'far').leaves.count).toBeGreaterThan(8);
  });

  it('keeps far trees close to the near ones in foliage, so the swap between models is hard to see', () => {
    const rich = { ...preset(), leaves: { count: 400, size: 1 } };
    for (const species of ['pine', 'oak'] as const) {
      const near = tunedOptions(rich, species, 'medium').leaves.count;
      expect(tunedOptions(rich, species, 'far').leaves.count).toBeGreaterThanOrEqual(near * 0.5);
    }
  });

  it('makes the remaining leaves bigger to make up for the ones taken out', () => {
    const near = tunedOptions(preset(), 'oak', 'medium');
    const far = tunedOptions(preset(), 'oak', 'far');
    expect(near.leaves.size).toBeGreaterThan(1);
    expect(far.leaves.size).toBeGreaterThan(near.leaves.size);
  });

  it('does not change the preset it was given', () => {
    const p = preset();
    tunedOptions(p, 'oak', 'far');
    expect(p).toEqual(preset());
  });
});

describe('species by elevation', () => {
  const styles = {
    flat: { relief: 0.3, hillCount: 0 },
    rolling: {},
    hilly: { relief: 2.8, hillCount: 2.8, hillHeight: 2.4 },
  };
  const maps = (style: object) => [1, 7, 42, 99].map((seed) => generateMap(seed, undefined, style));
  const share = (map: GameMap, inside: boolean, pick: Species) => {
    let n = 0;
    let hit = 0;
    for (let x = -40; x < map.width + 40; x += 2) {
      for (let z = -40; z < map.height + 40; z += 2) {
        const within = x >= 0 && z >= 0 && x <= map.width && z <= map.height;
        if (within !== inside) continue;
        n++;
        if (treeSpeciesAt(map, x, z) === pick) hit++;
      }
    }
    return hit / n;
  };

  it('is deterministic', () => {
    const map = generateMap(5);
    expect(treeSpeciesAt(map, 31.2, 40.7)).toBe(treeSpeciesAt(map, 31.2, 40.7));
    expect(treeSpeciesAt(generateMap(5), 31.2, 40.7)).toBe(treeSpeciesAt(map, 31.2, 40.7));
  });

  it('grows oak on low ground and spruce high up', () => {
    const map = generateMap(5);
    const low = { ...map, heights: map.heights!.map(() => 0) };
    expect(treeSpeciesAt(low, 40, 30)).toBe('oak');
    const high = { ...map, hills: 1 };
    let spruce = 0;
    for (let x = -40; x < -20; x++) if (treeSpeciesAt(high, x, 30) === 'pine') spruce++;
    expect(spruce).toBeGreaterThan(15);
  });

  it('keeps the playable map mostly oak and the surrounding hills mostly spruce on a flat map', () => {
    for (const map of maps(styles.flat)) {
      expect(share(map, true, 'oak')).toBeGreaterThan(0.9);
      expect(share(map, false, 'pine')).toBeGreaterThan(0.6);
    }
  });

  it('puts valleys in oak and the higher hills in spruce on a rolling map', () => {
    for (const map of maps(styles.rolling)) {
      expect(share(map, true, 'oak')).toBeGreaterThan(0.6);
      expect(share(map, false, 'pine')).toBeGreaterThan(0.8);
    }
  });

  it('shows both species inside a very hilly map', () => {
    for (const map of maps(styles.hilly)) {
      expect(share(map, true, 'oak')).toBeGreaterThan(0.2);
      expect(share(map, true, 'pine')).toBeGreaterThan(0.1);
    }
  });

  it('does not mix species: neighbours one unit apart almost always match', () => {
    for (const style of Object.values(styles)) {
      for (const map of maps(style)) {
        let pairs = 0;
        let differ = 0;
        for (let x = -40; x < map.width + 40; x += 1.5) {
          for (let z = -40; z < map.height + 40; z += 1.5) {
            pairs++;
            if (treeSpeciesAt(map, x, z) !== treeSpeciesAt(map, x + 1, z)) differ++;
          }
        }
        expect(differ / pairs).toBeLessThan(0.05);
      }
    }
  });

  it('does not follow building pads, which only level the ground', () => {
    const map = generateMap(5);
    const padded = { ...map, pads: [{ x: 40, y: 30, w: 10, h: 10, rot: 0, level: 9, blend: 3 }] } as unknown as GameMap;
    expect(treeSpeciesAt(padded, 40, 30)).toBe(treeSpeciesAt(map, 40, 30));
  });
});

describe('near/far hysteresis', () => {
  it('switches a far tree to the near model inside the radius', () => {
    expect(isNearTree(false, NEAR_RADIUS - 0.1)).toBe(true);
    expect(isNearTree(false, NEAR_RADIUS + 0.1)).toBe(false);
  });

  it('keeps a near tree on the full model a little past the radius, so a camera hovering at the edge does not flip it', () => {
    expect(isNearTree(true, NEAR_RADIUS + NEAR_MARGIN / 2)).toBe(true);
    expect(isNearTree(true, NEAR_RADIUS + NEAR_MARGIN + 0.1)).toBe(false);
    expect(isNearTree(false, NEAR_RADIUS + NEAR_MARGIN / 2)).toBe(false);
  });

  it('draws trees from further out than before', () => {
    expect(NEAR_RADIUS).toBeGreaterThan(24);
  });
});
