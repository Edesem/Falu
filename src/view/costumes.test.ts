import * as THREE from 'three';
import type { Villager } from '../sim/state';
import { HUNGARIAN_STYLES } from '../sim/regionalStyles';
import { outfitFor } from './outfits';
import { makePersonUnmerged, needsRebuild } from './people';
import { COSTUMES, costumeProblems, dress, type Costume } from './costume';

const costume: Costume = {
  palettes: { bright: ['#ff0000', '#00ff00', '#0000ff'] },
  women: { shirt: '#ffffff', legs: '#000000', skirt: ['#cc0000'], hat: 'none', facialHair: 'none' },
  men: { shirt: '#ffffff', legs: '#000000', hat: 'fedora', hatColor: '#111111', facialHair: 'moustache' },
  variants: [
    { when: { married: true }, women: { hat: 'kerchief', hatColor: '#222222' } },
    { when: { stage: 'elder' }, women: { skirt: ['#333333'] }, men: { shirt: '#444444' } },
  ],
  patterns: [],
  source: 'a test',
  checked: false,
};

describe('costume data', () => {
  it('has a well-formed file for every culture', () => {
    expect(Object.keys(COSTUMES).sort()).toEqual(['hungarian', ...HUNGARIAN_STYLES.map((s) => `hungarian-${s}`), 'roma', 'romanian', 'saxon'].sort());
    for (const [name, c] of Object.entries(COSTUMES)) expect(costumeProblems(c), name).toEqual([]);
  });

  it('dresses by age and marriage as the file says', () => {
    expect(dress(costume, true, 1)).toMatchObject({ hat: 'none', skirt: ['#cc0000'] });
    expect(dress(costume, true, 1, { stage: 'adult', married: true })).toMatchObject({ hat: 'kerchief', hatColor: '#222222', skirt: ['#cc0000'] });
    expect(dress(costume, true, 1, { stage: 'elder', married: true })).toMatchObject({ hat: 'kerchief', skirt: ['#333333'] });
    expect(dress(costume, false, 1, { stage: 'elder', married: false }).shirt).toBe('#444444');
    expect(dress(costume, false, 1, { stage: 'adult', married: true }).shirt).toBe('#ffffff');
  });

  it('dresses a widow from the widowed variant, over the others', () => {
    const c: Costume = { ...costume, variants: [...costume.variants, { when: { widowed: true }, women: { hatColor: '#000001' } }] };
    expect(dress(c, true, 1, { stage: 'adult', married: false, widowed: true })).toMatchObject({ hatColor: '#000001' });
    expect(dress(c, true, 1, { stage: 'adult', married: false, widowed: false }).hat).toBe('none');
    expect(costumeProblems(c)).toEqual([]);
    expect(costumeProblems({ ...c, variants: [{ when: { widowed: 'yes' } }] } as unknown as Costume).join()).toContain('widowed');
  });

  it('picks from a palette by villager, the same each time', () => {
    const picking: Costume = { ...costume, men: { ...costume.men, shirt: { pick: 'bright', salt: 1 } } };
    const shirts = Array.from({ length: 20 }, (_, id) => dress(picking, false, id).shirt);
    expect(shirts).toEqual(Array.from({ length: 20 }, (_, id) => dress(picking, false, id).shirt));
    expect(new Set(shirts).size).toBeGreaterThan(1);
    for (const s of shirts) expect(picking.palettes!.bright).toContain(s);
  });

  const problemsIn = (change: object) => costumeProblems({ ...costume, ...change } as unknown as Costume).join('\n');

  it('refuses a variant with a condition or garment it does not know', () => {
    expect(problemsIn({ variants: [{ when: { maried: true }, women: { hat: 'kerchief' } }] })).toContain('maried');
    expect(problemsIn({ variants: [{ when: { stage: 'old' } }] })).toContain('old');
    expect(problemsIn({ variants: [{ when: { married: 'yes' } }] })).toContain('married');
    expect(problemsIn({ variants: [{ when: {}, womens: {} }] })).toContain('womens');
    expect(problemsIn({ men: { ...costume.men, hatColour: '#000000' } })).toContain('hatColour');
  });

  it('refuses garments the figures of that sex do not wear', () => {
    expect(problemsIn({ women: { ...costume.women, footwear: 'opinci' } })).toContain('footwear');
    expect(problemsIn({ men: { ...costume.men, apron: '#000000' } })).toContain('apron');
  });

  it('refuses what cannot be drawn', () => {
    expect(problemsIn({ women: { ...costume.women, skirt: [] } })).toContain('skirt');
    expect(problemsIn({ women: { ...costume.women, hat: 'kerchief' } })).toContain('hatColor');
    expect(problemsIn({ variants: [{ when: {}, women: { hat: 'kerchief' } }] })).toContain('hatColor');
    expect(problemsIn({ women: { ...costume.women, skirt: { mix: 'bright', salt: 1, fewest: 3, most: 2 } } })).toContain('fewest');
    expect(problemsIn({ variants: undefined })).toContain('variants');
  });

  it('names what is wrong with a bad file', () => {
    const bad = {
      ...costume,
      men: { ...costume.men, hat: 'crown', shirt: 'red', vest: { pick: 'none such', salt: 1 } },
      women: { ...costume.women, skirt: undefined },
    } as unknown as Costume;
    const problems = costumeProblems(bad).join('\n');
    expect(problems).toContain('crown');
    expect(problems).toContain('red');
    expect(problems).toContain('none such');
    expect(problems).toContain('skirt');
  });
});

