import balance from '../sim/balance.json';
import * as THREE from 'three';
import { BERRY_COLORS, BERRY_RADIUS, BUSH_HEIGHT, BUSH_SPREAD, berryColorAt, berryCount, bushKey, bushLaden, bushLeafLook, bushModel, bushVariant, setBushLibrary } from './bushes';
import { LOOKS } from './looks';

const FULL = balance.nodes.bush.amount;

const D = balance.daysPerSeason;
const bush = (amount: number) => ({ id: 1, kind: 'bush' as const, x: 3, y: 4, amount });

describe('bush look', () => {
  it('shows berries only on a full-enough bush in summer and autumn', () => {
    expect(bushLaden(D, bush(5))).toBe(true);
    expect(bushLaden(2 * D, bush(5))).toBe(true);
    expect(bushLaden(0, bush(5))).toBe(false); // spring
    expect(bushLaden(3 * D, bush(5))).toBe(false); // winter
    expect(bushLaden(D, bush(0))).toBe(false); // picked clean
  });

  it('redraws when berries come, go or are picked down', () => {
    expect(bushKey(D, bush(5))).not.toBe(bushKey(0, bush(5)));
    expect(bushKey(D, bush(5))).not.toBe(bushKey(D, bush(0)));
    expect(bushKey(D, bush(10))).not.toBe(bushKey(D, bush(2)));
    expect(bushKey(D, bush(5))).toBe(bushKey(D + 3, bush(5)));
  });

  it('builds a model tagged with its node, with berries only when laden', () => {
    const berries = (g: ReturnType<typeof bushModel>) => g.getObjectByName('berries');
    const laden = bushModel(bush(5), true);
    expect(laden.userData.nodeId).toBe(1);
    expect(berries(laden)).toBeDefined();
    expect(berries(bushModel(bush(5), false))).toBeUndefined();
  });
  it('puts its berries in the shade of whatever stands between them and the sun', () => {
    for (const b of bushModel(bush(5), true).getObjectByName('berries')!.children) expect(b.receiveShadow).toBe(true);
  });
});

describe('bush variants and seasons', () => {
  it('picks the same Bush 1/2/3 variant for a node every time, from the game seed', () => {
    const picks = (seed: number) => Array.from({ length: 60 }, (_, id) => bushVariant(seed, id));
    expect(picks(7)).toEqual(picks(7));
    expect(picks(7)).not.toEqual(picks(8));
    for (const v of picks(7)) expect([0, 1, 2]).toContain(v);
    expect(new Set(picks(7)).size).toBe(3);
  });

  it('is fresh in spring, deep in summer, turns in autumn and is bare in winter', () => {
    const look = (s: 'spring' | 'summer' | 'autumn' | 'winter') => bushLeafLook(s, 3);
    expect(look('spring').visible && look('summer').visible && look('autumn').visible).toBe(true);
    expect(look('winter').visible).toBe(false);
    expect(new Set([look('spring').color, look('summer').color, look('autumn').color]).size).toBe(3);
  });

  it('thins the berries out as the bush is picked, and has none when clean', () => {
    const counts = [0, 1, 3, 5, 8, 10].map((a) => berryCount(a));
    expect(counts[0]).toBe(0);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
    expect(berryCount(FULL)).toBeGreaterThan(berryCount(1));
    // Same count for every amount that shares a bushKey, so a redraw is never needed in between.
    for (let a = 1; a <= FULL; a++) for (let b = 1; b <= FULL; b++) if (bushKey(D, bush(a)) === bushKey(D, bush(b))) expect(berryCount(a)).toBe(berryCount(b));
  });

  it('uses the toy mound until the library has loaded', () => {
    setBushLibrary(null, 1);
    const g = bushModel(bush(5), true);
    expect(g.getObjectByName('bush-ez')).toBeUndefined();
    expect(bushKey(D, bush(5))).toBe('1|laden|' + Math.min(4, Math.ceil((5 / FULL) * 4)));
  });
});

describe('bushVariant with large game seeds', () => {
  it('hashes in exact 32-bit arithmetic, so a seed past 2^32 keeps its low bits', () => {
    for (let id = 0; id < 50; id++) expect(bushVariant(4_000_000_000 + 2 ** 32, id)).toBe(bushVariant(4_000_000_000, id));
  });
});

describe('bush visibility', () => {
  const lum = (hex: string) => {
    const c = new THREE.Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };

  it('has leaves a lot darker than the meadow, so a bush stands out against the grass', () => {
    for (const season of ['spring', 'summer'] as const) {
      for (let id = 0; id < 20; id++) {
        const leaf = bushLeafLook(season, id).color;
        expect(lum(LOOKS[season].meadow) - lum(leaf)).toBeGreaterThan(0.22);
      }
    }
  });

  it('is taller and wider than before', () => {
    expect(BUSH_HEIGHT).toBeGreaterThanOrEqual(0.25);
    expect(BUSH_SPREAD).toBeGreaterThan(1.2);
  });
});

describe('berry size and colour', () => {
  const meshes = (g: ReturnType<typeof bushModel>) => g.getObjectByName('berries')!.children as THREE.Mesh[];

  it('draws berries small against the bush: under a tenth of its height across', () => {
    expect(BERRY_RADIUS * 2).toBeLessThan(BUSH_HEIGHT / 10);
    for (const b of meshes(bushModel(bush(5), true))) expect((b.geometry as THREE.SphereGeometry).parameters.radius).toBe(BERRY_RADIUS);
  });

  it('keeps berries big enough to notice from the camera', () => {
    expect(BERRY_RADIUS).toBeGreaterThanOrEqual(0.01);
  });

  it('colours berries from a palette with red, blue and more than one red', () => {
    expect(BERRY_COLORS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(BERRY_COLORS).size).toBe(BERRY_COLORS.length);
    const seen = new Set<string>();
    for (let x = 0; x < 40; x += 0.37) for (let y = 0; y < 40; y += 0.41) seen.add(berryColorAt(x, y));
    for (const c of BERRY_COLORS) expect(seen.has(c)).toBe(true);
    for (const c of seen) expect(BERRY_COLORS).toContain(c);
  });

  it('groups colours into patches: near points agree far more often than far ones', () => {
    let near = 0;
    let far = 0;
    let n = 0;
    for (let x = 0; x < 30; x += 0.5) {
      for (let y = 0; y < 30; y += 0.5) {
        n++;
        if (berryColorAt(x, y) === berryColorAt(x + 0.03, y + 0.03)) near++;
        if (berryColorAt(x, y) === berryColorAt(x + 7.3, y + 5.1)) far++;
      }
    }
    expect(near / n).toBeGreaterThan(0.75);
    expect(near).toBeGreaterThan(far * 2);
  });

  it('is deterministic, and a berry mesh wears the colour of its spot', () => {
    expect(berryColorAt(3.2, 4.1)).toBe(berryColorAt(3.2, 4.1));
    for (const b of meshes(bushModel(bush(5), true))) {
      const c = (b.material as THREE.MeshStandardMaterial).color.getHexString();
      expect(BERRY_COLORS.map((x) => x.slice(1).toLowerCase())).toContain(c);
    }
  });
});
