import { generateMap, type GameMap } from '../sim/map';
import { FOLIAGE } from './looks';
import { NEAR_MARGIN, NEAR_RADIUS, VARIANTS, crownSpread, isNearTree, leafLook, pickRadius, treeSpeciesAt, type Species, pickVariant, speciesOf, tierFor, treeHeight, tunedOptions, variantSeeds } from './treeSpecies';

describe('species and variant choice', () => {
  it('draws conifers as spruces and broadleaf trees as oaks', () => {
    expect(speciesOf(true)).toBe('spruce');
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
  it('maps stages to a model tier: gone trees none, small for young, medium for mature', () => {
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

  it('draws wild trees far from the camera focus with the thin far model, but keeps gone trees as they are', () => {
    expect(tierFor('mature', false, false)).toBe('far');
    expect(tierFor('young', false, false)).toBe('far');
    expect(tierFor('gone', false, false)).toBe('none');
    expect(tierFor('mature', false, true)).toBe('medium');
  });

  it('draws mature trees taller than young ones', () => {
    for (const sp of ['spruce', 'oak'] as const) expect(treeHeight(sp, 'medium')).toBeGreaterThan(treeHeight(sp, 'small'));
  });
});

describe('variant seeds', () => {
  it('are reproducible from the game seed and differ between seeds, species and variants', () => {
    expect(variantSeeds(7, 'spruce')).toEqual(variantSeeds(7, 'spruce'));
    expect(variantSeeds(7, 'spruce')).toHaveLength(VARIANTS);
    expect(variantSeeds(7, 'spruce')).not.toEqual(variantSeeds(8, 'spruce'));
    expect(variantSeeds(7, 'spruce')).not.toEqual(variantSeeds(7, 'oak'));
    expect(new Set(variantSeeds(7, 'oak')).size).toBe(VARIANTS);
  });
});

describe('seasonal leaf look', () => {
  it('keeps spruces leafy all year, whitened in winter', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const look = leafLook('spruce', season, 0.4, 0);
      expect(look.visible).toBe(true);
    }
    expect(leafLook('spruce', 'winter', 0.4, 0).color).toBe(FOLIAGE.winter.conifer);
    expect(leafLook('spruce', 'summer', 0.4, 0).color).toBe(FOLIAGE.summer.conifer);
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
    leaves: { count: 30, size: 1, start: 0.1, angle: 40 },
    branch: {
      levels: 3,
      children: { 0: 80, 1: 3, 2: 5 },
      sections: { 0: 12, 1: 10, 2: 8, 3: 6 },
      segments: { 0: 8, 1: 6, 2: 4, 3: 3 },
      start: { 1: 0.3, 2: 0.14, 3: 0.3 },
      angle: { 1: 54, 2: 43, 3: 32 },
      length: { 0: 65, 1: 30, 2: 17, 3: 7 },
      radius: { 0: 3, 1: 0.7, 2: 0.7, 3: 0.7 },
      force: { strength: -0.02 },
    },
  });
  const TIERS = ['small', 'medium', 'far'] as const;

  it('thins out leaves and mesh detail for near models', () => {
    for (const sp of ['spruce', 'oak'] as const) {
      const near = tunedOptions(preset(), sp, 'medium');
      expect(near.branch.segments[0]).toBeLessThan(8);
      expect(near.branch.sections[0]).toBeLessThan(12);
    }
    expect(tunedOptions(preset(), 'oak', 'medium').leaves.count).toBeLessThan(30);
  });

  it('never cuts the oak branch levels: fewer levels make a longer, thinner trunk, not a simpler tree', () => {
    for (const tier of TIERS) expect(tunedOptions(preset(), 'oak', tier).branch.levels).toBe(3);
  });

  it('keeps far trees close to the near ones in foliage, so the swap between models is hard to see', () => {
    const rich = { ...preset(), leaves: { count: 400, size: 1 } };
    for (const species of ['spruce', 'oak'] as const) {
      const near = tunedOptions(rich, species, 'medium').leaves.count;
      expect(tunedOptions(rich, species, 'far').leaves.count).toBeGreaterThanOrEqual(near * 0.5);
    }
  });

  it('thins the oak with fewer children and fewer, larger leaf cards', () => {
    const o = tunedOptions(preset(), 'oak', 'medium');
    expect(o.branch.children[1]).toBeLessThanOrEqual(3);
    expect(o.branch.children[2]).toBeLessThanOrEqual(5);
    expect(o.leaves.size).toBeGreaterThan(1);
    expect(o.leaves.count).toBeLessThan(30);
  });

  it('gives the spruce drooping side branches that start a little way up the trunk, not at the ground', () => {
    for (const tier of TIERS) {
      const o = tunedOptions(preset(), 'spruce', tier);
      expect(o.branch.levels).toBeGreaterThanOrEqual(2);
      expect(o.branch.start[1]).toBeGreaterThanOrEqual(0.15);
      expect(o.branch.start[1]).toBeLessThanOrEqual(0.25);
      expect(o.branch.angle[1]).toBeGreaterThanOrEqual(95);
      expect(o.branch.force.strength).toBeLessThan(0);
      expect(o.branch.children[1]).toBeGreaterThan(0);
      expect(o.leaves.count).toBeGreaterThanOrEqual(2);
    }
  });

  it('shapes the spruce as a cone: spokes are much shorter than the trunk is tall', () => {
    const o = tunedOptions(preset(), 'spruce', 'medium');
    expect(o.branch.length[1]).toBeLessThan(o.branch.length[0] * 0.4);
  });

  it('draws the far tier from the medium shape, so a hill wood has the crown outline of the trees up close', () => {
    for (const sp of ['spruce', 'oak'] as const) expect(tunedOptions(preset(), sp, 'far')).toEqual(tunedOptions(preset(), sp, 'medium'));
  });

  it('gives young trees fewer branches than mature ones', () => {
    for (const sp of ['spruce', 'oak'] as const) {
      const small = tunedOptions(preset(), sp, 'small');
      const medium = tunedOptions(preset(), sp, 'medium');
      expect(small.branch.children[0]).toBeLessThanOrEqual(medium.branch.children[0]);
      expect(small.leaves.count).toBeLessThanOrEqual(medium.leaves.count);
    }
  });

  it('does not write NaN when a preset has fewer branch levels than the oak table', () => {
    const p = preset();
    p.branch.levels = 2;
    delete (p.branch.children as Record<number, number>)[2];
    const o = tunedOptions(p, 'oak', 'small');
    for (const v of Object.values(o.branch.children)) expect(Number.isNaN(v)).toBe(false);
  });

  it('does not change the preset it was given', () => {
    const p = preset();
    for (const tier of TIERS) tunedOptions(p, 'oak', tier);
    tunedOptions(p, 'spruce', 'medium');
    expect(p).toEqual(preset());
  });
});

describe('crown shape', () => {
  it('has the oak crown wider than it is tall and the spruce a narrow cone', () => {
    expect(crownSpread('oak')).toBeGreaterThan(1);
    expect(crownSpread('spruce')).toBeLessThanOrEqual(1);
  });

  it('gives pick volumes wide enough for each crown', () => {
    expect(pickRadius('oak')).toBeGreaterThan(pickRadius('spruce'));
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
    for (let x = -40; x < -20; x++) if (treeSpeciesAt(high, x, 30) === 'spruce') spruce++;
    expect(spruce).toBeGreaterThan(15);
  });

  // Compared with each other, not with fixed shares, so retuning the terrain or the tree line does not break them.
  it('only ever turns oak to spruce as the land rises, never back', () => {
    const map = { ...generateMap(5), streams: [], regions: [] }; // by the water the land is held down to it, however high the rest
    const raised = (by: number) => ({ ...map, heights: map.heights!.map(() => by) });
    const steps = [0, 0.5, 1, 1.5, 2, 2.5, 4].map(raised);
    for (let x = 4; x < map.width; x += 7) {
      for (let z = 4; z < map.height; z += 7) {
        const grown = steps.map((m) => treeSpeciesAt(m, x, z));
        const first = grown.indexOf('spruce');
        expect(first).toBeGreaterThan(0);
        expect(grown.slice(first).every((g) => g === 'spruce')).toBe(true);
      }
    }
  });

  it('grows more spruce on the surrounding hills than on a flat map, with oak the commoner tree there', () => {
    for (const map of maps(styles.flat)) {
      expect(share(map, false, 'spruce')).toBeGreaterThan(share(map, true, 'spruce'));
      expect(share(map, true, 'oak')).toBeGreaterThan(0.5);
    }
  });

  it('grows both species inside a very hilly map', () => {
    for (const map of maps(styles.hilly)) {
      expect(share(map, true, 'oak')).toBeGreaterThan(0);
      expect(share(map, true, 'spruce')).toBeGreaterThan(0);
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

  it('never has less spruce on the same land with a lower tree line', () => {
    const map = generateMap(5, undefined, styles.hilly);
    let lower = 0;
    let higher = 0;
    for (let x = -40; x < map.width + 40; x += 3) {
      for (let z = -40; z < map.height + 40; z += 3) {
        const low = treeSpeciesAt({ ...map, treeLine: 0.7 }, x, z);
        const high = treeSpeciesAt({ ...map, treeLine: 5 }, x, z);
        if (high === 'spruce') expect(low).toBe('spruce');
        if (low === 'spruce') lower++;
        if (high === 'spruce') higher++;
      }
    }
    expect(lower).toBeGreaterThan(higher);
  });

  it('gives a map without a tree line of its own, as in older saves, the one it had', () => {
    const map = generateMap(5, undefined, styles.hilly);
    for (let x = -40; x < map.width + 40; x += 3) {
      for (let z = -40; z < map.height + 40; z += 3) expect(treeSpeciesAt(map, x, z)).toBe(treeSpeciesAt({ ...map, treeLine: 1.5 }, x, z));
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