describe('figures and costume data', () => {
  const v: Villager = { id: 1, familyId: 1, name: 'Anna', age: 30, job: 'farmer', skills: {} };
  const hatColours = (p: THREE.Object3D) => {
    const found = new Set<string>();
    p.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) found.add(`#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`);
    });
    return found;
  };
  const saxon = COSTUMES.saxon;
  const before = saxon.variants;
  afterEach(() => {
    saxon.variants = before;
  });

  it('dresses a married villager from the married variant, and draws them again on marrying', () => {
    saxon.variants = [{ when: { married: true }, women: { hat: 'kerchief', hatColor: '#123456' } }];
    const single = makePersonUnmerged(v, 'saxon');
    expect(hatColours(single)).not.toContain('#123456');
    expect(needsRebuild(single, v)).toBe(false);
    expect(needsRebuild(single, { ...v, spouseId: 2 })).toBe(true);
    expect(hatColours(makePersonUnmerged({ ...v, spouseId: 2 }, 'saxon'))).toContain('#123456');
  });

  it('dresses a widow in her own variant, and draws her again on being widowed', () => {
    saxon.variants = [{ when: { widowed: true }, women: { hat: 'kerchief', hatColor: '#123456' } }];
    const before = makePersonUnmerged(v, 'saxon');
    expect(needsRebuild(before, { ...v, widowed: true })).toBe(true);
    expect(hatColours(makePersonUnmerged({ ...v, widowed: true }, 'saxon'))).toContain('#123456');
  });

  it('dresses an elder from the elder variant', () => {
    saxon.variants = [{ when: { stage: 'elder' }, women: { hat: 'kerchief', hatColor: '#123456' } }];
    expect(hatColours(makePersonUnmerged({ ...v, age: 70 }, 'saxon'))).toContain('#123456');
  });

  it('gives hair by sex, whatever the hat', () => {
    const meshes = (woman: boolean, hat: string) => {
      const before = { men: saxon.men, women: saxon.women };
      saxon[woman ? 'women' : 'men'] = { ...saxon[woman ? 'women' : 'men'], hat, hatColor: '#123456' };
      let n = 0;
      makePersonUnmerged({ ...v, name: woman ? 'Anna' : 'János' }, 'saxon').userData.head.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) n++;
      });
      Object.assign(saxon, before);
      return n;
    };
    // A plait is eight parts: hair, knot and six links. A felt hat is a hat and its ribbon.
    expect(meshes(true, 'felt')).toBe(meshes(true, 'none') + 2);
    expect(meshes(false, 'felt')).toBe(meshes(false, 'none') + 2);
  });

  it('gets the cut of the shirt and the footwear from the file', () => {
    expect(outfitFor('romanian', false, 1)).toMatchObject({ longShirt: true, footwear: 'opinci' });
    expect(outfitFor('hungarian', false, 1)).toMatchObject({ longShirt: false, footwear: 'boots' });
  });
});

/** How light a colour looks, 0 black to 1 white. */
const light = (hex: string) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;

describe('dress by age and status', () => {
  const cultures = ['hungarian', 'romanian', 'roma', 'saxon'] as const;
  const women = (culture: (typeof cultures)[number], wearer: Parameters<typeof dress>[3]) => Array.from({ length: 10 }, (_, id) => outfitFor(culture, true, id + 1, wearer));
  const skirtLight = (o: ReturnType<typeof outfitFor>[]) => o.flatMap((x) => x.skirt!).reduce((sum, c) => sum + light(c), 0) / o.flatMap((x) => x.skirt!).length;

  it.each(cultures)('a %s widow wears a very dark kerchief and apron, and muted colours', (culture) => {
    for (const stage of ['adult', 'elder'] as const) {
      for (const o of women(culture, { stage, married: false, widowed: true })) {
        expect(o.hat).toBe('kerchief');
        expect(light(o.hatColor)).toBeLessThan(0.16);
        expect(light(o.apron!)).toBeLessThan(0.16);
        for (const c of [o.shirt, ...o.skirt!]) {
          const hsl = new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
          expect(hsl.s * (1 - Math.abs(2 * hsl.l - 1))).toBeLessThan(0.2); // chroma
        }
        for (const c of o.skirt!) expect(light(c)).toBeLessThan(0.3);
      }
    }
  });

  it.each(cultures)('%s elder women dress darker than young unmarried ones', (culture) => {
    expect(skirtLight(women(culture, { stage: 'elder', married: true }))).toBeLessThan(skirtLight(women(culture, { stage: 'adult', married: false })));
  });

  it.each(cultures)('%s married women wear deeper colours than unmarried ones', (culture) => {
    expect(skirtLight(women(culture, { stage: 'adult', married: true }))).toBeLessThan(skirtLight(women(culture, { stage: 'adult', married: false })));
  });

  it.each(cultures)('%s married women dress differently from unmarried ones', (culture) => {
    expect(women(culture, { stage: 'adult', married: true })).not.toEqual(women(culture, { stage: 'adult', married: false }));
  });
});

