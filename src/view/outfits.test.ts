import families from '../sim/families.json';
import start from '../sim/start.json';
import { MEN, sexOf, WOMEN } from '../sim/names';
import * as outfits from './outfits';
import { outfitFor } from './outfits';

describe('outfits module', () => {
  it('leaves telling women from men to the simulation', () => {
    expect('isWoman' in outfits).toBe(false);
  });
});

describe('who is a woman', () => {
  it.each(['Erzsébet', 'Katalin', 'Anna', 'Zsófia', 'Maria', 'Rozália', 'Ioana', 'Floare', 'Paraschiva', 'Agnetha', 'Margit', 'Sara'])('%s is a woman', (n) => {
    expect(sexOf({ name: n })).toBe('f');
  });
  it.each(['István', 'János', 'Ion', 'Gheorghe', 'Gyula', 'Sándor', 'Márton', 'Péter', 'Nicolae', 'Andreas', 'Toader'])('%s is a man', (n) => {
    expect(sexOf({ name: n })).toBe('m');
  });
});

describe('folk costume by culture', () => {
  it('dresses Hungarian men in white shirt, black trousers and vest, a grey-banded fedora and a wide moustache', () => {
    const o = outfitFor('hungarian', false, 1);
    expect(o.shirt).toBe('#f2efe6');
    expect(o.legs).toBe('#1c1a19');
    expect(o.vest).toBe('#1c1a19');
    expect(o.hat).toBe('fedora');
    expect(o.hatColor).toBe('#151413');
    expect(o.hatBand).toBe('#4a4a4c');
    expect(o.facialHair).toBe('wideMoustache');
    expect(o.skirt).toBeUndefined();
  });

  it('dresses Romanian men in white trousers with a black belt', () => {
    const o = outfitFor('romanian', false, 1);
    expect(o.legs).toBe('#f2efe6');
    expect(o.belt).toBe('#151413');
    expect(o.skirt).toBeUndefined();
  });

  it('dresses Roma men in a blue shirt, black trousers, a wide-brimmed black hat and a beard', () => {
    const o = outfitFor('roma', false, 1);
    expect(o.shirt).toMatch(/^#/);
    expect(isBlue(o.shirt)).toBe(true);
    expect(o.legs).toBe('#1c1a19');
    expect(o.hat).toBe('wideBrim');
    expect(o.hatColor).toBe('#151413');
    expect(o.facialHair).toBe('beard');
  });

  it('dresses women in skirts, not trousers, and gives them no facial hair', () => {
    for (const c of ['hungarian', 'romanian', 'roma', 'saxon'] as const) {
      const o = outfitFor(c, true, 3);
      expect(o.skirt).toBeDefined();
      expect(o.skirt!.length).toBeGreaterThan(0);
      expect(o.facialHair).toBe('none');
    }
  });

  it('gives Roma women a dress of many colours', () => {
    const o = outfitFor('roma', true, 5);
    expect(new Set(o.skirt).size).toBeGreaterThanOrEqual(3);
  });

  it('gives Hungarian women a white shirt and a white, red and black skirt', () => {
    const o = outfitFor('hungarian', true, 2);
    expect(o.shirt).toBe('#f2efe6');
    expect(new Set(o.skirt)).toEqual(new Set(['#f2efe6', '#b3261e', '#1c1a19']));
  });

  it('gives Romanian women a white shirt and a black skirt, bordered in red while unmarried', () => {
    const o = outfitFor('romanian', true, 2);
    expect(o.shirt).toBe('#f2efe6');
    expect(o.skirt).toEqual(['#1c1a19', '#b3261e']);
  });

  it('varies Roma dresses from woman to woman', () => {
    const a = outfitFor('roma', true, 1).skirt!.join();
    const b = outfitFor('roma', true, 2).skirt!.join();
    const c = outfitFor('roma', true, 3).skirt!.join();
    expect(new Set([a, b, c]).size).toBeGreaterThan(1);
  });
});

function isBlue(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return b > r + 40 && b > g;
}

describe('every name in the data has a known sex', () => {
  it('classifies all given names in families.json and start.json', () => {
    const names = new Set<string>([...Object.values(families.givenNames).flat(), ...JSON.stringify(start).matchAll(/"name": ?"([^"]+)"/g)].map((n) => (typeof n === 'string' ? n : n[1])));
    for (const n of names) expect(WOMEN.has(n) || MEN.has(n), n).toBe(true);
  });
});
