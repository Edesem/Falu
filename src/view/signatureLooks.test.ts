import * as THREE from 'three';
import { HUNGARIAN_STYLES } from '../sim/regionalStyles';
import type { Villager } from '../sim/state';
import { COSTUMES, costumeProblems, dress } from './costume';
import { outfitFor } from './outfits';
import { makePerson, makePersonUnmerged } from './people';

const young = { stage: 'adult', married: false } as const;
const married = { stage: 'adult', married: true } as const;
const elder = { stage: 'elder', married: true } as const;
const light = (hex: string) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
const hungarianWoman = (style: (typeof HUNGARIAN_STYLES)[number], wearer: Parameters<typeof outfitFor>[3]) => outfitFor('hungarian', true, 3, wearer, style);

describe('signature looks (design doc, Art direction)', () => {
  it('has a costume for every Hungarian style, each saying where it comes from', () => {
    for (const style of HUNGARIAN_STYLES) expect(COSTUMES[`hungarian-${style}`]?.source, style).toBeTruthy();
    for (const [name, c] of Object.entries(COSTUMES)) expect(c.source, name).toBeTruthy();
  });

  it('Kalotaszeg: a girl wears the párta and red boots, an older woman black boots, a man a feathered hat and a trimmed coat', () => {
    expect(hungarianWoman('kalotaszeg', young)).toMatchObject({ hat: 'parta' });
    expect(light(hungarianWoman('kalotaszeg', young).boots!)).toBeGreaterThan(light(hungarianWoman('kalotaszeg', elder).boots!));
    expect(outfitFor('hungarian', false, 3, young, 'kalotaszeg')).toMatchObject({ hat: 'featherHat', coat: expect.any(String), trim: expect.any(String) });
  });

  it('Szék: red and black, a black vest with red ribbons, and men in a blue vest', () => {
    const o = hungarianWoman('szek', young);
    expect(o.ribbon).toBeTruthy();
    expect(light(o.vest!)).toBeLessThan(0.2);
    expect(new Set(o.skirt).size).toBe(2);
    const vest = new THREE.Color(outfitFor('hungarian', false, 3, young, 'szek').vest!);
    expect(vest.b).toBeGreaterThan(vest.r);
  });

  it('Mezőség: bright red skirts and sheepskin vests', () => {
    const o = hungarianWoman('mezoseg', young);
    expect(o.vest).toBeTruthy();
    expect(light(o.vest!)).toBeGreaterThan(0.5);
    expect(o.skirt!.every((c) => new THREE.Color(c).r > new THREE.Color(c).g * 2)).toBe(true);
  });

  it('Székely: a striped skirt, a tied cap, and men in white trousers with a cord', () => {
    expect(hungarianWoman('szekely', married)).toMatchObject({ hat: 'tiedCap', stripes: expect.any(String) });
    const man = outfitFor('hungarian', false, 3, young, 'szekely');
    expect(light(man.legs)).toBeGreaterThan(0.7);
    expect(man.cord).toBeTruthy();
  });

  it('Romanian: aprons front and back and a sheepskin coat', () => {
    expect(outfitFor('romanian', true, 3, young)).toMatchObject({ apron: expect.any(String), backApron: true, vest: expect.any(String) });
    expect(outfitFor('romanian', false, 3, young).vest).toBeTruthy();
    expect(new Set(Array.from({ length: 20 }, (_, id) => outfitFor('romanian', false, id).hat))).toEqual(new Set(['lambCap', 'clop']));
  });

  it.each(HUNGARIAN_STYLES)('a %s widow is in dark kerchief, apron and boots, with no bright thing on her', (style) => {
    const o = hungarianWoman(style, { stage: 'adult', married: false, widowed: true });
    expect(o.hat).toBe('kerchief');
    for (const c of [o.hatColor, o.apron!, o.boots, o.ribbon, o.stripes, ...o.skirt!]) if (c) expect(light(c), c).toBeLessThan(0.3);
  });
});

describe('the figures wear them', () => {
  const v: Villager = { id: 3, familyId: 1, name: 'Anna', age: 20, job: 'farmer', skills: {} };
  const colours = (style: (typeof HUNGARIAN_STYLES)[number], name = 'Anna') => {
    const found = new Set<string>();
    makePersonUnmerged({ ...v, name }, 'hungarian', 'hungarian', style).traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) found.add(`#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`);
    });
    return found;
  };

  it('draws the new pieces', () => {
    const k = hungarianWoman('kalotaszeg', young);
    expect(colours('kalotaszeg')).toContain(k.boots);
    expect(colours('kalotaszeg')).toContain(k.hatBand);
    expect(colours('szek')).toContain(hungarianWoman('szek', young).ribbon);
    expect(colours('szekely')).toContain(hungarianWoman('szekely', young).stripes);
    const man = (s: 'kalotaszeg' | 'szekely') => outfitFor('hungarian', false, 3, young, s);
    expect(colours('kalotaszeg', 'János')).toContain(man('kalotaszeg').coat);
    expect(colours('szekely', 'János')).toContain(man('szekely').cord);
  });
});