describe('men’s dress by age and status', () => {
  const chroma = (hex: string) => {
    const hsl = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    return hsl.s * (1 - Math.abs(2 * hsl.l - 1));
  };
  const man = (name: string, stage: 'adult' | 'elder', widowed = false) => dress(COSTUMES[name], false, 1, { stage, married: false, widowed });
  const garments = (o: ReturnType<typeof dress>) => [o.shirt, o.legs, o.vest, o.belt, o.trim, o.coat, o.cord, o.hatBand].filter((c): c is string => !!c);
  const lightness = (o: ReturnType<typeof dress>) => garments(o).reduce((sum, c) => sum + light(c), 0) / garments(o).length;

  it.each(Object.keys(COSTUMES))('%s elder men dress darker than young men', (name) => {
    expect(lightness(man(name, 'elder'))).toBeLessThan(lightness(man(name, 'adult')));
  });

  it.each(Object.keys(COSTUMES))('a %s widower wears dark and muted clothes', (name) => {
    for (const stage of ['adult', 'elder'] as const) {
      const o = man(name, stage, true);
      for (const c of garments(o)) expect(chroma(c), c).toBeLessThan(0.2);
      for (const c of [o.vest, o.coat, o.belt, o.trim, o.cord]) if (c) expect(light(c), c).toBeLessThan(0.3);
      expect(light(o.hatBand)).toBeLessThan(0.16);
      expect(lightness(o)).toBeLessThan(lightness(man(name, stage)));
    }
  });

  it('a Romanian clop shows its band, on a young man and an elder', () => {
    for (const stage of ['adult', 'elder'] as const) {
      const clops = Array.from({ length: 20 }, (_, id) => outfitFor('romanian', false, id, { stage, married: false })).filter((o) => o.hat === 'clop');
      expect(clops.length).toBeGreaterThan(0);
      for (const o of clops) expect(light(o.hatBand) - light(o.hatColor)).toBeGreaterThan(0.15);
    }
  });
});

describe('banded skirts', () => {
  it('never come out as a single colour from a mixed palette', () => {
    for (const stage of ['adult', 'elder'] as const)
      for (const married of [false, true])
        for (let id = 1; id <= 60; id++) expect(new Set(outfitFor('roma', true, id, { stage, married }).skirt).size, `${stage} ${married} ${id}`).toBeGreaterThan(1);
  });
});

describe('costume choices', () => {
  const men = (change: object) => costumeProblems({ ...costume, men: { ...costume.men, ...change } } as unknown as Costume).join('\n');
  const women = (change: object) => costumeProblems({ ...costume, women: { ...costume.women, ...change } } as unknown as Costume).join('\n');

  it('needs a salt wherever one villager is told from another', () => {
    expect(men({ shirt: { pick: 'bright' } })).toContain('men.shirt: salt');
    expect(women({ skirt: { mix: 'bright', fewest: 1, most: 2 } })).toContain('women.skirt: salt');
    expect(men({ facialHair: { chance: 0.5, then: 'beard', else: 'none' } })).toContain('men.facialHair: salt');
  });

  it('needs a chance from 0 to 1', () => {
    const hair = (chance: unknown) => men({ facialHair: { chance, salt: 1, then: 'beard', else: 'none' } });
    for (const bad of [undefined, -0.1, 1.5, '0.5']) expect(hair(bad), String(bad)).toContain('men.facialHair: chance');
    for (const good of [0, 0.5, 1]) expect(hair(good)).toBe('');
  });

  it('needs longShirt to be true or false', () => {
    expect(men({ longShirt: 'false' })).toContain('longShirt');
    expect(men({ longShirt: false })).toBe('');
  });
});

describe('a woman’s vest', () => {
  const hungarian = COSTUMES.hungarian;
  const before = hungarian.women;
  afterEach(() => {
    hungarian.women = before;
  });

  /** How far out, sideways, the figure's torso meshes of a colour reach. */
  const reach = (p: THREE.Object3D, color: string) => {
    let far = 0;
    for (const o of p.userData.torso.children as THREE.Mesh[]) {
      if (!o.isMesh || `#${(o.material as THREE.MeshStandardMaterial).color.getHexString()}` !== color) continue;
      o.geometry.computeBoundingBox();
      far = Math.max(far, o.geometry.boundingBox!.max.x + o.position.x);
    }
    return far;
  };

  it('lies close over her blouse', () => {
    hungarian.women = { ...before, shirt: '#fedcba', vest: '#123456' };
    const p = makePersonUnmerged({ id: 1, familyId: 1, name: 'Anna', age: 30, job: 'farmer', skills: {} }, 'hungarian');
    const blouse = reach(p, '#fedcba');
    const vest = reach(p, '#123456');
    expect(vest).toBeGreaterThan(blouse);
    expect(vest - blouse).toBeLessThan(0.004);
  });
});
