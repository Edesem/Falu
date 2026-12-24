import * as THREE from 'three';
import type { Villager } from '../sim/state';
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
};

describe('costume data', () => {
  it('has a well-formed file for every culture', () => {
    expect(Object.keys(COSTUMES).sort()).toEqual(['hungarian', 'roma', 'romanian', 'saxon']);
    for (const [name, c] of Object.entries(COSTUMES)) expect(costumeProblems(c), name).toEqual([]);
  });

  it('dresses by age and marriage as the file says', () => {
    expect(dress(costume, true, 1)).toMatchObject({ hat: 'none', skirt: ['#cc0000'] });
    expect(dress(costume, true, 1, { stage: 'adult', married: true })).toMatchObject({ hat: 'kerchief', hatColor: '#222222', skirt: ['#cc0000'] });
    expect(dress(costume, true, 1, { stage: 'elder', married: true })).toMatchObject({ hat: 'kerchief', skirt: ['#333333'] });
    expect(dress(costume, false, 1, { stage: 'elder', married: false }).shirt).toBe('#444444');
    expect(dress(costume, false, 1, { stage: 'adult', married: true }).shirt).toBe('#ffffff');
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
    saxon.variants = [{ when: { married: true }, women: { hatColor: '#123456' } }];
    const single = makePersonUnmerged(v, 'saxon');
    expect(hatColours(single)).not.toContain('#123456');
    expect(needsRebuild(single, v)).toBe(false);
    expect(needsRebuild(single, { ...v, spouseId: 2 })).toBe(true);
    expect(hatColours(makePersonUnmerged({ ...v, spouseId: 2 }, 'saxon'))).toContain('#123456');
  });

  it('dresses an elder from the elder variant', () => {
    saxon.variants = [{ when: { stage: 'elder' }, women: { hatColor: '#123456' } }];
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