describe('embroidery on the clothes', () => {
  const v: Villager = { id: 3, familyId: 1, name: 'Anna', age: 20, job: 'farmer', skills: {} };
  const stitches = (p: THREE.Object3D) => {
    const found: THREE.Mesh[] = [];
    p.traverse((o) => void (o.name === 'embroidery' && found.push(o as THREE.Mesh)));
    return found;
  };

  it('is the motif the costume file names, in its thread colours', () => {
    const o = outfitFor('hungarian', true, 3, young, 'szek');
    expect(o.stitch).toMatchObject({ motif: 'tulip' });
    expect(COSTUMES['hungarian-szek'].palettes!.stitch).toEqual(o.stitch!.threads);
    const sewn = stitches(makePersonUnmerged(v, 'hungarian', 'hungarian', 'szek'));
    expect(sewn.length).toBeGreaterThan(0);
    expect(stitches(makePersonUnmerged({ ...v, name: 'János' }, 'saxon')).length).toBeGreaterThan(0);
  });

  it('never stitches a thread that would be lost against the cloth under it', () => {
    const apart = (a: string, b: string) => {
      const [x, y] = [a, b].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));
      return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    };
    for (const [culture, style] of [['hungarian', 'szek'], ['hungarian', 'mezoseg'], ['hungarian', 'kalotaszeg'], ['hungarian', undefined], ['romanian', undefined], ['saxon', undefined]] as const) {
      for (const id of [1, 2, 3, 4, 5, 6]) {
        for (const age of [20, 70]) {
          for (const name of ['Anna', 'János']) {
            const who = { ...v, id, name, age };
            const o = outfitFor(culture, name === 'Anna', id, { stage: age > 60 ? 'elder' : 'adult', married: false }, style);
            for (const m of stitches(makePersonUnmerged(who, culture, culture, style))) {
              const thread = `#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`;
              const cloth = m.userData.on as string;
              expect(apart(thread, cloth), `${thread} on ${cloth}, ${culture} ${style ?? ''} ${name} ${age}`).toBeGreaterThan(0.2);
              expect([o.apron, o.shirt]).toContain(cloth);
            }
          }
        }
      }
    }
  });

  it('is stitched in quieter threads for the old', () => {
    const young = outfitFor('romanian', true, 3, { stage: 'adult', married: false }).stitch!.threads;
    const old = outfitFor('romanian', true, 3, { stage: 'elder', married: true }).stitch!.threads;
    const light = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
    young.forEach((c, i) => expect(light(old[i])).toBeLessThan(light(c)));
  });

  it('never turns an old woman’s faded stitches near white to make them show', () => {
    for (const style of ['szekely', 'szek', 'mezoseg'] as const) {
      const drawn = stitches(makePersonUnmerged({ ...v, age: 70 }, 'hungarian', 'hungarian', style)).map((m) => `#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`);
      expect(drawn.length).toBeGreaterThan(0);
      for (const c of drawn) expect(light(c), `${c}, ${style}`).toBeLessThan(0.7);
    }
  });

  it('adds no mesh of its own to the drawn figure, and its stitches are shared', () => {
    const meshes = (p: THREE.Object3D) => {
      let n = 0;
      p.traverse((o) => void ((o as THREE.Mesh).isMesh && n++));
      return n;
    };
    expect(meshes(makePerson(v, 'hungarian', 'hungarian', 'szek'))).toBe(meshes(makePerson(v, 'roma')));
    const [a] = stitches(makePersonUnmerged(v, 'hungarian', 'hungarian', 'szek'));
    const [b] = stitches(makePersonUnmerged({ ...v }, 'hungarian', 'hungarian', 'szek'));
    expect(a.geometry).toBe(b.geometry);
  });

  it('is left off a widow’s dark clothes, and off those whose file names none', () => {
    expect(stitches(makePersonUnmerged({ ...v, widowed: true }, 'hungarian', 'hungarian', 'szek'))).toEqual([]);
    expect(stitches(makePersonUnmerged(v, 'roma'))).toEqual([]);
  });

  it('refuses a motif nobody can stitch, or motifs with no thread', () => {
    const file = COSTUMES.saxon;
    expect(costumeProblems({ ...file, patterns: ['dragon'] }).join()).toContain('dragon');
    expect(costumeProblems({ ...file, palettes: {} }).join()).toContain('stitch');
    const plain = { ...file, patterns: undefined } as unknown as typeof file;
    expect(dress(plain, true, 3).stitch).toBeUndefined();
  });
});
